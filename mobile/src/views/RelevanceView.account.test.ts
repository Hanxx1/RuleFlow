import {createApp,effectScope,nextTick,ssrContextKey} from 'vue';
import {createPinia} from 'pinia';
import {createMemoryHistory,createRouter} from 'vue-router';
import {afterEach,expect,it,vi} from 'vitest';
import App from '../App.vue';
import RelevanceView from './RelevanceView.vue';
import {useAccountStore} from '../stores/account';
import {useCasesStore} from '../features/cases/store';
import {accountApi} from '../features/account/request';
import {emptyWorkspace,loadWorkspace} from '../services/clientWorkspace';

vi.mock('../features/account/request',()=>({accountApi:vi.fn()}));
vi.mock('../core/native/reminders',()=>({reconcileReminders:vi.fn().mockResolvedValue(''),updateTaskReminders:vi.fn()}));
vi.mock('../core/native/share',()=>({readShared:vi.fn().mockResolvedValue([]),subscribeShared:vi.fn()}));
vi.mock('../services/clientWorkspace',async original=>({...await original<any>(),loadWorkspace:vi.fn()}));

const scopes:ReturnType<typeof effectScope>[]=[];
afterEach(()=>{scopes.splice(0).forEach(scope=>scope.stop());vi.clearAllMocks()});
function deferred(){let resolve!:(value:any)=>void;const promise=new Promise<any>(yes=>{resolve=yes});return {promise,resolve}}
const evidence=(owner:string)=>({rules:[],evidence:[{id:'block:'+owner,text:owner}]});

async function openPage(){
 const pinia=createPinia(),app=createApp({});
 const router=createRouter({history:createMemoryHistory(),routes:[{path:'/relevance/:id',component:RelevanceView}]});
 app.use(pinia).use(router);app.provide(ssrContextKey,{});
 await router.push('/relevance/shared-case');
 const account=useAccountStore(pinia),cases=useCasesStore(pinia);
 account.user={id:'old',email:'old@example.invalid'};
 vi.mocked(loadWorkspace).mockImplementation(async owner=>emptyWorkspace(owner));
 const scope=effectScope();scopes.push(scope);
 // Execute both actual setup functions: App's default-flush account reset
 // must participate in the same Vue scheduler as the page's sync watcher.
 const page=app.runWithContext(()=>scope.run(()=>{
  (App as any).setup({}, {expose:()=>{}});
  return (RelevanceView as any).setup({}, {expose:()=>{}});
 }));
 return {account,cases,page};
}

it('withdraws the old conclusion immediately and loads after the global account reset',async()=>{
 const old=deferred(),fresh=deferred();
 vi.mocked(accountApi).mockReturnValueOnce(old.promise);
 const {account,cases,page}=await openPage();
 old.resolve({id:'shared-case',title:'old'});
 vi.mocked(accountApi).mockResolvedValueOnce(evidence('old'));
 await vi.waitFor(()=>expect(page.ready.value).toBe(true));
 const reset=vi.spyOn(cases,'$reset');
 vi.mocked(accountApi).mockImplementationOnce(()=>{
  expect(reset).toHaveBeenCalledTimes(1);
  return fresh.promise;
 }).mockResolvedValueOnce(evidence('new'));
 account.user={id:'new',email:'new@example.invalid'};
 expect(page.ready.value).toBe(false);
 await nextTick();
 fresh.resolve({id:'shared-case',title:'new'});
 await vi.waitFor(()=>expect(page.ready.value).toBe(true));
 expect(cases.selected.title).toBe('new');
 expect(cases.resources.evidence[0].text).toBe('new');
 expect(page.error.value).toBe('');
});

it.each(['case','evidence'])('discards late old-account %s after the new account is ready',async phase=>{
 const late=deferred();
 vi.mocked(accountApi).mockImplementation(async path=>{
  if(phase==='case')return late.promise;
  return path.endsWith('/resources')?late.promise:{id:'shared-case',title:'old'};
 });
 const {account,cases,page}=await openPage();
 await vi.waitFor(()=>expect(accountApi).toHaveBeenCalledTimes(phase==='case'?1:2));
 vi.mocked(accountApi).mockImplementation(async path=>path.endsWith('/resources')?evidence('new'):{id:'shared-case',title:'new'});
 account.user={id:'new',email:'new@example.invalid'};
 expect(page.ready.value).toBe(false);
 await vi.waitFor(()=>expect(page.ready.value).toBe(true));
 late.resolve(phase==='case'?{id:'shared-case',title:'old'}:evidence('old'));
 await nextTick();await Promise.resolve();await nextTick();
 expect(cases.selected.title).toBe('new');
 expect(cases.resources.evidence[0].text).toBe('new');
 expect(page.ready.value).toBe(true);
});
