import {createApp,createSSRApp,effectScope,h,nextTick,ssrContextKey} from 'vue';
import {renderToString} from '@vue/server-renderer';
import {createPinia} from 'pinia';
import {createMemoryHistory,createRouter} from 'vue-router';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {ApiError,api} from '../../core/http';
import {useAccountStore} from '../../stores/account';
import {requirePrivacyReview} from '../../services/privacyGuard';
import Library from '../../views/KnowledgeLibraryView.vue';
import Evidence from '../../views/KnowledgeEvidenceView.vue';
import Source from './KnowledgeSource.vue';

vi.mock('../../core/http',async original=>({...await original<any>(),api:vi.fn()}));
vi.mock('../../services/privacyGuard',()=>({requirePrivacyReview:vi.fn(async()=>({unchecked_sources:[]}))}));
const scopes:ReturnType<typeof effectScope>[]=[];
afterEach(()=>{scopes.splice(0).forEach(s=>s.stop());vi.clearAllMocks()});
const chunk={id:'chunk',title:'合成细则',quote:'专业排名前20%。',publisher:'用户导入',match_type:'local_tfidf_bigram',match_score:0.91832,confidence:0.99,reference:{document_id:'doc',locator:'片段 1'}};
const saved={id:'block:linked',text:chunk.quote,source_name:chunk.title,locator:'用户确认关联知识条款'};
function deferred(){let resolve!:(value:any)=>void;let reject!:(value:any)=>void;const promise=new Promise<any>((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}
function defaults(){vi.mocked(api).mockImplementation(async path=>path.endsWith('/knowledge-evidence')?{status:'available',items:[chunk]}:path.endsWith('/resources')?{rules:[],evidence:[]}:path==='/api/v1/knowledge/documents'?[]:{id:'case',title:'合成事项'})}
async function open(component:any,signedIn=true){
  defaults();const app=createApp({}),pinia=createPinia(),router=createRouter({history:createMemoryHistory(),routes:[{path:'/:pathMatch(.*)*',component:{render:()=>null}}]});app.use(pinia).use(router);app.provide(ssrContextKey,{});await router.push('/cases/case/knowledge');const account=useAccountStore(pinia);if(signedIn)account.user={id:'a',email:'a@example.invalid'};const scope=effectScope();scopes.push(scope);const page=app.runWithContext(()=>scope.run(()=>component.setup({}, {expose:()=>{}})));await nextTick();await nextTick();return {page,account,router};
}
function writes(){return vi.mocked(api).mock.calls.filter(([,init])=>['POST','DELETE'].includes(init?.method||''))}
function fill(page:any){page.title.value='合成资料';page.text.value='合成正文';page.consent.value=true}

describe('C05 library operations',()=>{
  it('does not request private data for guests',async()=>{await open(Library,false);expect(api).not.toHaveBeenCalled()});
  it('cancels deletion without sending a write',async()=>{const {page}=await open(Library);page.askDelete({id:'index'});page.closeDelete();expect(page.deleteTarget.value).toBeNull();expect(writes()).toHaveLength(0)});
  it('deletes the index and refreshes the actual list',async()=>{const {page}=await open(Library);page.askDelete({id:'index'});await page.remove();expect(api).toHaveBeenCalledWith('/api/v1/knowledge/documents/index',expect.objectContaining({method:'DELETE'}));expect(page.message.value).toContain('原始资料');expect(page.deleteTarget.value).toBeNull()});
  it('keeps a failed deletion available for recovery',async()=>{const {page}=await open(Library);page.askDelete({id:'index'});vi.mocked(api).mockRejectedValueOnce(new ApiError('禁止',undefined,403));await page.remove();expect(page.deleteTarget.value.id).toBe('index');expect(page.deleteError.value).toContain('无权');expect(page.deleteUnknown.value).toBe(false)});
  it('blocks repeat deletion on a lost response and resolves only through list readback',async()=>{const {page}=await open(Library);page.askDelete({id:'index'});vi.mocked(api).mockRejectedValueOnce(Error('connection lost'));await page.remove();await page.remove();expect(writes()).toHaveLength(1);await page.reconcileDelete();expect(page.deleteTarget.value).toBeNull();expect(page.deleteUnknown.value).toBe(false)});
  it('does not submit without privacy consent',async()=>{const {page}=await open(Library);fill(page);page.consent.value=false;await page.save();expect(writes()).toHaveLength(0)});
  it('submits real text and uses the returned indexed state',async()=>{const {page}=await open(Library);fill(page);vi.mocked(api).mockResolvedValueOnce({status:'indexed',id:'k'}).mockResolvedValueOnce([]);await page.save();expect(JSON.parse(writes()[0][1]!.body as string)).toMatchObject({title:'合成资料',text:'合成正文',consent:true});expect(page.importResult.value.status).toBe('indexed');expect(page.text.value).toBe('')});
  it('keeps content and actual failure code after a known indexing failure',async()=>{const {page}=await open(Library);fill(page);vi.mocked(api).mockResolvedValueOnce({status:'indexing_failed',error_code:'NO_TEXT'}).mockResolvedValueOnce([]);await page.save();expect(page.importError.value).toContain('索引失败');expect(page.importResult.value.error_code).toBe('NO_TEXT');expect(page.text.value).toBe('合成正文')});
  it('does not repeat a write with an unknown outcome',async()=>{const {page}=await open(Library);fill(page);vi.mocked(api).mockRejectedValueOnce(Error('lost'));await page.save();await page.save();expect(writes()).toHaveLength(1);expect(page.importUnknown.value).toBe(true);expect(page.text.value).toBe('合成正文')});
  it('submits a file through FormData only after manual review',async()=>{const {page}=await open(Library);page.mode.value='file';page.title.value='合成文件';page.file.value=new File(['test'],'合成.txt',{type:'text/plain'});page.manual.value=true;page.consent.value=true;vi.mocked(api).mockResolvedValueOnce({status:'indexed'}).mockResolvedValueOnce([]);await page.save();expect(writes()[0][0]).toBe('/api/v1/knowledge/documents');const body=writes()[0][1]!.body as FormData;expect(body.get('consent')).toBe('true');expect(body.get('file')).toBeTruthy()});
  it('requires extra review when privacy guard cannot inspect the file',async()=>{const {page}=await open(Library);page.mode.value='file';page.title.value='文件';page.file.value=new File(['x'],'x.pdf');page.consent.value=true;vi.mocked(requirePrivacyReview).mockResolvedValueOnce({unchecked_sources:['x.pdf']} as any);await page.save();expect(writes()).toHaveLength(0);expect(page.importError.value).toContain('人工核对')});
  it('prevents duplicate in-flight imports',async()=>{const {page}=await open(Library);fill(page);const pending=deferred();vi.mocked(api).mockReturnValueOnce(pending.promise);const first=page.save();await nextTick();await page.save();expect(writes()).toHaveLength(1);pending.resolve({status:'indexed'});await first});
  it('discards a late search when the query changes',async()=>{const {page}=await open(Library);const late=deferred();page.query.value='旧关键词';await nextTick();vi.mocked(api).mockReturnValueOnce(late.promise);const old=page.search();page.query.value='新关键词';await nextTick();late.resolve({status:'available',items:[chunk]});await old;expect(page.result.value).toBeNull()});
  it('withdraws old hits on a failed search',async()=>{const {page}=await open(Library);page.query.value='词';await nextTick();page.result.value={items:[chunk]};vi.mocked(api).mockRejectedValueOnce(new ApiError('失败',undefined,503));await page.search();expect(page.result.value).toBeNull();expect(page.searchError.value).toBeTruthy()});
  it('invalidates consent when input changes',async()=>{const {page}=await open(Library);fill(page);await nextTick();expect(page.consent.value).toBe(false)});
  it('clears a previous success receipt when opening the next import',async()=>{const {page}=await open(Library);page.importMessage.value='资料已保存，索引已完成。';page.importResult.value={status:'indexed'};page.openImport();expect(page.importMessage.value).toBe('');expect(page.importResult.value).toBeNull()});
  it('clears old import status after the user changes content',async()=>{const {page}=await open(Library);page.importMessage.value='上次成功';page.importResult.value={status:'indexed'};page.text.value='新正文';await nextTick();expect(page.importMessage.value).toBe('');expect(page.importResult.value).toBeNull()});
  it('does not expose a previous account response after switching accounts',async()=>{const {page,account}=await open(Library);const late=deferred();vi.mocked(api).mockReturnValueOnce(late.promise);const old=page.load();account.user={id:'b',email:'b@example.invalid'};await nextTick();late.resolve([{id:'private-a'}]);await old;expect(page.items.value).toEqual([])});
});
describe('C05 evidence confirmation and readback',()=>{
  it('does not associate on cancellation',async()=>{const {page}=await open(Evidence);page.askAttach(chunk);page.closeAttach();expect(writes()).toHaveLength(0)});
  it.each([false,true])('uses evidence_id for actual evidence readback (already_attached=%s)',async already=>{const {page}=await open(Evidence);page.askAttach(chunk);vi.mocked(api).mockResolvedValueOnce({evidence_id:saved.id,already_attached:already,review_required:true}).mockResolvedValueOnce({evidence:[saved],rules:[]});await page.attach();expect(page.linked.value).toEqual(saved);expect(page.receipt.value.already_attached).toBe(already);expect(page.savedKnowledge.value).toHaveLength(1);expect(writes()).toHaveLength(1)});
  it('keeps success receipt when readback fails and retries only GET',async()=>{const {page}=await open(Evidence);page.askAttach(chunk);vi.mocked(api).mockResolvedValueOnce({evidence_id:saved.id}).mockRejectedValueOnce(Error('read failed'));await page.attach();expect(page.receipt.value.evidence_id).toBe(saved.id);expect(page.readError.value).toBeTruthy();expect(page.attachError.value).toBe('');vi.mocked(api).mockResolvedValueOnce({evidence:[saved]});await page.readEvidence();expect(page.linked.value).toEqual(saved);expect(writes()).toHaveLength(1)});
  it('does not use a different evidence item to fake readback',async()=>{const {page}=await open(Evidence);page.askAttach(chunk);vi.mocked(api).mockResolvedValueOnce({evidence_id:saved.id}).mockResolvedValueOnce({evidence:[{id:'other'}]});await page.attach();expect(page.linked.value).toBeNull();expect(page.readError.value).toContain('evidence_id')});
  it('blocks repeated attachment during a lost response',async()=>{const {page}=await open(Evidence);page.askAttach(chunk);vi.mocked(api).mockRejectedValueOnce(Error('lost'));await page.attach();await page.attach();expect(page.attachUnknown.value).toBe(true);expect(writes()).toHaveLength(1)});
  it('rejects an expired source without presenting stale hits',async()=>{const {page}=await open(Evidence);page.askAttach(chunk);vi.mocked(api).mockRejectedValueOnce(new ApiError('失效',undefined,404)).mockResolvedValueOnce({status:'available',items:[]});await page.attach();await nextTick();expect(page.knowledge.value.items).toHaveLength(0);expect(page.receipt.value).toBeNull()});
  it('keeps notification rules separate from saved knowledge rules',async()=>{const {page}=await open(Evidence);page.resources.value={evidence:[saved,{id:'notice',text:'通知'}],rules:[{id:'n',evidence_ids:['notice']},{id:'k',evidence_ids:[saved.id]}]};expect(page.notificationRules.value.map((r:any)=>r.id)).toEqual(['n']);expect(page.savedKnowledge.value).toHaveLength(1)});
  it('rejects old account attachment results',async()=>{const {page,account}=await open(Evidence);page.askAttach(chunk);const late=deferred();vi.mocked(api).mockReturnValueOnce(late.promise);const old=page.attach();account.user={id:'b',email:'b@example.invalid'};late.resolve({evidence_id:saved.id});await old;expect(page.receipt.value).toBeNull();expect(page.linked.value).toBeNull()});
});
it('renders actual source information while completely hiding score and confidence',async()=>{const html=await renderToString(createSSRApp({render:()=>h(Source,{item:{...chunk,effective_date:'2026-12-10'}})}));expect(html).toContain(chunk.quote);expect(html).toContain('2026-12-10');expect(html).toContain('片段 1');expect(html).not.toContain('0.91832');expect(html).not.toContain('0.99');expect(html).not.toContain('置信度')});

it('uncertain deletion can close and reopen without resending for that index',async()=>{
 const {page}=await open(Library),item={id:'index'};
 page.askDelete(item);vi.mocked(api).mockRejectedValueOnce(Error('lost'));await page.remove();
 page.closeDelete();expect(page.deleteTarget.value).toBeNull();
 page.askDelete(item);expect(page.deleteUnknown.value).toBe(true);
 vi.mocked(api).mockResolvedValueOnce([item]);await page.reconcileDelete();await page.remove();
 expect(page.deleteUnknown.value).toBe(true);expect(writes()).toHaveLength(1);
});
it('uncertain deletion invalidates old search hits when readback confirms absence',async()=>{
 const {page}=await open(Library);
 page.query.value='排名';await nextTick();vi.mocked(api).mockResolvedValueOnce({items:[chunk]});await page.search();
 expect(page.result.value.items).toHaveLength(1);
 page.askDelete({id:'doc'});vi.mocked(api).mockRejectedValueOnce(Error('lost'));await page.remove();
 await page.reconcileDelete();
 expect(page.result.value).toBeNull();expect(page.deleteTarget.value).toBeNull();expect(page.deleteUnknown.value).toBe(false);
});

it('returns to results on search and resets the document panel on identity change',async()=>{
  const {page,account}=await open(Library);
  page.documentsOpen.value=true;
  page.query.value='排名';
  await nextTick();
  vi.mocked(api).mockResolvedValueOnce({items:[chunk]});
  await page.search();
  expect(page.documentsOpen.value).toBe(false);
  expect(page.searched.value).toBe('排名');
  page.documentsOpen.value=true;
  account.user={id:'b',email:'b@example.invalid'};
  await nextTick();
  expect(page.documentsOpen.value).toBe(false);
  expect(page.result.value).toBeNull();
  expect(page.query.value).toBe('');
});
