import {normalizeApiBase} from './api-base.mjs';

const configuredBase=normalizeApiBase(import.meta.env.VITE_API_BASE);
const base=configuredBase||'http://127.0.0.1:8000';
const serviceOrigin=new URL(base).origin;
export const apiBase=base;
export const apiConfigured=Boolean(configuredBase);
export const apiNeedsConfiguration=!apiConfigured&&typeof window!=='undefined'&&window.location.protocol==='https:'&&window.location.hostname==='localhost';
let access='';let refresh='';let pending:Promise<void>|null=null;
export function hasSession(){return Boolean(access)}
export function setSession(a:string,r:string){access=a;refresh=r} export function clearSession(){access='';refresh=''}
export class ApiError extends Error {constructor(message:string,public code?:string,public status?:number){super(message);this.name='ApiError'}}
function responseError(body:any,status:number){const detail=body?.detail;if(detail&&typeof detail==='object')return new ApiError(detail.message||`请求失败 (${status})`,detail.code,status);return new ApiError(detail||body?.error?.message||`请求失败 (${status})`,body?.error?.code,status)}
function connectionError(_path:string,e:any){
 if(e?.name==='AbortError')return e;
 return Error(`无法连接在线服务（${serviceOrigin}）。请检查网络、HTTPS 证书和服务端 CORS 设置，并核对构建时的 VITE_API_BASE。浏览器修改配置后请重启开发服务；Android 修改地址后请重新构建安装。`);
}
async function renew(){if(!refresh)throw Error('会话已过期');if(!pending)pending=fetch(base+'/api/v1/auth/refresh',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:refresh})}).catch(e=>{throw connectionError('/api/v1/auth/refresh',e)}).then(async r=>{if(!r.ok)throw Error('会话已过期');const d=(await r.json()).data;setSession(d.access_token,d.refresh_token)}).finally(()=>pending=null);return pending}
export async function checkApiHealth(){let r:Response;try{r=await fetch(base+'/health')}catch(e){throw connectionError('/health',e)}if(!r.ok)throw Error(`服务返回 HTTP ${r.status}`);return r.json()}
export async function api(path:string,init:RequestInit={},retry=true):Promise<any>{const multipart=init.body instanceof FormData;let r:Response;try{r=await fetch(base+path,{...init,headers:{...(multipart?{}:{'Content-Type':'application/json'}),...(init.headers||{}),...(access?{Authorization:'Bearer '+access}:{})}})}catch(e){throw connectionError(path,e)}if(r.status===401&&retry&&refresh){await renew();return api(path,init,false)};let body:any={};try{body=await r.json()}catch{body={}}if(!r.ok)throw responseError(body,r.status);return body.data??body}
export async function apiBlob(path:string,retry=true):Promise<Blob>{let r:Response;try{r=await fetch(base+path,{headers:{...(access?{Authorization:'Bearer '+access}:{})}})}catch(e){throw connectionError(path,e)}if(r.status===401&&retry&&refresh){await renew();return apiBlob(path,false)}if(!r.ok){let body:any={};try{body=await r.json()}catch{}throw responseError(body,r.status)}return r.blob()}
export const auth={register:(email:string,password:string)=>api('/api/v1/auth/register',{method:'POST',body:JSON.stringify({email,password})}),verify:(token:string)=>api('/api/v1/auth/verify',{method:'POST',body:JSON.stringify({token})}),login:async(email:string,password:string)=>{const d=await api('/api/v1/auth/login',{method:'POST',body:JSON.stringify({email,password,device_name:'移动端'})});setSession(d.access_token,d.refresh_token);return d},resetRequest:(email:string)=>api('/api/v1/auth/password/reset-request',{method:'POST',body:JSON.stringify({email})}),reset:(token:string,password:string)=>api('/api/v1/auth/password/reset',{method:'POST',body:JSON.stringify({token,password})}),sessions:()=>api('/api/v1/auth/sessions'),revokeSession:(id:string)=>api('/api/v1/auth/sessions/'+encodeURIComponent(id),{method:'DELETE'}),logout:async()=>{const token=refresh;try{if(token)await api('/api/v1/auth/logout',{method:'POST',body:JSON.stringify({token})},false)}finally{clearSession()}}};
