import {computed,onScopeDispose,ref,watch} from 'vue';
import {emptyWorkspace,loadWorkspace,type Workspace} from './clientWorkspace';
import {matchLocal} from './localMatching';

// C-owned UI read lifecycle. No new storage or server/profile synchronization.
export function useLocalMatchState(owner:()=>string,caseId:()=>string,resources:()=>any,
 read:(owner:string)=>Promise<Workspace>=loadWorkspace){
 const data=ref(emptyWorkspace(owner())),loading=ref(true),error=ref('');
 const shanghaiDay=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
 const today=ref(shanghaiDay());
 let generation=0,alive=true,dayTimer:ReturnType<typeof setTimeout>|undefined;
 const result=computed(()=>matchLocal(resources()||{},data.value,caseId(),today.value));
 const relevance=computed(()=>loading.value||error.value?'UNKNOWN':result.value.relevance);
 function clearDayTimer(){if(dayTimer!==undefined){clearTimeout(dayTimer);dayTimer=undefined}}
 function scheduleDayCheck(){
  clearDayTimer();if(!alive)return;
  today.value=shanghaiDay();
  // Match the existing Shanghai date-only validity rule. Browser timers may
  // resume late after sleep; always sample the current date, never add one day.
  const delay=86400000-((Date.now()+8*3600000)%86400000);
  dayTimer=setTimeout(scheduleDayCheck,delay);
 }
 async function refresh(){
  if(!alive)return;
  const request=++generation,identity=owner();
  clearDayTimer();today.value=shanghaiDay();
  loading.value=true;error.value='';data.value=emptyWorkspace(identity);
  try{
   const loaded=await read(identity);
   if(!alive||request!==generation||identity!==owner())return;
   if(loaded.owner!==identity)throw Error('owner mismatch');
   data.value=loaded;
  }catch{
   if(alive&&request===generation&&identity===owner())error.value='本机资料暂时无法读取，请重试；当前资格待核对。';
  }finally{if(alive&&request===generation){scheduleDayCheck();loading.value=false}}
 }
 watch(()=>[owner(),caseId(),resources()],()=>{void refresh()},{flush:'sync'});
 onScopeDispose(()=>{alive=false;++generation;clearDayTimer();data.value=emptyWorkspace(owner())});
 return {result,relevance,loading,error,refresh};
}
