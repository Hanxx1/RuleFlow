import {computed,onScopeDispose,ref,watch} from 'vue';
import {emptyWorkspace,loadWorkspace,type Workspace} from './clientWorkspace';
import {matchLocal} from './localMatching';

// C-owned UI read lifecycle. No new storage or server/profile synchronization.
export function useLocalMatchState(owner:()=>string,caseId:()=>string,resources:()=>any,
 read:(owner:string)=>Promise<Workspace>=loadWorkspace){
 const data=ref(emptyWorkspace(owner())),loading=ref(true),error=ref('');
 let generation=0,alive=true;
 const result=computed(()=>matchLocal(resources()||{},data.value,caseId()));
 const relevance=computed(()=>loading.value||error.value?'UNKNOWN':result.value.relevance);
 async function refresh(){
  if(!alive)return;
  const request=++generation,identity=owner();
  loading.value=true;error.value='';data.value=emptyWorkspace(identity);
  try{
   const loaded=await read(identity);
   if(!alive||request!==generation||identity!==owner())return;
   if(loaded.owner!==identity)throw Error('owner mismatch');
   data.value=loaded;
  }catch{
   if(alive&&request===generation&&identity===owner())error.value='本机资料暂时无法读取，请重试；当前资格待核对。';
  }finally{if(alive&&request===generation)loading.value=false}
 }
 watch(()=>[owner(),caseId(),resources()],()=>{void refresh()},{flush:'sync'});
 onScopeDispose(()=>{alive=false;++generation;data.value=emptyWorkspace(owner())});
 return {result,relevance,loading,error,refresh};
}
