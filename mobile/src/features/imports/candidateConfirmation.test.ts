import {afterEach,describe,expect,it,vi} from 'vitest';
import {createSSRApp,h} from 'vue';
import {renderToString} from '@vue/server-renderer';
import {clearSession,setSession} from '../../core/http';
import {candidateConfirmations,confirmationJournal,parsePending,parseReceipt,type PendingConfirmation} from './candidateConfirmations';
import {createCandidateConfirmationState} from './candidateConfirmationState';
import {createCandidateReviewState} from './candidateReviewState';
import type {CandidateSet} from './candidateSets';
import CandidateReviewPanel from './CandidateReviewPanel.vue';

function sample():CandidateSet{return {id:'set',batch_id:'batch',analysis_version:1,batch_revision:2,
 snapshot_sha256:'a'.repeat(64),created_at:'2026-12-04',persisted:true,review_required:false,review_reasons:[],
 candidates:[{id:'candidate',decision_revision:1,confirmation:null,
 decision:{action:'create_case',title:'已核对标题',source_refs:['src:one'],target_case_id:null},
 candidate:{kind:'case',title:'奖学金',summary:'准备材料',course_id:null,eligibility:'UNKNOWN',review_reasons:[],
 source_refs:['src:one'],quoted_sources:[],references:[{source_ref:'src:one',quote:'填写申请表',source_id:'source',document_id:'doc',line_id:'line'}]}}]}}
function memory():Storage{
 const data=new Map<string,string>();return {get length(){return data.size},getItem:k=>data.get(k)??null,
  setItem:(k,v)=>{data.set(k,v)},removeItem:k=>{data.delete(k)},key:n=>[...data.keys()][n]??null,clear:()=>data.clear()};
}
function pending():PendingConfirmation{return {setId:'set',candidateId:'candidate',request:{operation_key:'original-key',
 expected_analysis_version:1,expected_batch_revision:2,expected_snapshot_sha256:'a'.repeat(64),
 expected_decision_revision:1,action:'create_case',target_case_id:null,expected_target_review_revision:null,
 source_refs:['src:one'],consent:true}}}
function receipt(p=pending()){return {operation_key:p.request.operation_key,set_id:p.setId,candidate_id:p.candidateId,
 analysis_version:p.request.expected_analysis_version,decision_revision:p.request.expected_decision_revision,
 action:p.request.action,case_id:p.request.action==='ignore'?null:p.request.target_case_id||'case',
 evidence_map:p.request.source_refs.map(source_ref=>({source_ref,evidence_id:'block:one'})),
 review_revision:p.request.action==='ignore'?null:1,review_status:p.request.action==='ignore'?null:'needs_confirmation',confirmed_at:'2026-12-04T08:00:00Z'}}
const response=(value:any,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(done=>resolve=done);return {promise,resolve}}
async function fixture(storage=memory()){
 const drafts={latest:vi.fn().mockImplementation(async()=>sample()),targets:vi.fn().mockResolvedValue([{id:'existing',title:'已有事项'}]),historical:vi.fn(),save:vi.fn()};
 const review=createCandidateReviewState(drafts);review.reset('owner','batch');await review.load();
 const client={targetRevision:vi.fn().mockResolvedValue(3),confirm:vi.fn().mockImplementation(async(p)=>receipt(p)),receipt:vi.fn().mockImplementation(async(p)=>receipt(p))};
 const journal=confirmationJournal(storage),key=vi.fn().mockReturnValue('original-key');
 const c=createCandidateConfirmationState(review,client,journal,key);c.reset('owner','batch');
 c.state.consent.candidate=true;
 return {c,review,client,journal,storage,key,drafts};
}
afterEach(()=>{clearSession();vi.unstubAllGlobals()});

