import {normalizeApiBase} from './api-base.mjs';

const configuredBase=normalizeApiBase(import.meta.env.VITE_API_BASE);
const base=configuredBase||'http://127.0.0.1:8000';
const serviceOrigin=new URL(base).origin;
export const apiBase=base;
export const apiConfigured=Boolean(configuredBase);
export const apiNeedsConfiguration=!apiConfigured&&typeof window!=='undefined'&&window.location.protocol==='https:'&&window.location.hostname==='localhost';

type Session={
 generation:number;
 tokens:{access:string;refresh:string};
 pending:Promise<void>|null;
};
let session:Session={generation:0,tokens:{access:'',refresh:''},pending:null};

export function hasSession(){return Boolean(session.tokens.access)}
export function getSessionGeneration(){return session.generation}
export function setSession(access:string,refresh:string){
 session={generation:session.generation+1,tokens:{access,refresh},pending:null};
 return session.generation;
}
export function clearSession(){setSession('','')}

export class SessionChangedError extends Error {
 constructor(){super('登录会话已变化，请重试');this.name='SessionChangedError'}
}
export function assertCurrentSession(generation:number){
 if(generation!==session.generation)throw new SessionChangedError();
}

export class ApiError extends Error {constructor(message:string,public code?:string,public status?:number){super(message);this.name='ApiError'}}
function responseError(body:any,status:number){const detail=body?.detail;if(detail&&typeof detail==='object')return new ApiError(detail.message||`请求失败 (${status})`,detail.code,status);return new ApiError(detail||body?.error?.message||`请求失败 (${status})`,body?.error?.code,status)}
function connectionError(e:any){
 if(e?.name==='AbortError')return e;
 return Error(`无法连接在线服务（${serviceOrigin}）。请检查网络、HTTPS 证书和服务端 CORS 设置，并核对构建时的 VITE_API_BASE。浏览器修改配置后请重启开发服务；Android 修改地址后请重新构建安装。`);
}

async function send(path:string,init?:RequestInit){
 try{return await (init?fetch(base+path,init):fetch(base+path))}
 catch(e){throw connectionError(e)}
}
function jsonPost(value:object):RequestInit {
 return {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)};
}
function withAccess(init:RequestInit,access:string):RequestInit {
 return {...init,headers:{...init.headers,...(access?{Authorization:'Bearer '+access}:{})}};
}
async function readJson(response:Response){
 const body=await response.json().catch(()=>({}));
 if(!response.ok)throw responseError(body,response.status);
 return body.data??body;
}
async function readBlob(response:Response){
 if(!response.ok)throw responseError(await response.json().catch(()=>({})),response.status);
 return response.blob();
}

function renew(origin:Session){
 if(!origin.pending){
  // Each generation owns its refresh task, including its final cleanup.
  origin.pending=(async()=>{
   const response=await send('/api/v1/auth/refresh',jsonPost({token:origin.tokens.refresh}));
   assertCurrentSession(origin.generation);
   if(!response.ok)throw Error('会话已过期');
   const {data}=await response.json();
   assertCurrentSession(origin.generation);
   origin.tokens={access:data.access_token,refresh:data.refresh_token};
  })().finally(()=>{origin.pending=null});
 }
 return origin.pending;
}

async function request<T>(path:string,init:RequestInit,read:(response:Response)=>Promise<T>,retry:boolean,authenticated=true):Promise<T>{
 const origin=session;
 const tokens=origin.tokens;
 try{
  let response=await send(path,withAccess(init,authenticated?tokens.access:''));
  assertCurrentSession(origin.generation);
  if(response.status===401&&retry&&origin.tokens.refresh){
   // Another request may already have rotated the exact credentials this 401 used.
   if(tokens===origin.tokens)await renew(origin);
   assertCurrentSession(origin.generation);
   response=await send(path,withAccess(init,origin.tokens.access));
   assertCurrentSession(origin.generation);
  }
  return await read(response);
 }finally{
  // Fetch and body decoding can complete in different sessions.
  assertCurrentSession(origin.generation);
 }
}

export async function checkApiHealth(signal?:AbortSignal){
 const response=await send('/health',signal?{signal}:undefined);
 if(!response.ok)throw Error(`服务返回 HTTP ${response.status}`);
 return response.json();
}
export function api(path:string,init:RequestInit={},retry=true):Promise<any>{
 const headers={...(init.body instanceof FormData?{}:{'Content-Type':'application/json'}),...init.headers};
 return request(path,{...init,headers},readJson,retry);
}
export function apiBlob(path:string,retry=true):Promise<Blob>{
 return request(path,{},readBlob,retry);
}

type LoginResult={access_token:string;refresh_token:string;expires_in:number;user:{id:string;email:string}};
function publicAuth(path:string,value:object){
 return request('/api/v1/auth'+path,jsonPost(value),readJson,false,false);
}
export const auth={
 register:(email:string,password:string)=>publicAuth('/register',{email,password}),
 verify:(token:string)=>publicAuth('/verify',{token}),
 login:(email:string,password:string):Promise<LoginResult>=>publicAuth('/login',{email,password,device_name:'移动端'}),
 resetRequest:(email:string)=>publicAuth('/password/reset-request',{email}),
 reset:(token:string,password:string)=>publicAuth('/password/reset',{token,password}),
 sessions:()=>api('/api/v1/auth/sessions'),
 revokeSession:(id:string)=>api('/api/v1/auth/sessions/'+encodeURIComponent(id),{method:'DELETE'}),
 async logout(){
  const {access,refresh}=session.tokens;
  clearSession();
  if(refresh){
   const response=await send('/api/v1/auth/logout',withAccess(jsonPost({token:refresh}),access));
   await readJson(response);
  }
 },
};
