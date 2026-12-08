import {afterEach,describe,expect,it,vi} from 'vitest';
import {createSSRApp,h} from 'vue';
import {renderToString} from '@vue/server-renderer';
import {createRouter,createMemoryHistory} from 'vue-router';
async function renderPanel(props:any){const router=createRouter({history:createMemoryHistory(),routes:[{path:'/:pathMatch(.*)*',component:{render:()=>null}}]});await router.push('/imports/batch/review');await router.isReady();return renderToString(createSSRApp({render:()=>h(CandidateReviewPanel,props)}).use(router))}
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
  if(edited){c.state.drafts.candidate.title='我的本地修改';c.state.drafts.candidate.action='create_case'}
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
  c.state.drafts.candidate.action='create_case';c.state.drafts.candidate.title='人工修改';await c.save('candidate');
  expect(client.save).toHaveBeenCalledTimes(1);expect(client.save.mock.calls[0][2].title).toBe('人工修改');
  expect(c.state.data?.candidates[0].decision_revision).toBe(1);expect(c.state.notice).toContain('尚未执行');
 });
 it('retains edits after conflict and requires rereading before another write',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();
  c.state.drafts.candidate.action='create_case';c.state.drafts.candidate.title='保留我';client.save.mockRejectedValue({status:409});await c.save('candidate');
  expect(c.state.drafts.candidate.title).toBe('保留我');expect(c.state.blocked).toBe(true);
  await c.save('candidate');expect(client.save).toHaveBeenCalledTimes(1);
  const latest=sample();latest.candidates[0].decision_revision=2;client.latest.mockResolvedValue(latest);await c.load();
  expect(c.state.drafts.candidate.title).toBe('保留我');expect(c.canSave(c.state.data!.candidates[0])).toBe(true);
 });
 it('treats network save failures as unverified and never automatically retries',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();
  c.state.drafts.candidate.action='create_case';client.save.mockRejectedValue(Error('offline'));await c.save('candidate');await c.save('candidate');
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
  c.state.drafts.candidate.action='create_case';const d=deferred<any>();client.save.mockReturnValue(d.promise);const work=c.save('candidate');c.reset('other','batch');
  d.resolve({candidate_id:'candidate',decision_revision:1,decision:null});await work;
  expect(c.state.data).toBeNull();expect(c.state.notice).toBe('');expect(c.state.drafts).toEqual({});
 });
});

