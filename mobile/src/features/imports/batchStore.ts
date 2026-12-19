import {computed,ref,watch} from 'vue';
import {defineStore} from 'pinia';
import {api,getSessionGeneration,hasSession,SessionChangedError} from '../../core/http';
import {useAccountStore} from '../../stores/account';
import type {ImportBatch} from '../../types/product';

const base='/api/v1/import-batches';
const currentBatchKey=(owner:string)=>'zhishi-active-import-batch:'+encodeURIComponent(owner);
const batchPath=(id:string)=>base+'/'+encodeURIComponent(id);
type DraftInputs={title:string;text:string;url:string;files:File[]};
type BatchRequest=(path:string,init?:RequestInit)=>Promise<ImportBatch>;
// Only a 422 from these source POSTs is a known pre-write validation refusal.
// Readback errors (including 422) and failures after an acknowledged stage stay unknown.
export class SourceWriteRejected extends Error {}


export const useImportBatchStore=defineStore('import-batch',()=>{
  const account=useAccountStore();
  const owner=computed(()=>account.user?.id);
  const storageKey=computed(()=>owner.value?currentBatchKey(owner.value):'');
  function restore(){
    try{return storageKey.value ? globalThis.localStorage?.getItem(storageKey.value)||'' : ''}
    catch{return ''}
  }
  const data=ref<ImportBatch|null>(null);
  const activeBatchId=ref(restore());
  const loading=ref(false);
  const error=ref('');
  let ownerRequests=new AbortController();
  let sequence=0;

  watch(owner,()=>{
    ownerRequests.abort();
    ownerRequests=new AbortController();
    data.value=null;
    activeBatchId.value=restore();
    loading.value=false;
    error.value='';
  },{flush:'sync'});

  function captureOwner(){
    const signal=ownerRequests.signal;
    const generation=getSessionGeneration();
    return {signal,isCurrent:()=>!signal.aborted&&generation===getSessionGeneration()};
  }

  function remember(id:string){
    activeBatchId.value=id;
    if(!storageKey.value)return;
    try{globalThis.localStorage?.setItem(storageKey.value,id)}
    catch{/* The current tab still retains the active batch. */}
  }

  function clearActive(){
    activeBatchId.value='';
    if(!storageKey.value)return;
    try{globalThis.localStorage?.removeItem(storageKey.value)}
    catch{/* The current tab has cleared its active batch. */}
  }

  async function run(operation:(request:BatchRequest,publish:(batch:ImportBatch)=>void)=>Promise<ImportBatch>,id?:string){
    const {signal,isCurrent}=captureOwner();
    const call=++sequence;
    // Older calls in the same account may finish their writes but cannot publish over a newer call.
    const canPublish=()=>isCurrent()&&call===sequence;
    const request:BatchRequest=async(path,init)=>{
      if(!isCurrent())throw new SessionChangedError();
      const result=await api(path,{...init,signal});
      if(!isCurrent())throw new SessionChangedError();
      return result;
    };
    const publish=(batch:ImportBatch)=>{
      if(!canPublish())return;
      data.value=batch;
      remember(batch.id);
    };
    if(id&&data.value?.id!==id)data.value=null;
    loading.value=true;
    error.value='';
    try{
      if(!owner.value||!hasSession()||account.loading)throw Error('请登录后管理导入批次');
      const batch=await operation(request,publish);
      if(!canPublish())return;
      publish(batch);
      return batch;
    }catch(problem){
      if(!canPublish())return;
      error.value=problem instanceof Error?problem.message:'导入批次操作失败';
      throw problem;
    }finally{
      if(canPublish())loading.value=false;
    }
  }

  const createBatch=(request:BatchRequest,title?:string)=>request(base,{method:'POST',body:JSON.stringify({title:title||undefined})});
  const create=(title?:string)=>run(request=>createBatch(request,title));
  const load=(id:string)=>run(request=>request(batchPath(id)),id);

  function saveSources(targetId:string|undefined,draft:DraftInputs){
    return run(async(request,publish)=>{
      let id=targetId;
      if(!id){
        const batch=await createBatch(request,draft.title.trim());
        publish(batch);
        id=batch.id;
      }
      const path=batchPath(id);
      let acknowledged=false;
      const sourcePost:BatchRequest=async(path,init)=>{
        try{const result=await request(path,init);acknowledged=true;return result}
        catch(error:any){
          if(!acknowledged&&error?.status===422)throw new SourceWriteRejected(error.message);
          throw error;
        }
      };
      if(draft.text.trim())await sourcePost(path+'/sources/text',{method:'POST',body:JSON.stringify({text:draft.text.trim(),title:draft.title.trim()||undefined,consent:true})});
      if(draft.url.trim())await sourcePost(path+'/sources/url',{method:'POST',body:JSON.stringify({url:draft.url.trim(),title:draft.title.trim()||undefined,consent:true,include_attachments:true})});
      if(draft.files.length){
        const form=new FormData();
        draft.files.forEach(file=>form.append('files',file));
        form.append('consent','true');
        await sourcePost(path+'/sources/files',{method:'POST',body:form});
      }
      return request(path);
    },targetId);
  }

  function removeSource(id:string,sourceId:string){
    return run(async request=>{
      const path=batchPath(id);
      await request(path+'/sources/'+encodeURIComponent(sourceId),{method:'DELETE'});
      return request(path);
    },id);
  }

  function importAttachment(id:string,sourceId:string,index:number){
    return run(async request=>{
      const path=batchPath(id);
      await request(path+'/sources/'+encodeURIComponent(sourceId)+'/attachments',{method:'POST',body:JSON.stringify({index,consent:true})});
      return request(path);
    },id);
  }

  const analyze=(id:string)=>run(request=>request(batchPath(id)+'/analyze',{method:'POST'}),id);
  return {data,activeBatchId,loading,error,captureOwner,clearActive,create,load,saveSources,removeSource,importAttachment,analyze};
});
