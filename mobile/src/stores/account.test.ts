import {createPinia,setActivePinia} from 'pinia';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {clearSession,hasSession,SessionChangedError} from '../core/http';
import {clearExperiences} from '../features/experience/archive';
import {completeDraftRevocation} from '../features/formDemo/savedDraftSession';
import {DraftRevocationPending,openDraftSession,revokeDraftSessions} from '../features/formDemo/savedFormDrafts';
import {indexedWorkspace} from '../services/clientWorkspace';
import {useAccountStore} from './account';

vi.mock('../features/experience/archive',()=>({clearExperiences:vi.fn()}));
vi.mock('../features/formDemo/savedDraftSession',async original=>({
 ...await original<typeof import('../features/formDemo/savedDraftSession')>(),
 clearOwnerFormDrafts:vi.fn(),
}));
vi.mock('../features/formDemo/savedFormDrafts',async original=>({
 ...await original<typeof import('../features/formDemo/savedFormDrafts')>(),
 openDraftSession:vi.fn(),revokeDraftSessions:vi.fn(),
}));
vi.mock('../services/clientWorkspace',()=>({indexedWorkspace:{remove:vi.fn()}}));

function deferred<T>(){
 let resolve!:(value:T)=>void;
 const promise=new Promise<T>(done=>{resolve=done});
 return {promise,resolve};
}
const data=(value:unknown)=>Response.json({data:value});
const login=(owner:string,token=owner)=>data({
 user:{id:owner,email:owner+'@example.test'},access_token:token+'-access',refresh_token:token+'-refresh',
});

