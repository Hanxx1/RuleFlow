import {afterEach,describe,expect,it,vi} from 'vitest';
import {createSSRApp,h} from 'vue';
import {renderToString} from '@vue/server-renderer';
import {clearSession,setSession} from '../../core/http';
import {candidateSets,parseCandidateSet,CandidateResponseInvalid,type CandidateSet} from './candidateSets';
import {createCandidateReviewState} from './candidateReviewState';
import CandidateReviewPanel from './CandidateReviewPanel.vue';

function sample():CandidateSet{return {id:'set',batch_id:'batch',analysis_version:1,batch_revision:2,
 snapshot_sha256:'a'.repeat(64),created_at:'2026-12-03',persisted:true,review_required:false,review_reasons:[],
 candidates:[{id:'candidate',decision_revision:0,decision:null,confirmation:null,candidate:{
  kind:'case',title:'奖学金',summary:'准备材料',course_id:null,eligibility:'UNKNOWN',review_reasons:[],
  source_refs:['src:one'],quoted_sources:[{source_ref:'src:one',quote:'填写申请表'}],
  references:[{source_ref:'src:one',quote:'填写申请表',source_id:'source',document_id:'doc',line_id:'line'}],
 }}]}}
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(done=>resolve=done);return {promise,resolve}}
const response=(value:any,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
function fakeClient(){return {targets:vi.fn().mockResolvedValue([{id:'existing',title:'已有事项'}]),latest:vi.fn().mockResolvedValue(sample()),historical:vi.fn(),save:vi.fn().mockImplementation(async(_set,row,decision)=>({candidate_id:row.id,decision_revision:row.decision_revision+1,decision}))}}
afterEach(()=>{clearSession();vi.unstubAllGlobals()});

describe('saved candidate transport',()=>{
 it('loads real writable Case targets with an encoded search',async()=>{
  const fetch=vi.fn().mockResolvedValue(response({data:[{id:'one',title:'现有事项',status:'review'},{id:'archived',title:'旧事项',status:'archived'}]}));vi.stubGlobal('fetch',fetch);
  await expect(candidateSets.targets('奖 学金')).resolves.toEqual([{id:'one',title:'现有事项'}]);
  expect(fetch.mock.calls[0][0]).toContain('/cases?limit=100&q='+encodeURIComponent('奖 学金'));
 });
 it('uses the authenticated no-cache latest route and handles data:null',async()=>{
  setSession('access','');const fetch=vi.fn().mockResolvedValue(response({data:null,request_id:'request'}));vi.stubGlobal('fetch',fetch);
  await expect(candidateSets.latest('a/b')).resolves.toBeNull();
  expect(fetch.mock.calls[0][0]).toContain('/a%2Fb/candidate-sets/latest');
  expect(fetch.mock.calls[0][1]).toMatchObject({cache:'no-store',headers:{Authorization:'Bearer access'}});
 });
 it('saves CAS drafts once and disables automatic authentication replay',async()=>{
  const data=sample(),row=data.candidates[0],decision={action:'ignore' as const,title:'暂不办理',source_refs:[],target_case_id:null};
  setSession('access','refresh');const fetch=vi.fn().mockResolvedValue(response({detail:{code:'SESSION_EXPIRED'}},401));vi.stubGlobal('fetch',fetch);
  await expect(candidateSets.save('set',row,decision)).rejects.toMatchObject({status:401});
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({expected_decision_revision:0,decision});
 });
 it('validates history identity and rejects a mismatched batch',async()=>{
  const data=sample();vi.stubGlobal('fetch',vi.fn().mockResolvedValue(response({data})));
  await expect(candidateSets.historical('other')).rejects.toBeInstanceOf(CandidateResponseInvalid);
  expect(()=>parseCandidateSet(data,'other')).toThrow(CandidateResponseInvalid);
 });
 it.each(['eligibility','duplicate','quote','confirmation','draft'])('rejects invalid %s without repairing it',kind=>{
  const data:any=sample();
  if(kind==='eligibility')data.candidates[0].candidate.eligibility='TRUE';
  if(kind==='duplicate')data.candidates.push(data.candidates[0]);
  if(kind==='quote')data.candidates[0].candidate.references[0].source_ref='foreign';
  if(kind==='confirmation')data.candidates[0].confirmation={action:'ignore',case_id:'case'};
  if(kind==='draft')data.candidates[0].decision={action:'create_case',title:'bad',source_refs:[],target_case_id:null};
  expect(()=>parseCandidateSet(data,'batch')).toThrow(CandidateResponseInvalid);
 });
 it('accepts a real saved empty result without treating it as unsaved',()=>{
  const data=sample();data.candidates=[];expect(parseCandidateSet(data,'batch')).toBe(data);
 });
});

describe('candidate review lifecycle',()=>{
 it.each([false,true])('retains the edit baseline across a failed read (edited=%s)',async edited=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();
  if(edited)c.state.drafts.candidate.title='我的本地修改';
  client.latest.mockRejectedValueOnce(Error('offline'));await c.load();
  expect(c.state.blocked).toBe(true);await c.save('candidate');expect(client.save).not.toHaveBeenCalled();
  const newer=sample();newer.candidates[0].decision_revision=2;
  newer.candidates[0].decision={action:'ignore',title:'另一端已保存',source_refs:[],target_case_id:null};
  client.latest.mockResolvedValue(newer);await c.load();
  expect(c.state.drafts.candidate.title).toBe(edited?'我的本地修改':'另一端已保存');
  expect(c.state.notice.includes('原输入已保留')).toBe(edited);
  client.save.mockImplementationOnce(async(_set,row,decision)=>{
   expect(row.decision_revision).toBe(2);
   return {candidate_id:row.id,decision_revision:3,decision};
  });
  await c.save('candidate');
  expect(client.save.mock.calls[0][2].title).toBe(edited?'我的本地修改':'另一端已保存');
 });
 it('uses newer server drafts when the local copy was not edited',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();
  const newer=sample();newer.candidates[0].decision_revision=1;
  newer.candidates[0].decision={action:'ignore',title:'其他端已核对',source_refs:[],target_case_id:null};
  client.latest.mockResolvedValue(newer);await c.load();expect(c.state.drafts.candidate.title).toBe('其他端已核对');
  expect(c.state.drafts.candidate.action).toBe('ignore');
 });
 it('does not leave Case searching busy after rereading cancels a pending search',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();
  const pending=deferred<{id:string;title:string}[]>();client.targets.mockReturnValueOnce(pending.promise);
  const work=c.searchTargets();await c.load();pending.resolve([]);await work;
  expect(c.state.targetLoading).toBe(false);expect(c.state.targets).toHaveLength(1);
 });
 it('requires selecting a currently writable existing Case for link drafts',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();
  c.state.drafts.candidate.action='link_case';await c.save('candidate');expect(client.save).not.toHaveBeenCalled();
  c.state.drafts.candidate.target_case_id='existing';await c.save('candidate');expect(client.save).toHaveBeenCalledTimes(1);
 });
 it('keeps recovery usable if loading existing cases fails',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);client.targets.mockRejectedValue(Error('offline'));
  c.reset('owner','batch');await c.load();expect(c.state.data?.id).toBe('set');expect(c.state.targetError).toContain('列表读取失败');
  c.state.drafts.candidate.action='link_case';expect(c.canSave(c.state.data!.candidates[0])).toBe(false);
 });
 it('saves user selection and title with the current CAS revision',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();
  c.state.drafts.candidate.title='人工修改';await c.save('candidate');
  expect(client.save).toHaveBeenCalledTimes(1);expect(client.save.mock.calls[0][2].title).toBe('人工修改');
  expect(c.state.data?.candidates[0].decision_revision).toBe(1);expect(c.state.notice).toContain('尚未执行');
 });
 it('retains edits after conflict and requires rereading before another write',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();
  c.state.drafts.candidate.title='保留我';client.save.mockRejectedValue({status:409});await c.save('candidate');
  expect(c.state.drafts.candidate.title).toBe('保留我');expect(c.state.blocked).toBe(true);
  await c.save('candidate');expect(client.save).toHaveBeenCalledTimes(1);
  const latest=sample();latest.candidates[0].decision_revision=2;client.latest.mockResolvedValue(latest);await c.load();
  expect(c.state.drafts.candidate.title).toBe('保留我');expect(c.canSave(c.state.data!.candidates[0])).toBe(true);
 });
 it('treats network save failures as unverified and never automatically retries',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();
  client.save.mockRejectedValue(Error('offline'));await c.save('candidate');await c.save('candidate');
  expect(client.save).toHaveBeenCalledTimes(1);expect(c.state.error).toContain('尚未核实');
 });
 it.each(['owner','batch','session','dispose'])('discards late reads after %s change',async kind=>{
  const d=deferred<CandidateSet>(),client=fakeClient();client.latest.mockReturnValue(d.promise);
  const c=createCandidateReviewState(client);c.reset('owner','batch');const work=c.load();
  if(kind==='owner')c.reset('other','batch');if(kind==='batch')c.reset('owner','other');
  if(kind==='session')setSession('other-access','');if(kind==='dispose')c.dispose();
  d.resolve(sample());await work;expect(c.state.data).toBeNull();
 });
 it('ignores older requests in the same context',async()=>{
  const d=deferred<CandidateSet>(),client=fakeClient();client.latest.mockReturnValueOnce(d.promise);
  const c=createCandidateReviewState(client);c.reset('owner','batch');const first=c.load();await c.load();
  const old=sample();old.id='old';d.resolve(old);await first;expect(c.state.data?.id).toBe('set');
 });
 it('does not apply old-candidate edits to a newly published candidate',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();
  c.state.drafts.candidate.title='旧修改';const next=sample();next.id='set2';next.candidates[0].id='new';client.latest.mockResolvedValue(next);await c.load();
  expect(c.state.retained[0].title).toBe('旧修改');expect(c.state.drafts.new.title).toBe('奖学金');
 });
 it.each(['stale','confirmed'])('blocks editing and saving for %s candidates',async kind=>{
  const client=fakeClient(),data=sample();if(kind==='stale')data.review_required=true;
  else data.candidates[0].confirmation={action:'ignore',case_id:null};client.latest.mockResolvedValue(data);
  const c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();await c.save('candidate');
  expect(client.save).not.toHaveBeenCalled();expect(c.canSave(c.state.data!.candidates[0])).toBe(false);
 });
 it('distinguishes failed reading from no saved candidates',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');client.latest.mockRejectedValue(Error('offline'));await c.load();
  expect(c.state.error).toContain('读取失败');expect(c.state.blocked).toBe(true);
  client.latest.mockResolvedValue(null);await c.load();expect(c.state.error).toBe('');expect(c.state.data).toBeNull();
 });
 it('ignores a late save response after account change',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();
  const d=deferred<any>();client.save.mockReturnValue(d.promise);const work=c.save('candidate');c.reset('other','batch');
  d.resolve({candidate_id:'candidate',decision_revision:1,decision:null});await work;
  expect(c.state.data).toBeNull();expect(c.state.notice).toBe('');expect(c.state.drafts).toEqual({});
 });
});

describe('candidate review rendering',()=>{
 async function render(data:CandidateSet|null){const client=fakeClient();client.latest.mockResolvedValue(data);const controller=createCandidateReviewState(client);controller.reset('owner','batch');await controller.load();return renderToString(createSSRApp({render:()=>h(CandidateReviewPanel,{controller})}))}
 it('shows saved evidence and explicit draft-only behavior, escaping source HTML',async()=>{
  const data=sample();data.candidates[0].candidate.references[0].quote='<script>private</script>';
  const html=await render(data);expect(html).toContain('&lt;script&gt;');expect(html).toContain('保存核对草稿');
  expect(html).toContain('联网生成暂不开放');expect(html).toContain('行动确认后');expect(html).not.toContain('<script>private');
 });
 it('separates unsaved from saved empty states',async()=>{
  expect(await render(null)).toContain('尚未保存候选');const data=sample();data.candidates=[];
  expect(await render(data)).toContain('最新分析没有可办理候选');
 });
 it('renders terminal receipts with disabled editing',async()=>{
  const data=sample();data.candidates[0].confirmation={action:'ignore',case_id:null};
  const html=await render(data);expect(html).toContain('已正式忽略');expect(html).toContain('<fieldset disabled');
 });
});