describe('confirmation transport and journal',()=>{
 it('sends a single authenticated POST without automatic auth replay',async()=>{
  setSession('access','refresh');const fetch=vi.fn().mockResolvedValue(response({detail:{code:'SESSION_EXPIRED'}},401));vi.stubGlobal('fetch',fetch);
  await expect(candidateConfirmations.confirm(pending())).rejects.toMatchObject({status:401});
  expect(fetch).toHaveBeenCalledTimes(1);expect(fetch.mock.calls[0][1]).toMatchObject({method:'POST',cache:'no-store',headers:{Authorization:'Bearer access'}});
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual(pending().request);
 });
 it('checks receipt identity for both POST and GET and encodes keys',async()=>{
  const p=pending();p.request.operation_key='key/one';
  const fetch=vi.fn().mockResolvedValue(response({data:receipt(p)}));vi.stubGlobal('fetch',fetch);
  await expect(candidateConfirmations.receipt(p)).resolves.toMatchObject({operation_key:'key/one'});
  expect(fetch.mock.calls[0][0]).toContain('key%2Fone');
  fetch.mockResolvedValue(response({data:{...receipt(p),candidate_id:'other'}}));
  await expect(candidateConfirmations.confirm(p)).rejects.toThrow('无法核验');
 });
 it.each(['case_id','evidence','revision','action','timestamp'])('rejects invalid receipt %s',kind=>{
  const value:any=receipt();if(kind==='case_id')value.case_id=null;if(kind==='evidence')value.evidence_map=[];
  if(kind==='revision')value.decision_revision++;if(kind==='action')value.action='ignore';if(kind==='timestamp')value.confirmed_at='bad';
  expect(()=>parseReceipt(value,pending())).toThrow();
 });
 it('reads the current target Review revision and handles an explicit missing Review',async()=>{
  const fetch=vi.fn().mockResolvedValue(response({data:{case_id:'existing',revision:4}}));vi.stubGlobal('fetch',fetch);
  await expect(candidateConfirmations.targetRevision('existing')).resolves.toBe(4);
  fetch.mockResolvedValue(response({data:null,request_id:'request'}));await expect(candidateConfirmations.targetRevision('existing')).resolves.toBe(0);
  fetch.mockResolvedValue(response({data:{case_id:'other',revision:4}}));await expect(candidateConfirmations.targetRevision('existing')).rejects.toThrow();
 });
 it('projects journal fields, isolates owners and batches, and clears only the old owner',()=>{
  const storage=memory(),j=confirmationJournal(storage),p:any=pending();p.request.private_text='do not retain';
  j.write('owner','batch',[p]);j.write('other','batch',[pending()]);j.write('owner','second',[pending()]);storage.setItem('unrelated','keep');
  expect(storage.getItem(storage.key(0)!)).not.toContain('do not retain');
  expect(j.read('owner','batch')).toEqual([pending()]);expect(j.read('owner','unknown')).toEqual([]);
  j.clearOwner('owner');expect(j.read('owner','batch')).toEqual([]);expect(j.read('other','batch')).toHaveLength(1);expect(storage.getItem('unrelated')).toBe('keep');
 });
 it('rejects tampered requests without converting them to executable requests',()=>{
  expect(()=>parsePending({...pending(),request:{...pending().request,consent:false}})).toThrow();
  expect(()=>parsePending({...pending(),request:{...pending().request,action:'link_case'}})).toThrow();
  expect(()=>parsePending({...pending(),request:{...pending().request,source_refs:['src:one','src:one']}})).toThrow();
 });
});

