import {afterEach,describe,expect,it,vi} from 'vitest';
import {api,apiBlob,ApiError,auth,checkApiHealth,clearSession,getSessionGeneration,hasSession,SessionChangedError,setSession} from './http';

function deferred<T>() {
 let resolve!:(value:T)=>void;
 const promise=new Promise<T>(done=>{resolve=done});
 return {promise,resolve};
}

const unauthorized=()=>new Response(null,{status:401});
const data=(value:unknown)=>Response.json({data:value});
const tokens=(label:string)=>({access_token:`${label}-access`,refresh_token:`${label}-refresh`});

describe('HTTP session isolation',()=>{
 afterEach(()=>{
  clearSession();
  vi.unstubAllGlobals();
 });

 it('rejects a late upload 401 without sending any request under the next account',async()=>{
  const first=deferred<Response>();
  const fetchMock=vi.fn()
   .mockReturnValueOnce(first.promise)
   .mockImplementationOnce(()=>Promise.resolve(data(tokens('B-rotated'))))
   .mockImplementationOnce(()=>Promise.resolve(data({id:'uploaded-as-B'})));
  vi.stubGlobal('fetch',fetchMock);
  setSession('A-access','A-refresh');
  const body=new FormData();
  body.set('file',new Blob(['synthetic upload']));
  const outcome=api('/api/v1/imports/files',{method:'POST',body}).catch(error=>error);

  setSession('B-access','B-refresh');
  first.resolve(unauthorized());
  const result=await outcome;
  expect(fetchMock.mock.calls.map(([,init])=>init.headers.Authorization)).toEqual(['Bearer A-access']);
  expect(result).toBeInstanceOf(SessionChangedError);
 });

 it('keeps the next account credentials when an old refresh completes',async()=>{
  const started=deferred<void>();
  const refresh=deferred<Response>();
  const fetchMock=vi.fn()
   .mockResolvedValueOnce(unauthorized())
   .mockImplementationOnce(()=>{started.resolve();return refresh.promise})
   .mockImplementation(()=>Promise.resolve(data({ok:true})));
  vi.stubGlobal('fetch',fetchMock);
  setSession('A-access','A-refresh');
  const outcome=api('/api/v1/account/settings').catch(error=>error);
  await started.promise;

  setSession('B-access','B-refresh');
  refresh.resolve(data(tokens('A-rotated')));
  const result=await outcome;
  await api('/api/v1/account/settings');
  expect(fetchMock.mock.lastCall?.[1].headers.Authorization).toBe('Bearer B-access');
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(result).toBeInstanceOf(SessionChangedError);
 });

 it.each([
  {kind:'JSON',request:api,body:'json' as const,value:{data:{private:'old'}}},
  {kind:'Blob',request:apiBlob,body:'blob' as const,value:new Blob(['old file'])},
 ])('discards a late $kind body after signing back into the same account',async({request,body,value})=>{
  const reading=deferred<void>();
  const payload=deferred<typeof value>();
  const response=new Response();
  vi.spyOn(response,body).mockImplementation(()=>{
   reading.resolve();
   return payload.promise as Promise<any>;
  });
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(response).mockResolvedValueOnce(data({ok:true})));
  setSession('same-access','same-refresh');
  const outcome=request('/private').catch(error=>error);
  await reading.promise;

  await auth.logout();
  setSession('same-access','same-refresh');
  payload.resolve(value);
  expect(await outcome).toBeInstanceOf(SessionChangedError);
 });

 it('discards a late response before decoding its body',async()=>{
  const first=deferred<Response>();
  vi.stubGlobal('fetch',vi.fn().mockReturnValueOnce(first.promise));
  setSession('A-access','A-refresh');
  const outcome=api('/private').catch(error=>error);
  setSession('B-access','B-refresh');

  const response=data({private:'old'});
  const read=vi.spyOn(response,'json');
  first.resolve(response);
  expect(await outcome).toBeInstanceOf(SessionChangedError);
  expect(read).not.toHaveBeenCalled();
 });

 it('stays signed out when a pending refresh finishes after logout',async()=>{
  const started=deferred<void>();
  const refresh=deferred<Response>();
  const fetchMock=vi.fn().mockResolvedValueOnce(unauthorized())
   .mockImplementationOnce(()=>{started.resolve();return refresh.promise})
   .mockResolvedValueOnce(data({ok:true}));
  vi.stubGlobal('fetch',fetchMock);
  setSession('A-access','A-refresh');
  const outcome=api('/private').catch(error=>error);
  await started.promise;

  const logout=auth.logout();
  expect(hasSession()).toBe(false);
  await logout;
  expect(fetchMock.mock.calls[2]?.[1]).toMatchObject({
   headers:{Authorization:'Bearer A-access'},body:JSON.stringify({token:'A-refresh'}),
  });
  refresh.resolve(data(tokens('A-rotated')));
  expect(await outcome).toBeInstanceOf(SessionChangedError);
  expect(hasSession()).toBe(false);
  expect(fetchMock).toHaveBeenCalledTimes(3);
 });

 it('coalesces concurrent 401s and reuses the rotation for a delayed 401',async()=>{
  const refreshing=deferred<void>();
  const refresh=deferred<Response>();
  const concurrent401=deferred<void>();
  const delayed=deferred<Response>();
  const second401=unauthorized();
  vi.spyOn(second401,'status','get').mockImplementation(()=>{concurrent401.resolve();return 401});
  const fetchMock=vi.fn().mockResolvedValueOnce(unauthorized())
   .mockReturnValueOnce(delayed.promise)
   .mockImplementationOnce(()=>{refreshing.resolve();return refresh.promise})
   .mockResolvedValueOnce(second401)
   .mockImplementation(()=>Promise.resolve(data({ok:true})));
  vi.stubGlobal('fetch',fetchMock);
  setSession('A-access','A-refresh');
  const generation=getSessionGeneration();
  const first=api('/first');
  const late=api('/late');
  await refreshing.promise;
  const second=api('/second');
  await concurrent401.promise;
  refresh.resolve(data(tokens('A-rotated')));
  await expect(Promise.all([first,second])).resolves.toEqual([{ok:true},{ok:true}]);
  delayed.resolve(unauthorized());
  await expect(late).resolves.toEqual({ok:true});

  const refreshes=fetchMock.mock.calls.filter(([url])=>url.endsWith('/auth/refresh'));
  expect(refreshes).toHaveLength(1);
  expect(JSON.parse(refreshes[0][1].body)).toEqual({token:'A-refresh'});
  expect(getSessionGeneration()).toBe(generation);
  expect(fetchMock.mock.calls.slice(4).map(([,init])=>init.headers.Authorization))
   .toEqual(Array(3).fill('Bearer A-rotated-access'));
 });

 it('keeps the next session refresh in flight when the old refresh cleans up',async()=>{
  const oldStarted=deferred<void>();
  const oldRefresh=deferred<Response>();
  const newStarted=deferred<void>();
  const newRefresh=deferred<Response>();
  const b401Seen=deferred<void>();
  const b401=unauthorized();
  vi.spyOn(b401,'status','get').mockImplementation(()=>{b401Seen.resolve();return 401});
  const fetchMock=vi.fn().mockResolvedValueOnce(unauthorized())
   .mockImplementationOnce(()=>{oldStarted.resolve();return oldRefresh.promise})
   .mockResolvedValueOnce(unauthorized())
   .mockImplementationOnce(()=>{newStarted.resolve();return newRefresh.promise})
   .mockResolvedValueOnce(b401)
   .mockImplementation(()=>Promise.resolve(data({ok:true})));
  vi.stubGlobal('fetch',fetchMock);
  setSession('A-access','A-refresh');
  const old=api('/old').catch(error=>error);
  await oldStarted.promise;
  setSession('B-access','B-refresh');
  const next=api('/next');
  await newStarted.promise;
  oldRefresh.resolve(data(tokens('A-rotated')));
  expect(await old).toBeInstanceOf(SessionChangedError);

  const other=api('/other');
  await b401Seen.promise;
  newRefresh.resolve(data(tokens('B-rotated')));
  await expect(Promise.all([next,other])).resolves.toEqual([{ok:true},{ok:true}]);
  const refreshes=fetchMock.mock.calls.filter(([url])=>url.endsWith('/auth/refresh'));
  expect(refreshes.map(([,init])=>JSON.parse(init.body).token)).toEqual(['A-refresh','B-refresh']);
  expect(fetchMock.mock.calls.slice(5).map(([,init])=>init.headers.Authorization))
   .toEqual(['Bearer B-rotated-access','Bearer B-rotated-access']);
 });
});

