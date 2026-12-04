import {reactive} from 'vue';
import {getSessionGeneration} from '../../core/http';
import {candidateSets,sameCandidateDecision,type CandidateSet,type CandidateDecision,type SavedCandidate} from './candidateSets';
const copy=<T>(value:T):T=>JSON.parse(JSON.stringify(value));

export function createCandidateReviewState(client=candidateSets){
 const state=reactive({data:null as CandidateSet|null,drafts:{} as Record<string,CandidateDecision>,
  retained:[] as CandidateDecision[],targets:[] as {id:string;title:string}[],targetError:'',targetQuery:'',targetLoading:false,loading:false,saving:'',error:'',notice:'',blocked:false,
  confirming:'',confirmationLocks:{} as Record<string,boolean>});
 let epoch=0,targetEpoch=0,owner='',batch='';
 function reset(nextOwner='',nextBatch=''){
  epoch++;targetEpoch++;owner=nextOwner;batch=nextBatch;
  Object.assign(state,{data:null,drafts:{},retained:[],targets:[],targetError:'',targetQuery:'',targetLoading:false,loading:false,saving:'',error:'',notice:'',blocked:false,confirming:'',confirmationLocks:{}});
 }
 function ticket(){const current=epoch,session=getSessionGeneration();return ()=>current===epoch&&session===getSessionGeneration()}
 function seed(row:SavedCandidate):CandidateDecision{return copy(row.decision||{
  action:row.candidate.kind==='case'?'create_case':'ignore',title:row.candidate.title,
  source_refs:row.candidate.kind==='case'?[...row.candidate.source_refs]:[],target_case_id:null});}
 async function load(){
  if(!owner||!batch||state.saving||state.confirming)return;
  epoch++;targetEpoch++;state.targetLoading=false;
  const active=ticket();
  // Preserve actual local edits, not untouched defaults from an older revision.
  // Otherwise rereading a colleague's newer draft could silently overwrite it.
  const previous=Object.fromEntries(Object.entries(state.drafts).filter(([id,draft])=>{
   const row=state.data?.candidates.find(item=>item.id===id);
   return !row||!sameCandidateDecision(draft,seed(row));
  }));
  state.loading=true;state.error='';state.notice='';state.blocked=true;
  try{
   const data=await client.latest(batch);
   if(!active())return;
   const drafts:Record<string,CandidateDecision>={};
   for(const row of data?.candidates||[]){
    drafts[row.id]=copy(previous[row.id]||seed(row));
   }
   state.retained.push(...Object.entries(previous).filter(([id])=>!drafts[id]).map(([,value])=>copy(value)));
   state.data=data;state.drafts=drafts;state.blocked=false;
   if(Object.keys(previous).length)state.notice='已重新读取当前版本；原输入已保留，请核对后再保存。';
   state.targets=[];state.targetError='';
   if(data?.candidates.length){
    try{const targets=await client.targets();if(active())state.targets=targets}
    catch{if(active())state.targetError='已有事项列表读取失败，暂不能选择关联；可重新读取后重试。'}
   }
  }catch{
   // Keep the last successfully read rows as the edit baseline. They remain
   // blocked until a fresh read succeeds; untouched drafts must not become edits.
   if(active()){state.error='候选读取失败，当前状态尚未核实。请重试；原输入仍保留。'}
  }finally{if(active())state.loading=false}
 }
 function canSave(row:SavedCandidate){
  const draft=state.drafts[row.id];
  return !!state.data&&!state.data.review_required&&!row.confirmation&&!state.loading&&!state.saving&&!state.blocked&&!state.confirming&&!state.confirmationLocks[row.id]&&
   (draft?.action!=='link_case'||(!state.targetLoading&&state.targets.some(target=>target.id===draft.target_case_id)));
 }
 async function searchTargets(){
  if(!owner||!batch||state.saving||state.loading||state.confirming)return;
  const active=ticket(),sequence=++targetEpoch;state.targetLoading=true;state.targetError='';
  try{const targets=await client.targets(state.targetQuery);if(active()&&sequence===targetEpoch)state.targets=targets}
  catch{if(active()&&sequence===targetEpoch){state.targets=[];state.targetError='已有事项列表读取失败，请重试搜索。'}}
  finally{if(active()&&sequence===targetEpoch)state.targetLoading=false}
 }
 async function save(id:string){
  const row=state.data?.candidates.find(item=>item.id===id),draft=state.drafts[id];
  if(!row||!draft||!canSave(row))return;
  const active=ticket(),set=state.data!;
  const request=copy(draft);
  state.saving=id;state.error='';state.notice='';
  try{
   const result=await client.save(set.id,row,request);
   if(!active())return;
   row.decision_revision=result.decision_revision;row.decision=result.decision;
   state.notice='核对草稿已保存，尚未执行正式事项确认。';
  }catch(error:any){
   if(active()){
    state.blocked=true;
    state.error=error?.status===409?'候选或决策已变化，原输入已保留。请重新读取并核对。':
     '保存结果尚未核实，原输入已保留。请先重新读取核对，不要连续重试保存。';
   }
  }finally{if(active())state.saving=''}
 }
 function discard(id:string){
  const row=state.data?.candidates.find(item=>item.id===id);
  if(!row||state.saving||state.confirming||state.confirmationLocks[id])return;
  state.drafts[id]=seed(row);
 }
 return {state,reset,load,save,discard,canSave,searchTargets,dispose:()=>reset()};
}
export type CandidateReviewController=ReturnType<typeof createCandidateReviewState>;
