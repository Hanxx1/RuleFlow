import {computed,ref,watch} from 'vue';
import {defineStore} from 'pinia';
import {clearShared,readShared,takeSharedFiles} from '../../core/native/share';
import {getSessionGeneration} from '../../core/http';
import {useAccountStore} from '../../stores/account';
import type {ImportDraftSource} from '../../types/product';

export const useImportDraftStore=defineStore('import-draft',()=>{
  const account=useAccountStore();
  const title=ref('');
  const text=ref('');
  const url=ref('');
  const files=ref<File[]>([]);
  const cameFromShare=ref(false);
  const shareCount=ref(0);
  const unassignedShareCount=ref(0);
  const shareItems=new Map<string,boolean>();
  const retiredShares=new Set<string>();
  let ownerVersion=0;
  let revision=0;
  watch(()=>[title.value,text.value,url.value,cameFromShare.value,...files.value],
    ()=>{revision++},{flush:'sync'});
  let pending:Promise<unknown>=Promise.resolve();

  const sources=computed<ImportDraftSource[]>(()=>{
    const result:ImportDraftSource[]=[];
    if(text.value.trim())result.push({id:'text',kind:'text',label:cameFromShare.value?'分享文字':'粘贴文字',detail:`${text.value.trim().length} 个字符`});
    if(url.value.trim())result.push({id:'url',kind:'url',label:'网页链接',detail:url.value.trim()});
    files.value.forEach((file,index)=>result.push({id:`file-${index}`,kind:'file',label:file.name,detail:formatBytes(file.size),file}));
    return result;
  });
  const sourceKinds=computed(()=>new Set(sources.value.map(item=>item.kind)));

  function remove(id:string){
    if(id==='text'){text.value='';cameFromShare.value=false}
    else if(id==='url')url.value='';
    else if(id.startsWith('file-'))files.value.splice(Number(id.slice(5)),1);
  }
  function captureOwner(){
    const version=ownerVersion;
    const generation=getSessionGeneration();
    return ()=>version===ownerVersion&&generation===getSessionGeneration();
  }
  // Serialize queue reads with save and discard across ImportView remounts.
  function runWithDraft<T>(operation:(isCurrent:()=>boolean)=>Promise<T>){
    const isCurrent=captureOwner();
    const next=pending.then(()=>isCurrent()?operation(isCurrent):undefined);
    pending=next.catch(()=>{});
    return next;
  }

  async function clearShares(ids:string[]){
    if(!ids.length)return true;
    try{await clearShared(ids);return true}
    catch{return false}
  }

  function captureRevision(){
    const sameOwner=captureOwner();
    const version=revision;
    return ()=>sameOwner()&&version===revision;
  }

  function captureDraft(){
    const isCurrent=captureRevision();
    const inputs={title:title.value,text:text.value,url:url.value,files:[...files.value]};
    return {inputs,isCurrent,finish(){
      if(!isCurrent())return;
      // Acknowledging a snapshot may clear only the exact revision that was submitted.
      const cleared=resetDraft();
      return {cleared,isCurrent:captureRevision()};
    }};
  }

  function resetDraft(){
    revision++;
    const ids=[...shareItems.keys()];
    // Keep retired IDs blocked until the native queue confirms they are gone.
    ids.forEach(id=>retiredShares.add(id));
    shareItems.clear();
    title.value='';text.value='';url.value='';files.value=[];cameFromShare.value=false;shareCount.value=0;
    return clearShares(ids);
  }

  watch(()=>account.user?.id,()=>{
    ownerVersion++;
    pending=Promise.resolve();
    unassignedShareCount.value=0;
    void resetDraft();
  },{flush:'sync'});

  function loadShares(){
    return runWithDraft(async isCurrent=>{
      const pendingItems=await readShared();
      if(!isCurrent())return;
      const pendingIds=new Set(pendingItems.map(item=>item.id));
      for(const id of retiredShares)if(!pendingIds.has(id))retiredShares.delete(id);
      const items=pendingItems.filter(item=>!retiredShares.has(item.id));
      void clearShares(pendingItems.filter(item=>retiredShares.has(item.id)).map(item=>item.id));
      // The bridge supplies a device-wide queue. Once identity has changed, a
      // fresh read can still include entries left over from the previous owner.
      if(ownerVersion>0){
        unassignedShareCount.value=items.length;
        return;
      }
      shareCount.value=items.length;
      for(const item of items){
        if(shareItems.has(item.id))continue;
        shareItems.set(item.id,false);
        revision++;
      }
      let unreadable=false;
      for(const item of items){
        if(shareItems.get(item.id))continue;
        if(item.state==='pending'&&item.kind==='file'){
          try{
            const sharedFiles=await takeSharedFiles([item]);
            if(!isCurrent())return;
            files.value=[...files.value,...sharedFiles];
          }catch{
            if(!isCurrent())return;
            unreadable=true;
            continue;
          }
        }else if(item.state==='pending'&&item.text){
          if(item.kind==='text'){
            text.value=[text.value,item.text].filter(Boolean).join('\n');
            cameFromShare.value=true;
          }else if(item.kind==='url'){
            if(!url.value)url.value=item.text;
            else if(url.value!==item.text)text.value=[text.value,item.text].filter(Boolean).join('\n');
          }
        }
        shareItems.set(item.id,true);
      }
      if(items.some(item=>item.state==='failed')||unreadable)
        return '部分分享内容未读取成功（权限、体积或数量限制），请重新选择；有效项仍可核对。';
    });
  }

  return {title,text,url,files,cameFromShare,sources,sourceKinds,shareCount,unassignedShareCount,remove,captureOwner,captureDraft,runWithDraft,loadShares};
});

function formatBytes(value:number){
  if(value<1024)return `${value} B`;
  if(value<1024*1024)return `${(value/1024).toFixed(1)} KB`;
  return `${(value/1024/1024).toFixed(1)} MB`;
}
