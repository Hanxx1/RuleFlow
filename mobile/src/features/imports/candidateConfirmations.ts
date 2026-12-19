import {api} from '../../core/http';
import type {DecisionAction} from './candidateSets';

export interface ConfirmationRequest {
 operation_key:string;expected_analysis_version:number;expected_batch_revision:number;
 expected_snapshot_sha256:string;expected_decision_revision:number;action:DecisionAction;
 target_case_id:string|null;expected_target_review_revision:number|null;source_refs:string[];consent:true;
}
export interface PendingConfirmation {setId:string;candidateId:string;request:ConfirmationRequest;retry_blocked?:true}
export interface ConfirmationReceipt {
 operation_key:string;set_id:string;candidate_id:string;analysis_version:number;decision_revision:number;
 action:DecisionAction;case_id:string|null;evidence_map:{source_ref:string;evidence_id:string}[];
 review_revision:number|null;review_status:string|null;confirmed_at:string;
}
const id=(x:unknown):x is string=>typeof x==='string'&&x.trim().length>0&&x.length<=200;
const operationKey=(x:unknown):x is string=>typeof x==='string'&&x.length>=1&&x.length<=200&&!/[^A-Za-z0-9_-]/.test(x);
const integer=(x:unknown):x is number=>Number.isSafeInteger(x)&&Number(x)>=0;
const invalid=():never=>{throw Error('确认信息无法核验，请查询原请求结果')};

export function parsePending(value:any):PendingConfirmation {
 const r=value?.request;
 if(value?.retry_blocked!==undefined&&value.retry_blocked!==true)invalid();
 if(!id(value?.setId)||!id(value?.candidateId)||!r||!operationKey(r.operation_key)||
  !integer(r.expected_analysis_version)||r.expected_analysis_version<1||
  !integer(r.expected_batch_revision)||!integer(r.expected_decision_revision)||r.expected_decision_revision<1||
  typeof r.expected_snapshot_sha256!=='string'||!/^[a-f0-9]{64}$/.test(r.expected_snapshot_sha256)||
  !['create_case','link_case','ignore'].includes(r.action)||r.consent!==true||
  !Array.isArray(r.source_refs)||r.source_refs.length>20||!r.source_refs.every(id)||
  new Set(r.source_refs).size!==r.source_refs.length||
  (r.action==='ignore')!==(r.source_refs.length===0)||
  (r.action==='link_case'?(!id(r.target_case_id)||!integer(r.expected_target_review_revision)):
   (r.target_case_id!==null||r.expected_target_review_revision!==null)))invalid();
 // Explicit projection: journal contents never add fields to the wire request.
 return {setId:value.setId,candidateId:value.candidateId,...(value.retry_blocked===true?{retry_blocked:true as const}:{}),request:{operation_key:r.operation_key,
  expected_analysis_version:r.expected_analysis_version,expected_batch_revision:r.expected_batch_revision,
  expected_snapshot_sha256:r.expected_snapshot_sha256,expected_decision_revision:r.expected_decision_revision,
  action:r.action,target_case_id:r.target_case_id,expected_target_review_revision:r.expected_target_review_revision,
  source_refs:[...r.source_refs],consent:true}};
}
export function parseReceipt(value:any,pending:PendingConfirmation):ConfirmationReceipt {
 const r=pending.request;
 if(!value||value.operation_key!==r.operation_key||value.set_id!==pending.setId||
  value.candidate_id!==pending.candidateId||value.analysis_version!==r.expected_analysis_version||
  value.decision_revision!==r.expected_decision_revision||value.action!==r.action||
  (r.action==='ignore'?value.case_id!==null:!id(value.case_id))||
  (r.action==='link_case'&&value.case_id!==r.target_case_id)||!Array.isArray(value.evidence_map)||
  value.evidence_map.some((ref:any)=>!ref||!r.source_refs.includes(ref.source_ref)||!id(ref.evidence_id))||
  new Set(value.evidence_map.map((ref:any)=>ref.source_ref)).size!==value.evidence_map.length||
  (r.action==='ignore'?(value.evidence_map.length!==0||value.review_revision!==null||value.review_status!==null):
   (value.evidence_map.length!==r.source_refs.length||!integer(value.review_revision)||value.review_revision<1||value.review_status!=='needs_confirmation'))||
  typeof value.confirmed_at!=='string'||!Number.isFinite(Date.parse(value.confirmed_at)))invalid();
 return value as ConfirmationReceipt;
}
export const candidateConfirmations={
 async targetRevision(caseId:string){
  const value=await api(`/api/v1/cases/${encodeURIComponent(caseId)}/reviews`,{cache:'no-store'});
  if(value===null||(value&&value.data===null&&typeof value.request_id==='string'))return 0;
  if(!value||value.case_id!==caseId||!integer(value.revision)||value.revision<1)invalid();
  return value.revision as number;
 },
 async confirm(pending:PendingConfirmation){
  const safe=parsePending(pending);
  return parseReceipt(await api(`/api/v1/notice-candidate-sets/${encodeURIComponent(safe.setId)}/candidates/${encodeURIComponent(safe.candidateId)}/confirm`,
   {method:'POST',cache:'no-store',body:JSON.stringify(safe.request)},false),safe);
 },
 async receipt(pending:PendingConfirmation){
  const safe=parsePending(pending);
  return parseReceipt(await api(`/api/v1/notice-candidate-confirmations/${encodeURIComponent(safe.request.operation_key)}`,{cache:'no-store'}),safe);
 },
};

const prefix='campusweave:candidate-confirmation:';
export function confirmationJournal(storage:Storage){
 const key=(owner:string,batch:string)=>prefix+encodeURIComponent(owner)+':'+encodeURIComponent(batch);
 return {
  read(owner:string,batch:string){
   const raw=storage.getItem(key(owner,batch));if(!raw)return [];
   const values=JSON.parse(raw);
   if(!Array.isArray(values)||values.length>20)invalid();
   const parsed:PendingConfirmation[]=values.map(parsePending);
   if(new Set(parsed.map(p=>p.request.operation_key)).size!==parsed.length||
    new Set(parsed.map(p=>JSON.stringify([p.setId,p.candidateId]))).size!==parsed.length)invalid();
   return parsed;
  },
  write(owner:string,batch:string,values:PendingConfirmation[]){
   if(values.length>20||new Set(values.map(p=>p.request.operation_key)).size!==values.length||
    new Set(values.map(p=>JSON.stringify([p.setId,p.candidateId]))).size!==values.length)invalid();
   const name=key(owner,batch);
   if(values.length)storage.setItem(name,JSON.stringify(values.map(parsePending)));
   else storage.removeItem(name);
  },
  clearOwner(owner:string){
   const start=prefix+encodeURIComponent(owner)+':';
   for(let n=storage.length-1;n>=0;n--){const name=storage.key(n);if(name?.startsWith(start))storage.removeItem(name)}
  },
 };
}
export type ConfirmationJournal=ReturnType<typeof confirmationJournal>;