describe('candidate review rendering',()=>{
 async function render(data:CandidateSet|null){const client=fakeClient();client.latest.mockResolvedValue(data);const controller=createCandidateReviewState(client);controller.reset('owner','batch');await controller.load();return renderPanel({controller})}
 it('shows saved evidence and explicit draft-only behavior, escaping source HTML',async()=>{
  const data=sample();data.candidates[0].candidate.references[0].quote='<script>private</script>';
  const html=await render(data);expect(html).toContain('&lt;script&gt;');expect(html).toContain('保存核对草稿');
  expect(html).toContain('aria-expanded="false"');expect(html).toContain('display:none');expect(html).toContain('不会创建事项或任务');expect(html).not.toContain('<script>private');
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

// Synthetic fixtures only: these tests do not create production candidates.
describe('C03 frozen interaction requirements',()=>{
 it('starts with no action, rejects saving before selection and tracks unsaved changes',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();
  expect(c.state.drafts.candidate.action).toBe('');expect(c.hasUnsavedChanges()).toBe(false);
  await c.save('candidate');expect(client.save).not.toHaveBeenCalled();
  c.state.drafts.candidate.action='create_case';expect(c.hasUnsavedChanges()).toBe(true);
  await c.save('candidate');expect(c.hasUnsavedChanges()).toBe(false);
  c.state.drafts.candidate.title='local';c.discard('candidate');expect(c.hasUnsavedChanges()).toBe(false);
 });
 it('verifies unknown writes by rereading the same set and recognizes committed drafts',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();
  c.state.drafts.candidate.action='create_case';client.save.mockRejectedValue(Error('lost response'));await c.save('candidate');
  const committed=sample();committed.candidates[0].decision_revision=1;committed.candidates[0].decision=JSON.parse(JSON.stringify(c.state.drafts.candidate));
  client.historical.mockResolvedValue(committed);await c.reloadCurrent();
  expect(client.historical).toHaveBeenCalledWith('set');expect(c.hasUnsavedChanges()).toBe(false);expect(c.state.blocked).toBe(false);
  expect(client.save).toHaveBeenCalledTimes(1);
 });
 it('does not carry decisions between versions even when candidate ids happen to match',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();
  c.state.drafts.candidate.title='old local edit';const next=sample();next.id='next';next.analysis_version=2;client.latest.mockResolvedValue(next);await c.load();
  expect(c.state.drafts.candidate.title).toBe('奖学金');expect(c.state.retained[0].title).toBe('old local edit');
  expect(c.state.knownSets).toEqual([{id:'set',version:1},{id:'next',version:2}]);
  const old=sample();old.review_required=true;old.review_reasons=['CANDIDATE_SET_SUPERSEDED'];client.historical.mockResolvedValue(old);await c.load('set');
  expect(c.canSave(c.state.data!.candidates[0])).toBe(false);
 });
 it('keeps current data and local edits after failed history or mismatched batch reads',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();c.state.drafts.candidate.title='keep';
  client.historical.mockRejectedValueOnce(Error('offline'));await c.reloadCurrent();expect(c.state.data?.id).toBe('set');expect(c.state.drafts.candidate.title).toBe('keep');
  const foreign=sample();foreign.batch_id='foreign';client.historical.mockResolvedValue(foreign);await c.load('other');expect(c.state.data?.batch_id).toBe('batch');expect(c.state.blocked).toBe(true);
 });
 it('prevents duplicate saves and retains newer editing until it has been saved',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();c.state.drafts.candidate.action='create_case';
  const pending=deferred<any>();client.save.mockReturnValue(pending.promise);const work=c.save('candidate');await c.save('candidate');
  const decision=JSON.parse(JSON.stringify(c.state.drafts.candidate));c.state.drafts.candidate.title='newer';pending.resolve({candidate_id:'candidate',decision_revision:1,decision});await work;
  expect(client.save).toHaveBeenCalledTimes(1);expect(c.hasUnsavedChanges()).toBe(true);expect(c.state.drafts.candidate.title).toBe('newer');
 });
});

describe('C03 evidence and list rendering with synthetic fixtures',()=>{
 it('preserves candidate order, derives counts, and groups only actual source ids',async()=>{
  const data=sample(),second=JSON.parse(JSON.stringify(data.candidates[0]));second.id='second';second.candidate.title='第二候选';second.confirmation={action:'ignore',case_id:null};data.candidates.push(second);
  data.candidates[0].candidate.references.push({source_ref:'src:two',quote:'独立第二来源原句',source_id:'source-two',document_id:null,line_id:null});
  const client=fakeClient();client.latest.mockResolvedValue(data);const controller=createCandidateReviewState(client);controller.reset('owner','batch');await controller.load();
  const html=await renderPanel({controller});expect(html.indexOf('奖学金')).toBeLessThan(html.indexOf('第二候选'));expect(html).toContain('2 项候选 · 待核对 1 · 已保存 0 · 已确认 1');
  expect(html).toContain('来源标识：source-two');expect(html).toContain('独立第二来源原句');expect(html).toContain('当前接口未提供原文件可读取状态');
 });
 it('shows missing evidence instead of claiming association',async()=>{
  const data=sample();data.candidates[0].candidate.source_refs=[];data.candidates[0].candidate.references=[];data.candidates[0].candidate.quoted_sources=[];
  const client=fakeClient();client.latest.mockResolvedValue(data);const controller=createCandidateReviewState(client);controller.reset('owner','batch');await controller.load();
  const html=await renderPanel({controller});expect(html).toContain('缺少可核对的原文引用');expect(html).not.toContain('已关联');expect(controller.canSave(controller.state.data!.candidates[0])).toBe(false);
 });
});

