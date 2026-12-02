import {afterEach,describe,expect,it,vi} from 'vitest';
import {api,apiBlob,ApiError,checkApiHealth,clearSession} from './http';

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
