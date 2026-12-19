import {ApiError,api} from '../../core/http';

/** Private C05 requests: abort reads/writes after a bounded wait; a lost write is unknown. */
export async function knowledgeRequest(path:string,init:RequestInit={}){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),20000);
  try{return await api(path,{...init,signal:controller.signal})}finally{clearTimeout(timer)}
}
export function uncertain(error:any){return !(error instanceof ApiError)||!error.status||error.status>=500}
export function knowledgeError(error:any){
  if(error?.status===401)return '登录已过期，请重新登录。';
  if(error?.status===403)return '当前账户无权执行此操作。';
  if(error?.status===404)return '资料已失效或当前账户不可读取，请重新加载。';
  if(error?.name==='AbortError')return '请求超时，请检查连接后重新读取。';
  return error?.message||'服务暂不可用，请稍后重试。';
}
export function isKnowledgeEvidence(item:any){return item.locator==='用户确认关联知识条款'}
