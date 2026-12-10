import {afterEach,expect,it,vi} from 'vitest';
import {h} from 'vue';
import {createPinia} from 'pinia';
import {createRouter,createMemoryHistory,RouterView} from 'vue-router';
import ImportView from './ImportView.vue';
import ImportSourcesView from './ImportSourcesView.vue';
import NoticeIntake from '../formDemo/NoticeIntake.vue';
import CandidatePreviewPanel from './CandidatePreviewPanel.vue';
import {useAccountStore} from '../../stores/account';
import {useImportDraftStore} from './draftStore';
import {useImportBatchStore} from './batchStore';
import {setSession,clearSession} from '../../core/http';
import {app,capture,container,deferred,environment,flush,response} from '../../testSupport/mountedPage';
const bridge=vi.hoisted(()=>({read:vi.fn(async()=>[] as any[]),clear:vi.fn(async()=>{})}));
vi.mock('../../core/native/share',()=>({readShared:bridge.read,clearShared:bridge.clear,takeSharedFiles:vi.fn(async()=>[])}));
let mounted:ReturnType<typeof app>;
afterEach(()=>{mounted?.unmount();clearSession();vi.restoreAllMocks();vi.unstubAllGlobals();bridge.read.mockResolvedValue([]);bridge.clear.mockClear()});
const batch=()=>({id:'batch',title:'测试批次',state:'draft',revision:1,source_count:1,failed_source_count:0,can_add_sources:true,sources:[{id:'source',kind:'text',name:'正文',status:'ready',metadata:{}}]});
async function open(path='/imports/new'){
 environment();const pinia=createPinia();setSession('a','');useAccountStore(pinia).user={id:'a',email:'a@example.invalid'};
 let page:any,intake:any,preview:any;const router=createRouter({history:createMemoryHistory(),routes:[
  {path:'/imports/new',component:capture(ImportView,p=>page=p)},
  {path:'/imports/:id/sources',component:capture(ImportSourcesView,p=>page=p)},
  {path:'/forms/import',component:capture(NoticeIntake,p=>intake=p,()=>null),props:{busy:false,progress:{}}},
  {path:'/away',component:{render:()=>null}},
 ]});
 const fetch=vi.fn(async(url:string,init:any)=>response(batch()));vi.stubGlobal('fetch',fetch);
 await router.push(path);mounted=app({render:()=>h(RouterView)}).use(pinia).use(router);mounted.mount(container());await flush();
 return {get page(){return page},get intake(){return intake},router,draft:useImportDraftStore(pinia),batches:useImportBatchStore(pinia),fetch};
}
it('preserves same-account local form handoff through the real leave guard',async()=>{
 const f=await open();f.draft.text='合成原通知';const file={name:'template.docx',size:10} as File;f.draft.files=[file];
 await f.router.push('/forms/import');await flush();expect(f.intake.text.value).toBe('合成原通知');expect(f.intake.files.value[0]).toEqual(file);expect(f.draft.text).toBe('合成原通知');expect(window.confirm).not.toHaveBeenCalled();
});
it('cleans only the confirmed snapshot while a newly queued native share is read',async()=>{
 const f=await open();f.draft.text='旧输入';const read=deferred<any[]>();bridge.read.mockReturnValueOnce(read.promise);
 const sharing=f.draft.loadShares();await flush();const leaving=f.router.push('/away');await flush();
 read.resolve([{id:'new-share',kind:'text',text:'之后到达的分享',state:'pending'}]);await sharing;await leaving;
 expect(f.draft.text).toContain('之后到达的分享');expect(bridge.clear.mock.calls.flat()).not.toContain('new-share');expect(f.draft.shareCount).toBe(1);
});
it('allows correction of a refused URL without repeating the acknowledged text POST',async()=>{
 const f=await open();let rejectUrl=true;f.fetch.mockImplementation(async(url:string,init:any)=>{
  if(url.endsWith('/sources/url')&&rejectUrl)return response({detail:'链接参数被写入前校验拒绝'},422);
  return response(batch());
 });
 f.draft.text='已保存正文';f.draft.url='https://example.invalid/notice';f.page.consent.value=true;await f.page.persistSources();
 expect(f.page.uncertain.value).toBe(false);expect(f.draft.text).toBe('');expect(f.draft.url).toContain('notice');expect(f.page.consent.value).toBe(false);
 f.draft.url='https://example.invalid/corrected';rejectUrl=false;f.page.consent.value=true;await f.page.persistSources();
 expect(f.fetch.mock.calls.filter(([url,init])=>url.endsWith('/sources/text')&&init.method==='POST')).toHaveLength(1);
 expect(f.fetch.mock.calls.filter(([url,init])=>url.endsWith('/sources/url')&&init.method==='POST')).toHaveLength(2);
});
it('retains uncertainty for a POST acknowledgement followed by a failed readback',async()=>{
 const f=await open();f.fetch.mockImplementation(async(url:string,init:any)=>url.endsWith('/batch')&&init.method!=='POST'?response({detail:'readback failed'},422):response(batch()));
 f.draft.url='https://example.invalid/notice';f.page.consent.value=true;await f.page.persistSources();expect(f.page.uncertain.value).toBe(true);
 f.page.consent.value=true;await f.page.persistSources();expect(f.fetch.mock.calls.filter(([url])=>url.endsWith('/sources/url'))).toHaveLength(1);
});
it('locks the actual preview child after an unknown delete even following safe batch queries',async()=>{
 const f=await open('/imports/batch/sources');f.fetch.mockImplementation(async(url:string,init:any)=>init.method==='DELETE'?Promise.reject(Error('lost')):response(batch()));
 await f.page.remove('source');await flush();expect(f.page.mutationUnknown.value).toBe(true);
 await f.page.load();await flush();
 // Inspect the mounted child props, which feed its preflight gate as well as the button.
 const find=(instance:any):any=>{if(instance?.type===CandidatePreviewPanel)return instance;const tree=instance?.subTree;const visit=(v:any):any=>{if(v?.component){const got=find(v.component);if(got)return got}if(Array.isArray(v?.children))for(const child of v.children){const got=visit(child);if(got)return got}};return visit(tree)};
 const child=find((mounted as any)._instance);expect(child.props.locked).toBe(true);
 const controls=child.setupState;controls.selected=['source'];controls.consent=true;await controls.preview();
 expect(f.fetch.mock.calls.filter(([url,init])=>init.method==='POST')).toHaveLength(0);
});