describe('account session lifecycle',()=>{
 beforeEach(()=>{
  setActivePinia(createPinia());
  const pending=new Map<string,string>();
  vi.stubGlobal('localStorage',{
   getItem:(key:string)=>pending.get(key)??null,
   setItem:(key:string,value:string)=>{pending.set(key,value)},
   removeItem:(key:string)=>{pending.delete(key)},
  });
  vi.mocked(openDraftSession).mockResolvedValue(10);
  vi.mocked(revokeDraftSessions).mockImplementation(async(owner,revocationId)=>{
   if(revocationId!==undefined)completeDraftRevocation(owner,revocationId);
  });
  vi.mocked(indexedWorkspace.remove).mockResolvedValue(undefined);
 });
 afterEach(()=>{
  clearSession();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
 });

 it('keeps the active account on a login 401 and sends no bearer or refresh',async()=>{
  const fetchMock=vi.fn().mockResolvedValueOnce(login('A'))
   .mockResolvedValueOnce(Response.json({detail:'邮箱或密码错误'},{status:401}))
   .mockResolvedValueOnce(data({locale:'zh-CN'}));
  vi.stubGlobal('fetch',fetchMock);
  const account=useAccountStore();

  await account.login('A@example.test','test-password');
  await expect(account.login('B@example.test','incorrect')).rejects.toMatchObject({status:401,message:'邮箱或密码错误'});
  expect(account.user?.id).toBe('A');
  expect(account.loading).toBe(false);
  expect(account.error).toBe('邮箱或密码错误');
  await expect(account.loadSettings()).resolves.toEqual({locale:'zh-CN'});
  expect(fetchMock.mock.calls.map(([,init])=>init.headers.Authorization)).toEqual([undefined,undefined,'Bearer A-access']);
 });

 it('keeps identity and credentials on the later login when old draft setup finishes late',async()=>{
  const oldDraftStarted=deferred<void>();
  const oldDraft=deferred<number>();
  vi.mocked(openDraftSession)
   .mockImplementationOnce(()=>{oldDraftStarted.resolve();return oldDraft.promise})
   .mockResolvedValueOnce(20);
  const fetchMock=vi.fn().mockResolvedValueOnce(login('A')).mockResolvedValueOnce(login('B'))
   .mockResolvedValueOnce(data({display_name:'B'}));
  vi.stubGlobal('fetch',fetchMock);
  const account=useAccountStore();
  const old=account.login('A@example.test','test-password').catch(error=>error);
  await oldDraftStarted.promise;
  expect(account.signedIn).toBe(false);
  expect(hasSession()).toBe(false);

  await account.login('B@example.test','test-password');
  oldDraft.resolve(11);
  expect(await old).toBeInstanceOf(SessionChangedError);
  expect(account.user?.id).toBe('B');
  expect(account.formDraftEpoch).toBe(20);
  expect(account.error).toBe('');
  await account.loadSettings();
  expect(fetchMock.mock.lastCall?.[1].headers.Authorization).toBe('Bearer B-access');
 });

 it('discards an in-flight login response after logout',async()=>{
  const response=deferred<Response>();
  vi.stubGlobal('fetch',vi.fn().mockReturnValue(response.promise));
  const account=useAccountStore();
  const old=account.login('A@example.test','test-password').catch(error=>error);
  await account.logout();

  response.resolve(login('A'));
  expect(await old).toBeInstanceOf(SessionChangedError);
  expect(account.user).toBeNull();
  expect(account.loading).toBe(false);
  expect(hasSession()).toBe(false);
  expect(openDraftSession).not.toHaveBeenCalled();
 });

 it('uses the original credentials for logout and leaves the next account intact',async()=>{
  const remote=deferred<Response>();
  const fetchMock=vi.fn().mockResolvedValueOnce(login('A')).mockReturnValueOnce(remote.promise)
   .mockResolvedValueOnce(login('B')).mockResolvedValueOnce(data([{id:'B-device'}]))
   .mockResolvedValueOnce(data({display_name:'B'}));
  vi.stubGlobal('fetch',fetchMock);
  const account=useAccountStore();
  await account.login('A@example.test','test-password');
  const logout=account.logout();
  expect(account.signedIn).toBe(false);
  expect(account.formDraftEpoch).toBeNull();
  expect(hasSession()).toBe(false);
  expect(fetchMock.mock.calls[1][1]).toMatchObject({
   headers:{Authorization:'Bearer A-access'},body:JSON.stringify({token:'A-refresh'}),
  });

  await account.login('B@example.test','test-password');
  await account.loadDevices();
  remote.resolve(Response.json({detail:'failed'},{status:500}));
  await logout;
  expect(account.user?.id).toBe('B');
  expect(account.devices).toEqual([{id:'B-device'}]);
  expect(vi.mocked(revokeDraftSessions).mock.calls).toEqual([['A',expect.any(String)]]);
  expect(vi.mocked(indexedWorkspace.remove).mock.calls).toEqual([['A']]);
  expect(vi.mocked(clearExperiences).mock.calls).toEqual([['A']]);
  await account.loadSettings();
  expect(fetchMock.mock.lastCall?.[1].headers.Authorization).toBe('Bearer B-access');
 });

 it('reopens drafts for the same account after local cleanup while remote logout is pending',async()=>{
  const remote=deferred<Response>();
  const removing=deferred<void>();
  const removed=deferred<void>();
  const fetchMock=vi.fn().mockResolvedValueOnce(login('A')).mockReturnValueOnce(remote.promise)
   .mockResolvedValueOnce(login('A','A-new'));
  vi.stubGlobal('fetch',fetchMock);
  vi.mocked(indexedWorkspace.remove).mockImplementationOnce(()=>{removing.resolve();return removed.promise});
  vi.mocked(openDraftSession).mockResolvedValueOnce(10).mockResolvedValueOnce(11);
  const account=useAccountStore();
  await account.login('A@example.test','test-password');
  const logout=account.logout();
  const next=account.login('A@example.test','test-password');
  await removing.promise;
  expect(account.signedIn).toBe(false);
  expect(openDraftSession).toHaveBeenCalledTimes(1);

  removed.resolve();
  await next;
  expect(account.formDraftEpoch).toBe(11);
  remote.resolve(data({ok:true}));
  await logout;
  expect(account.user?.id).toBe('A');
  expect(hasSession()).toBe(true);
 });

 it('reports a network failure on logout and keeps the local account cleared',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(login('A'))
   .mockRejectedValueOnce(new TypeError('Failed to fetch')));
  const account=useAccountStore();
  await account.login('A@example.test','test-password');
  await expect(account.logout()).rejects.toThrow('服务端会话暂未确认退出');
  expect(account.user).toBeNull();
  expect(hasSession()).toBe(false);
 });

 it('keeps login usable and reports pending cleanup without opening a draft session',async()=>{
  const remote=deferred<Response>();
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(login('A')).mockReturnValueOnce(remote.promise)
   .mockResolvedValueOnce(login('A','A-new')).mockResolvedValueOnce(data({locale:'zh-CN'})));
  vi.mocked(revokeDraftSessions).mockRejectedValueOnce(Error('test cleanup failure'));
  const warning=new DraftRevocationPending();
  vi.mocked(openDraftSession).mockResolvedValueOnce(10).mockRejectedValueOnce(warning);
  const account=useAccountStore();
  await account.login('A@example.test','test-password');
  const logout=account.logout();
  expect(localStorage.getItem('campusweave:form-draft-logout:A')).toBeTruthy();
  expect(revokeDraftSessions).not.toHaveBeenCalled();
  await expect(account.login('A@example.test','test-password')).resolves.toMatchObject({draftWarning:warning.message});
  expect(account.formDraftEpoch).toBeNull();
  expect(account.user?.id).toBe('A');
  await expect(account.loadSettings()).resolves.toEqual({locale:'zh-CN'});
  remote.resolve(data({ok:true}));
  await logout;
  expect(account.formDraftEpoch).toBeNull();
 });
});