describe('API connectivity diagnostics',()=>{
 afterEach(()=>{
  clearSession();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
 });
 it('uses one normalized API base for health, uploads, refresh and downloads',async()=>{
  vi.stubEnv('VITE_API_BASE',' https://integration.test/gateway/// ');
  vi.resetModules();
  const client=await import('./http');
  const fetchMock=vi.fn()
   .mockResolvedValueOnce(Response.json({data:{status:'ok'}}))
   .mockResolvedValueOnce(Response.json({data:{id:'test'}}))
   .mockResolvedValueOnce(new Response(null,{status:401}))
   .mockResolvedValueOnce(Response.json({data:{access_token:'new-access',refresh_token:'new-refresh'}}))
   .mockResolvedValueOnce(new Response('test file'));
  vi.stubGlobal('fetch',fetchMock);
  client.setSession('old-access','old-refresh');
  const upload=new FormData();
  upload.set('file',new Blob(['test upload']));
  await client.checkApiHealth();
  await client.api('/api/v1/imports/files',{method:'POST',body:upload});
  await expect((await client.apiBlob('/api/v1/vault/test/content')).text()).resolves.toBe('test file');
  expect(fetchMock.mock.calls.map(([url])=>url)).toEqual([
   'https://integration.test/gateway/health',
   'https://integration.test/gateway/api/v1/imports/files',
   'https://integration.test/gateway/api/v1/vault/test/content',
   'https://integration.test/gateway/api/v1/auth/refresh',
   'https://integration.test/gateway/api/v1/vault/test/content',
  ]);
  expect(fetchMock.mock.calls[1][1]).toMatchObject({body:upload,headers:{Authorization:'Bearer old-access'}});
  expect(fetchMock.mock.calls[1][1].headers).not.toHaveProperty('Content-Type');
  expect(fetchMock.mock.calls[4][1].headers.Authorization).toBe('Bearer new-access');
  client.clearSession();
 });
 it('preserves document preview error codes and readable messages',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({detail:{code:'DOCUMENT_CONTENT_MISSING',message:'原件不可用'}}),{status:404})));
  const error=await apiBlob('/api/v1/documents/test/pages/1').catch(value=>value);
  expect(error).toBeInstanceOf(ApiError);expect(error.code).toBe('DOCUMENT_CONTENT_MISSING');expect(error.message).toBe('原件不可用');
 });
 it('accepts a healthy backend response',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({status:'ok'}),{status:200,headers:{'Content-Type':'application/json'}})));
  await expect(checkApiHealth()).resolves.toEqual({status:'ok'});
 });
 it('turns a network failure into an actionable message',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
  await expect(checkApiHealth()).rejects.toThrow('VITE_API_BASE');
 });
 it.each([
  'backend.test',
  'https:///backend.test',
  'file:///tmp/backend',
  'https://user:secret@backend.test',
  'https://@backend.test',
  'https://backend.test/?token=private',
  'https://backend.test/#private',
 ])('rejects invalid API base %s with a configuration-only message',async(value)=>{
  vi.stubEnv('VITE_API_BASE',value);
  vi.resetModules();
  await expect(import('./http')).rejects.toMatchObject({
   message:'VITE_API_BASE must be an absolute HTTP(S) URL without credentials, query, or fragment.',
  });
 });
 it('reports only the service origin for failed API requests and file downloads',async()=>{
  vi.stubEnv('VITE_API_BASE','https://backend.test:8443/private-prefix/');
  vi.resetModules();
  const client=await import('./http');
  const path='/api/v1/knowledge/private-id?q=private-search#private-fragment';
  const fetchMock=vi.fn()
   .mockRejectedValueOnce(new TypeError('Underlying detail contains sensitive data'))
   .mockRejectedValueOnce(new DOMException('Underlying detail contains sensitive data','NetworkError'));
  vi.stubGlobal('fetch',fetchMock);
  for(const request of [client.api,client.apiBlob]){
   const error=await request(path).catch(value=>value);
   expect(error.message).toContain('（https://backend.test:8443）');
   expect(error.message).toContain('VITE_API_BASE');
   expect(error.message).not.toMatch(/private|Underlying|\/api\//);
  }
  expect(fetchMock).toHaveBeenCalledWith('https://backend.test:8443/private-prefix'+path,expect.any(Object));
 });
 it('keeps local development addresses and the original abort error',async()=>{
  vi.stubEnv('VITE_API_BASE',' http://10.0.2.2:8000/ ');
  vi.resetModules();
  const client=await import('./http');
  const abort=new DOMException('Aborted','AbortError');
  const fetchMock=vi.fn().mockRejectedValue(abort);
  vi.stubGlobal('fetch',fetchMock);
  await expect(client.checkApiHealth()).rejects.toBe(abort);
  expect(fetchMock).toHaveBeenCalledWith('http://10.0.2.2:8000/health');
 });
 it('preserves structured URL failure codes with a readable message',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({detail:{code:'url_dns_failed',message:'网址 DNS 解析失败'}}),{status:502,headers:{'Content-Type':'application/json'}})));
  const error=await api('/api/v1/imports/url',{method:'POST'}).catch(value=>value);
  expect(error).toBeInstanceOf(ApiError);expect(error.code).toBe('url_dns_failed');expect(error.message).toBe('网址 DNS 解析失败');
 });
});