describe('confirmation lifecycle',()=>{
 it('requires a saved unchanged decision and explicit consent',async()=>{
  const {c,review,client}=await fixture();const row=review.state.data!.candidates[0];
  c.state.consent.candidate=false;await c.confirm('candidate');expect(client.confirm).not.toHaveBeenCalled();
  c.state.consent.candidate=true;review.state.drafts.candidate.title='未保存';expect(c.canConfirm(row)).toBe(false);
  review.discard('candidate');row.decision_revision=0;await c.confirm('candidate');expect(client.confirm).not.toHaveBeenCalled();
 });
 it('clears consent when the draft or saved decision revision changes',async()=>{
  const {c,review}=await fixture();review.state.drafts.candidate.title='变更标题';
  expect(c.state.consent.candidate).not.toBe(true);c.state.consent.candidate=true;
  review.state.data!.candidates[0].decision_revision++;expect(c.state.consent.candidate).not.toBe(true);
 });
 it('leaves other candidates usable after an unknown result without resending the first',async()=>{
  const {c,review,client,key}=await fixture();key.mockReturnValueOnce('original-key').mockReturnValueOnce('second-key');const second=JSON.parse(JSON.stringify(review.state.data!.candidates[0]));second.id='second';
  review.state.data!.candidates.push(second);review.state.drafts.second={...second.decision};
  c.state.consent.candidate=true;client.confirm.mockRejectedValueOnce(Error('offline'));await c.confirm('candidate');
  expect(review.canSave(second)).toBe(true);c.state.consent.second=true;await c.confirm('second');
  expect(client.confirm.mock.calls.map(call=>call[0].candidateId)).toEqual(['candidate','second']);
  expect(c.state.pending.map(p=>p.candidateId)).toEqual(['candidate']);expect(second.confirmation).toEqual({action:'create_case',case_id:'case'});
 });
 it('does not POST after a session changes while preparing the target revision',async()=>{
  setSession('first','');const {c,review,client}=await fixture(),d=deferred<number>();
  const row=review.state.data!.candidates[0];row.decision!.action='link_case';row.decision!.target_case_id='existing';
  review.state.drafts.candidate={...row.decision!,source_refs:['src:one']};c.state.consent.candidate=true;
  client.targetRevision.mockReturnValue(d.promise);const work=c.confirm('candidate');setSession('second','');d.resolve(3);await work;
  expect(client.confirm).not.toHaveBeenCalled();expect(c.state.pending).toEqual([]);expect(c.state.busy).toBe('');expect(review.state.confirming).toBe('');
 });
 it('persists the exact request before sending and applies only a successful receipt',async()=>{
  const {c,review,client,journal}=await fixture();client.confirm.mockImplementation(async p=>{
   expect(journal.read('owner','batch')).toEqual([p]);expect(review.canSave(review.state.data!.candidates[0])).toBe(false);return receipt(p);
  });
  await c.confirm('candidate');expect(client.confirm).toHaveBeenCalledTimes(1);
  expect(review.state.data!.candidates[0].confirmation).toEqual({action:'create_case',case_id:'case'});
  expect(journal.read('owner','batch')).toEqual([]);expect(c.state.notice).toContain('随后才会生成任务');
 });
 it('blocks duplicate clicks, saves and rereads during a pending POST',async()=>{
  const {c,review,client,drafts}=await fixture(),d=deferred<any>();client.confirm.mockReturnValue(d.promise);
  const work=c.confirm('candidate');await c.confirm('candidate');await review.save('candidate');await review.load();
  expect(client.confirm).toHaveBeenCalledTimes(1);expect(drafts.save).not.toHaveBeenCalled();expect(drafts.latest).toHaveBeenCalledTimes(1);
  d.resolve(receipt());await work;
 });
 it('keeps a failed POST unknown across remount and retries exactly the same request',async()=>{
  const storage=memory(),first=await fixture(storage);first.client.confirm.mockRejectedValue(Error('offline'));
  await first.c.confirm('candidate');const sent=first.client.confirm.mock.calls[0][0];first.c.dispose();first.review.dispose();
  const next=await fixture(storage);expect(next.c.state.pending).toEqual([sent]);
  await next.c.confirm('candidate');expect(next.client.confirm).not.toHaveBeenCalled();
  next.client.receipt.mockRejectedValue({status:404,code:'CONFIRMATION_NOT_FOUND'});
  await next.c.recover(sent.request.operation_key);expect(next.c.state.error).toContain('仍可能在处理中');
  expect(next.c.state.pending).toHaveLength(1);expect(next.key).not.toHaveBeenCalled();
  await next.c.recover(sent.request.operation_key,true);expect(next.client.confirm.mock.calls[0][0]).toEqual(sent);expect(next.key).not.toHaveBeenCalled();
 });
 it('recovers a success after the current analysis has changed without resending',async()=>{
  const {c,review,client,journal}=await fixture();client.confirm.mockRejectedValue(Error('offline'));await c.confirm('candidate');
  const newer=sample();newer.id='new-set';newer.candidates[0].id='new-candidate';review.state.data=newer;
  await c.recover('original-key');expect(client.confirm).toHaveBeenCalledTimes(1);
  expect(newer.candidates[0].confirmation).toBeNull();expect(journal.read('owner','batch')).toEqual([]);
 });
 it('retains an operation-key conflict, but unlocks only explicit zero-write stale failures',async()=>{
  const {c,review,client}=await fixture();client.confirm.mockRejectedValue({status:409,code:'OPERATION_KEY_CONFLICT'});
  await c.confirm('candidate');expect(c.state.pending).toHaveLength(1);
  client.confirm.mockRejectedValue({status:409,code:'SOURCE_STALE'});await c.recover('original-key',true);
  expect(c.state.pending).toHaveLength(0);expect(review.state.blocked).toBe(true);expect(c.state.consent.candidate).toBe(false);
 });
 it('uses the latest target revision for a saved link and never silently refreshes it on retry',async()=>{
  const {c,review,client}=await fixture();const row=review.state.data!.candidates[0];
  row.decision!.action='link_case';row.decision!.target_case_id='existing';review.state.drafts.candidate={...row.decision!,source_refs:['src:one']};
  c.state.consent.candidate=true;client.confirm.mockRejectedValue(Error('offline'));await c.confirm('candidate');
  expect(client.targetRevision).toHaveBeenCalledWith('existing');expect(c.state.pending[0].request.expected_target_review_revision).toBe(3);
  await c.recover('original-key',true);expect(client.targetRevision).toHaveBeenCalledTimes(1);
 });
 it('finalizes ignore with empty sources and no Case',async()=>{
  const {c,review,client}=await fixture(),row=review.state.data!.candidates[0];
  row.decision={action:'ignore',title:'不办理',source_refs:[],target_case_id:null};review.state.drafts.candidate={...row.decision};
  c.state.consent.candidate=true;await c.confirm('candidate');expect(client.confirm.mock.calls[0][0].request.source_refs).toEqual([]);
  expect(row.confirmation).toEqual({action:'ignore',case_id:null});expect(c.state.notice).toContain('正式忽略');
 });
 it('does not send when journal write fails',async()=>{
  const {c,client,storage}=await fixture();vi.spyOn(storage,'setItem').mockImplementation(()=>{throw Error('quota')});
  await c.confirm('candidate');expect(client.confirm).not.toHaveBeenCalled();expect(c.state.error).toContain('未发送');
 });
 it('fails closed on corrupt stored state',async()=>{
  const storage=memory(),j=confirmationJournal(storage);j.write('owner','batch',[pending()]);storage.setItem(storage.key(0)!,'bad json');
  const {c,client}=await fixture(storage);await c.confirm('candidate');expect(c.state.storageError).toBe(true);expect(client.confirm).not.toHaveBeenCalled();
 });
 it('clears old owner recovery state and discards late POST results on account switch',async()=>{
  const {c,review,client,journal}=await fixture(),d=deferred<any>();client.confirm.mockReturnValue(d.promise);
  const work=c.confirm('candidate');review.reset('other','batch');c.reset('other','batch');d.resolve(receipt());await work;
  expect(journal.read('owner','batch')).toEqual([]);expect(c.state.pending).toEqual([]);expect(c.state.notice).toBe('');expect(review.state.data).toBeNull();
 });
 it('ignores a late response after a session generation change',async()=>{
  setSession('first','');const {c,review,client}=await fixture(),d=deferred<any>();client.confirm.mockReturnValue(d.promise);
  const work=c.confirm('candidate');setSession('second','');d.resolve(receipt());await work;
  expect(review.state.data!.candidates[0].confirmation).toBeNull();expect(c.state.pending).toHaveLength(1);
  expect(c.state.busy).toBe('');expect(review.state.confirming).toBe('');
 });
 it('renders consent, explicit confirmation and unknown-result recovery controls',async()=>{
  const {c,review,client}=await fixture();client.confirm.mockRejectedValue(Error('offline'));await c.confirm('candidate');
  const html=await renderToString(createSSRApp({render:()=>h(CandidateReviewPanel,{controller:review,confirmation:c})}));
  expect(html).toContain('查询原回执');expect(html).toContain('按原键重试确认');expect(html).toContain('同意正式执行此项');expect(html).not.toContain('正式事项确认入口尚未接通');
 });
});
