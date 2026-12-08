import {api} from '../../core/http';

export type DecisionAction='create_case'|'link_case'|'ignore';
export interface CandidateDecision {action:DecisionAction;title:string;source_refs:string[];target_case_id:string|null}
export type CandidateDraft=Omit<CandidateDecision,'action'>&{action:DecisionAction|''};
export function sameCandidateDecision(a:CandidateDraft|undefined,b:CandidateDraft|null|undefined){
 return !!a&&!!b&&a.action===b.action&&a.title===b.title&&a.target_case_id===b.target_case_id&&
  a.source_refs.length===b.source_refs.length&&a.source_refs.every(ref=>b.source_refs.includes(ref));
}
export interface SavedCandidate {
 id:string;decision_revision:number;decision:CandidateDecision|null;
 confirmation:{action:DecisionAction;case_id:string|null}|null;
 candidate:{kind:string;title:string;summary:string;course_id:string|null;eligibility:'UNKNOWN';
  source_refs:string[];quoted_sources:{source_ref:string;quote:string}[];review_reasons:string[];
  references:{source_ref:string;quote:string;source_id:string;document_id:string|null;line_id:string|null}[]};
}
export interface CandidateSet {
 id:string;batch_id:string;analysis_version:number;batch_revision:number;snapshot_sha256:string;
 created_at:string;persisted:true;review_required:boolean;review_reasons:string[];candidates:SavedCandidate[];
}
export class CandidateResponseInvalid extends Error {constructor(){super('候选响应无效，请重新读取');this.name='CandidateResponseInvalid'}}
const invalid=():never=>{throw new CandidateResponseInvalid()};
const obj=(x:any)=>x&&typeof x==='object'&&!Array.isArray(x)?x:invalid();
const str=(x:any)=>typeof x==='string';
const id=(x:any)=>str(x)&&x.length>0;
const integer=(x:any)=>Number.isSafeInteger(x)&&x>=0;
const strings=(x:any)=>Array.isArray(x)&&x.every(str);
const action=(x:any):x is DecisionAction=>['create_case','link_case','ignore'].includes(x);
function validDecision(x:any,refs:string[]){
 return x&&action(x.action)&&id(x.title)&&strings(x.source_refs)&&new Set(x.source_refs).size===x.source_refs.length&&
  x.source_refs.every((ref:string)=>refs.includes(ref))&&
  (x.action==='ignore'?x.source_refs.length===0:x.source_refs.length>0)&&
  (x.action==='link_case'?id(x.target_case_id):x.target_case_id===null);
}
export function parseCandidateSet(value:unknown,batchId?:string,setId?:string):CandidateSet|null {
 // The shared transport retains the envelope for data:null. Handle that
 // explicitly here without changing the public HTTP session implementation.
 if(value===null||(value&&typeof value==='object'&&'data' in value&&value.data===null&&'request_id' in value))return null;
 const set=obj(value);
 if(!id(set.id)||!id(set.batch_id)||(batchId!==undefined&&set.batch_id!==batchId)||
  (setId!==undefined&&set.id!==setId)||!integer(set.analysis_version)||set.analysis_version<1||
  !integer(set.batch_revision)||!str(set.snapshot_sha256)||!/^[a-f0-9]{64}$/.test(set.snapshot_sha256)||
  !str(set.created_at)||set.persisted!==true||typeof set.review_required!=='boolean'||
  !strings(set.review_reasons)||!Array.isArray(set.candidates)||set.candidates.length>20)invalid();
 const ids=new Set<string>();
 for(const raw of set.candidates){
  const row=obj(raw),c=obj(row.candidate);
  if(!id(row.id)||ids.has(row.id)||!integer(row.decision_revision)||!str(c.kind)||!id(c.title)||!str(c.summary)||
   !(c.course_id===null||id(c.course_id))||c.eligibility!=='UNKNOWN'||!strings(c.source_refs)||
   new Set(c.source_refs).size!==c.source_refs.length||!strings(c.review_reasons)||
   !Array.isArray(c.quoted_sources)||!Array.isArray(c.references))invalid();
  ids.add(row.id);
  for(const quote of c.quoted_sources){if(!quote||!c.source_refs.includes(quote.source_ref)||!id(quote.quote))invalid()}
  for(const ref of c.references){if(!ref||!c.source_refs.includes(ref.source_ref)||!id(ref.source_id)||!id(ref.quote)||
   !(ref.document_id===null||id(ref.document_id))||!(ref.line_id===null||id(ref.line_id)))invalid()}
  if(c.source_refs.some((ref:string)=>!c.references.some((q:any)=>q.source_ref===ref)))invalid();
  if(row.decision!==null&&!validDecision(row.decision,c.source_refs))invalid();
  if(row.confirmation!==null&&(!row.confirmation||!action(row.confirmation.action)||
   (row.confirmation.action==='ignore'?row.confirmation.case_id!==null:!id(row.confirmation.case_id))))invalid();
 }
 return set as CandidateSet;
}
export const candidateSets={
 async targets(query=''):Promise<{id:string;title:string}[]>{
  const rows=await api('/api/v1/cases?limit=100&q='+encodeURIComponent(query),{cache:'no-store'});
  if(!Array.isArray(rows)||rows.some(row=>!row||!id(row.id)||!str(row.title)||!str(row.status)))invalid();
  const cases=rows as {id:string;title:string;status:string}[];
  return cases.filter(row=>['draft','review','in_progress'].includes(row.status)).map(row=>({id:row.id,title:row.title}));
 },
 async latest(batchId:string){return parseCandidateSet(await api(`/api/v1/import-batches/${encodeURIComponent(batchId)}/candidate-sets/latest`,{cache:'no-store'}),batchId)},
 async historical(setId:string){const value=parseCandidateSet(await api(`/api/v1/notice-candidate-sets/${encodeURIComponent(setId)}`,{cache:'no-store'}),undefined,setId);return value||invalid()},
 async save(setId:string,row:SavedCandidate,decision:CandidateDecision){
  if(!validDecision(decision,row.candidate.source_refs)||row.confirmation)throw new CandidateResponseInvalid();
  const value=await api(`/api/v1/notice-candidate-sets/${encodeURIComponent(setId)}/candidates/${encodeURIComponent(row.id)}/decision`,
   {method:'PUT',cache:'no-store',body:JSON.stringify({expected_decision_revision:row.decision_revision,decision})},false);
  if(!value||value.candidate_id!==row.id||value.decision_revision!==row.decision_revision+1||
   !validDecision(value.decision,row.candidate.source_refs))invalid();
  return value as {candidate_id:string;decision_revision:number;decision:CandidateDecision};
 },
};
