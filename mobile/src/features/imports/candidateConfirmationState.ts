import {reactive,watch} from 'vue';
import {getSessionGeneration} from '../../core/http';
import {candidateConfirmations,confirmationJournal,parsePending,type ConfirmationJournal,type PendingConfirmation,type ConfirmationReceipt} from './candidateConfirmations';
import {sameCandidateDecision,type SavedCandidate} from './candidateSets';
import type {CandidateReviewController} from './candidateReviewState';

export function createCandidateConfirmationState(review:CandidateReviewController,client=candidateConfirmations,
 journal?:ConfirmationJournal,key=()=>crypto.randomUUID()){
 const state=reactive({conflicts:[] as string[],pending:[] as PendingConfirmation[],consent:{} as Record<string,boolean>,receipts:[] as ConfirmationReceipt[],busy:'',error:'',notice:'',storageError:false});
 let owner='',batch='',epoch=0;
 const stop=watch(()=>JSON.stringify([review.state.data?.id,review.state.drafts,review.state.data?.candidates.map(r=>r.decision_revision)]),()=>{state.consent={}},{flush:'sync'});
 function store(){return journal||(journal=confirmationJournal(window.sessionStorage))}
 function locks(){review.state.confirmationLocks=Object.fromEntries(state.pending.map(p=>[p.candidateId,true]))}
 function reset(nextOwner:string,nextBatch:string){
  epoch++;
  // A session change clears only this view. Unknown requests remain in the
  // original owner's partition until a receipt or a proven zero-write failure.
  owner=nextOwner;batch=nextBatch;
  Object.assign(state,{conflicts:[],pending:[],consent:{},receipts:[],busy:'',error:'',notice:'',storageError:false});
  if(owner&&batch){try{state.pending=store().read(owner,batch)}catch{state.storageError=true;state.error='本次确认的恢复信息无法读取，暂不能发起新确认。请保留当前页面并检查浏览器存储。'}}
  state.conflicts=state.pending.filter(p=>p.retry_blocked).map(p=>p.request.operation_key);
  locks();review.state.confirming='';
 }
 function activeTicket(){const e=epoch,g=getSessionGeneration();return ()=>e===epoch&&g===getSessionGeneration()}
 function canConfirm(row:SavedCandidate){
  return !!owner&&!state.storageError&&!state.busy&&state.pending.length<20&&!review.state.confirming&&review.canSave(row)&&
   row.decision_revision>0&&!!row.decision&&
   sameCandidateDecision(review.state.drafts[row.id],row.decision)&&state.consent[row.id]===true;
 }
 function sameRequest(a:PendingConfirmation,b:PendingConfirmation){
  return a.setId===b.setId&&a.candidateId===b.candidateId&&JSON.stringify(a.request)===JSON.stringify(b.request);
 }
 function updateJournal(change:(latest:PendingConfirmation[])=>PendingConfirmation[]){
  // A previous view may have recorded a conflict since this view last read the batch.
  const storage=store(),values=change(storage.read(owner,batch));
  storage.write(owner,batch,values);
  state.pending=values;
  state.conflicts=values.filter(item=>item.retry_blocked).map(item=>item.request.operation_key);
  locks();
 }
 function removePending(p:PendingConfirmation){
  updateJournal(latest=>latest.filter(item=>!sameRequest(item,p)));
 }
 function accept(p:PendingConfirmation,receipt:ConfirmationReceipt){
  const row=review.state.data?.id===p.setId?review.state.data.candidates.find(r=>r.id===p.candidateId):undefined;
  if(row)row.confirmation={action:receipt.action,case_id:receipt.case_id};
  state.receipts=[...state.receipts.filter(item=>item.operation_key!==receipt.operation_key),receipt].slice(-20);
  try{removePending(p)}
  catch{state.error='已取得成功回执，但本机恢复记录未清除；可继续查询原回执。'}
  state.consent[p.candidateId]=false;
  state.notice=receipt.action==='ignore'?'已正式忽略此候选。':'事项已确认；请打开事项继续核对日期与行动，随后才会生成任务。';
 }
 async function execute(p:PendingConfirmation,lookup:boolean){
  const context=epoch,active=activeTicket(),origin={owner,batch,session:getSessionGeneration(),pending:parsePending(p)},storage=store();
  state.busy=p.request.operation_key;review.state.confirming=p.candidateId;state.error='';state.notice='';review.state.notice='';
  try{const receipt=await (lookup?client.receipt(p):client.confirm(p));if(active())accept(p,receipt)}
  catch(error:any){
   // A disposed view still owns the original request's conflict acknowledgement.
   // Compare against the current partition; never recreate a cleared/replaced entry.
   if(error?.status===409&&error?.code==='OPERATION_KEY_CONFLICT'&&origin.session===getSessionGeneration()){
    try{
     const values=storage.read(origin.owner,origin.batch);
     const matches=(item:PendingConfirmation)=>sameRequest(item,origin.pending);
     if(values.some(matches))storage.write(origin.owner,origin.batch,values.map(item=>matches(item)?{...item,retry_blocked:true as const}:item));
    }catch{if(active())state.storageError=true}
   }
   if(active()){
   // Only explicit zero-write business failures unlock a fresh review. Generic
   // HTTP errors, key conflicts, invalid responses and lookup 404 stay unknown.
   const zeroWrite:Record<string,number>={CANDIDATE_STALE:409,SOURCE_STALE:409,CASE_REVIEW_STALE:409,
    CASE_NOT_WRITABLE:409,CANDIDATE_ALREADY_FINAL:409,CANDIDATE_NOT_FOUND:404,
    CONFIRMATION_INVALID:422,CONFIRMATION_CONSENT_REQUIRED:422,CONFIRMATION_SOURCE_SELECTION_INVALID:422,
    CANDIDATE_KIND_UNSUPPORTED:422,CONFIRMATION_MIGRATION_REQUIRED:503};
   if(!lookup&&typeof error?.code==='string'&&Object.prototype.hasOwnProperty.call(zeroWrite,error.code)&&zeroWrite[error.code]===error?.status){
    try{removePending(p)}
    catch{state.storageError=true}
    review.state.blocked=true;state.consent[p.candidateId]=false;
    state.error='服务端拒绝了本次确认，未写入正式事项。请重新读取候选并核对；服务未就绪时需等待接入。';
   }else if(error?.status===409&&error?.code==='OPERATION_KEY_CONFLICT'){
    if(!state.conflicts.includes(p.request.operation_key))state.conflicts.push(p.request.operation_key);
    try{state.pending=store().read(owner,batch);locks()}
    catch{state.storageError=true}
    state.error='原操作键与请求内容冲突，已停止重试。请保留原请求并交由维护人员核实；不会更换操作键。';
   }else state.error=lookup&&error?.status===404&&error?.code==='CONFIRMATION_NOT_FOUND'?
    '尚未查到成功回执，原请求仍可能在处理中。可以稍后查询，或手动按原键重试；请勿另建确认请求。':
    error?.status===409?'确认发生冲突，当前结果仍需核对。请先查询原回执，再重新读取候选；不会自动更换操作键。':
    '确认结果尚未核实。已保留原请求，请查询回执或手动按原键重试。';
  }}
  finally{if(context===epoch){state.busy='';review.state.confirming='';if(!active())state.error='登录会话已变化，结果尚未核实。请在原账户重新读取并查询原回执。'}}
 }
 async function confirm(id:string){
  const row=review.state.data?.candidates.find(r=>r.id===id),set=review.state.data;
  if(!set||!row||!canConfirm(row))return;
  const context=epoch,active=activeTicket(),decision=JSON.parse(JSON.stringify(row.decision!));
  state.busy='preparing';review.state.confirming=id;state.error='';state.notice='';
  try{
   const targetRevision=decision.action==='link_case'?await client.targetRevision(decision.target_case_id!):null;
   if(!active())return;
   // randomUUID uses only the server's safe operation-key alphabet. Validate
   // before storage/POST as well, including when a custom key factory is used.
   const pending=parsePending({setId:set.id,candidateId:row.id,request:{operation_key:key(),
    expected_analysis_version:set.analysis_version,expected_batch_revision:set.batch_revision,
    expected_snapshot_sha256:set.snapshot_sha256,expected_decision_revision:row.decision_revision,
    action:decision.action,source_refs:[...decision.source_refs],target_case_id:decision.target_case_id,
    expected_target_review_revision:targetRevision,consent:true}});
   // Durably retain the exact request before POST. Failure here sends nothing.
   updateJournal(latest=>[...latest,pending]);
   await execute(pending,false);
  }catch{if(active())state.error='未发送正式确认：目标版本或本机恢复信息无法准备，请重新核对后再试。'}
  finally{if(context===epoch){state.busy='';review.state.confirming=''}}
 }
 async function recover(operationKey:string,retry=false){
  if(!owner||state.busy||review.state.loading||review.state.saving)return;
  try{state.pending=store().read(owner,batch);state.conflicts=state.pending.filter(p=>p.retry_blocked).map(p=>p.request.operation_key);locks()}
  catch{state.storageError=true;state.error='确认恢复信息无法读取，请保留原请求，暂不能重试。';return}
  if(state.storageError||(retry&&state.conflicts.includes(operationKey)))return;
  const p=state.pending.find(item=>item.request.operation_key===operationKey);if(p)await execute(p,!retry);
 }
 return {state,reset,confirm,recover,canConfirm,dispose(){stop();epoch++;owner='';batch='';state.pending=[];state.receipts=[];state.consent={};review.state.confirming=''}};
}
export type CandidateConfirmationController=ReturnType<typeof createCandidateConfirmationState>;