describe('F01 remote finalization with local edits (synthetic fixtures)',()=>{
 it.each(['create_case','link_case','ignore'] as const)('preserves local edits separately after remote %s and keeps leave protection',async action=>{
  const initial=sample();initial.candidates[0].decision_revision=1;
  initial.candidates[0].decision={action:'create_case',title:'服务端已保存标题',source_refs:['src:one'],target_case_id:null};
  const terminal=JSON.parse(JSON.stringify(initial)) as CandidateSet;
  terminal.candidates[0].decision={action,title:'服务端已保存标题',source_refs:action==='ignore'?[]:['src:one'],target_case_id:action==='link_case'?'existing':null};
  terminal.candidates[0].confirmation={action,case_id:action==='ignore'?null:'existing'};
  const client=fakeClient();client.latest.mockResolvedValue(initial);client.historical.mockResolvedValue(terminal);
  const c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();
  c.state.drafts.candidate={action:'link_case',title:'未保存的本地标题',source_refs:['src:one'],target_case_id:'local-target'};
  expect(c.hasUnsavedChanges()).toBe(true);await c.reloadCurrent();
  expect(c.state.drafts.candidate).toEqual(terminal.candidates[0].decision);
  expect(c.state.retained).toHaveLength(1);
  expect(c.state.retained[0]).toMatchObject({title:'未保存的本地标题',action:'link_case',target_case_id:'local-target',source_refs:['src:one'],set_id:'set',candidate_id:'candidate',analysis_version:1,reason:'remote_confirmation'});
  expect(c.hasUnsavedChanges()).toBe(true);expect(c.canSave(c.state.data!.candidates[0])).toBe(false);
  const html=await renderPanel({controller:c});
  expect(html).toMatch(/<h2[^>]*>服务端已保存标题<\/h2>/);
  expect(html).not.toMatch(/<h2[^>]*>未保存的本地标题<\/h2>/);
  expect(html).toContain('未保存的本地标题');expect(html).toContain('local-target');
  await c.reloadCurrent();expect(c.state.retained).toHaveLength(1);expect(c.hasUnsavedChanges()).toBe(true);
  c.discardRetained(0);expect(c.hasUnsavedChanges()).toBe(false);
 });
 it('does not retain an edit already present in the final server decision',async()=>{
  const initial=sample();const client=fakeClient();client.latest.mockResolvedValue(initial);
  const c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();c.state.drafts.candidate.action='create_case';c.state.drafts.candidate.title='两端相同标题';
  const terminal=sample();terminal.candidates[0].decision_revision=1;terminal.candidates[0].decision={action:'create_case',title:'两端相同标题',source_refs:['src:one'],target_case_id:null};terminal.candidates[0].confirmation={action:'create_case',case_id:'actual'};
  client.historical.mockResolvedValue(terminal);await c.reloadCurrent();expect(c.state.retained).toEqual([]);expect(c.hasUnsavedChanges()).toBe(false);
 });
 it('keeps retained inputs isolated when the account changes',async()=>{
  const client=fakeClient(),c=createCandidateReviewState(client);c.reset('owner','batch');await c.load();c.state.drafts.candidate.title='旧账户输入';
  const terminal=sample();terminal.candidates[0].confirmation={action:'ignore',case_id:null};client.historical.mockResolvedValue(terminal);await c.reloadCurrent();
  expect(c.state.retained).toHaveLength(1);c.reset('other','batch');expect(c.state.retained).toEqual([]);expect(c.hasUnsavedChanges()).toBe(false);
 });
});
