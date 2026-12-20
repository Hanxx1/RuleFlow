import {afterEach,expect,it,vi} from 'vitest';
import {h} from 'vue';
import {createPinia} from 'pinia';
import {createMemoryHistory,createRouter,RouterView} from 'vue-router';
import AnalysisResultView from './AnalysisResultView.vue';
import AnalysisHistoryPanel from '../../components/AnalysisHistoryPanel.vue';
import {useAccountStore} from '../../stores/account';
import {useCasesStore} from './store';
import {setSession,clearSession} from '../../core/http';
import {emptyWorkspace,formAssertions} from '../../services/clientWorkspace';
import {app,capture,container,deferred,environment,flush,response,text} from '../../testSupport/mountedPage';
const workspace=vi.hoisted(()=>({load:vi.fn()}));
vi.mock('../../services/clientWorkspace',async original=>({...await original<any>(),loadWorkspace:workspace.load}));
let mounted:ReturnType<typeof app>;
afterEach(()=>{mounted?.unmount();clearSession();vi.restoreAllMocks();vi.unstubAllGlobals()});
async function open(failWorkspace=false,withRule=false){
 environment();workspace.load.mockImplementation(async(owner:string)=>{if(failWorkspace)throw Error('IndexedDB failed');const w=emptyWorkspace(owner);if(withRule)w.assertions=formAssertions({rank_percent:10});return w});
 const pinia=createPinia();setSession('a','');useAccountStore(pinia).user={id:'a',email:'a@example.invalid'};
 let completed=false,page:any;
 const fetch=vi.fn(async(url:string,init:any)=>{
  if(url.endsWith('/reviews'))return response({case_id:'case',revision:completed?2:1,status:completed?'needs_confirmation':'confirmed',candidate:{actions:[],dates:[],dependencies:[]}});
  if(url.endsWith('/analysis-history'))return response([]);
  if(url.endsWith('/analysis-inputs'))return response([{import_id:'source',name:'原通知',kind:'text'}]);
  if(url.endsWith('/retry'))return response({detail:{code:'RETRY_BUSY'}},409);
  if(url.endsWith('/progress'))return response({state:completed?'completed':'processing'});
  if(url.endsWith('/resources'))return response({evidence:withRule?[{id:'e',text:'排名前20%'}]:[],rules:withRule?[{id:'r',ast:{op:'lte',field:'profile.rank_percent',value:20},evidence_ids:['e']}]:[],tasks:[{id:'task',title:'正式任务',status:'done'}],materials:[{id:'material',name:'申请表',title:'申请表',evidence_ids:[]}],files:[]});
  return response({id:'case',title:'可读取事项',status:'in_progress',updated_at:'same',relevance:'TRUE'});
 });vi.stubGlobal('fetch',fetch);
 const router=createRouter({history:createMemoryHistory(),routes:[{path:'/away',component:{render:()=>null}},{path:'/cases/:id',component:capture(AnalysisResultView,p=>page=p)}]});await router.push('/cases/case');
 mounted=app({render:()=>h(RouterView)}).use(pinia).use(router);const root=container();mounted.mount(root);await flush();
 return {router,page,fetch,root,store:useCasesStore(pinia),complete:()=>completed=true};
}
function component(instance:any,type:any):any{if(instance?.type===type)return instance;const visit=(v:any):any=>{if(v?.component){const found=component(v.component,type);if(found)return found}if(Array.isArray(v?.children))for(const child of v.children){const found=visit(child);if(found)return found}};return visit(instance?.subTree)}
it('rereads Review and case on completed progress, retaining the unknown retry lock and receipt wording',async()=>{
 const f=await open(),history=component((mounted as any)._instance,AnalysisHistoryPanel).setupState;
 expect(f.page.reviewState.value).toBe('confirmed');history.source='source';history.consent=true;await history.retry();await flush();expect(history.locked).toBe(true);
 f.complete();const before=f.fetch.mock.calls.filter(([url])=>url.endsWith('/reviews')).length;await history.queryProgress();await flush();
 expect(f.fetch.mock.calls.filter(([url])=>url.endsWith('/reviews')).length).toBeGreaterThan(before);expect(f.page.reviewState.value).toBe('needs_confirmation');
 expect(text(f.root)).toContain('当前日期与行动需要重新核对');expect(history.locked).toBe(true);expect(history.message).toContain('不是本次操作回执');await history.retry();
 expect(f.fetch.mock.calls.filter(([url,init])=>url.endsWith('/retry')&&init.method==='POST')).toHaveLength(1);
});
it('shows the server case, materials and tasks when Workspace fails, without an old TRUE relevance',async()=>{
 const f=await open(true);expect(f.page.ready.value).toBe(true);expect(f.page.pageError.value).toBe('');expect(f.store.selected.relevance).toBe('UNKNOWN');
 const content=text(f.root);expect(content).toContain('可读取事项');expect(content).toContain('正式任务');expect(content).toContain('申请表');expect(content).toContain('本机资料');
 expect(content).not.toContain('已识别条件均符合');expect(f.store.resources.local_evaluation).toBeUndefined();
});
it('ignores a late profile failure after leaving and reopening the same case',async()=>{
 const old=deferred();workspace.load.mockReturnValueOnce(old.promise);
 const f=await open(false,true);expect(f.page.ready.value).toBe(false);
 await f.router.push('/away');await flush();await f.router.push('/cases/case');await flush();
 expect(f.store.selected.relevance).toBe('TRUE');
 const evaluation=f.store.resources.local_evaluation;expect(evaluation.relevance).toBe('TRUE');
 old.reject(Error('late IndexedDB failure'));await flush();
 expect(f.store.selected.relevance).toBe('TRUE');expect(f.store.resources.local_evaluation).toBe(evaluation);
});
