import {createApp,createSSRApp,effectScope,ssrContextKey} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {createPinia} from 'pinia';
import {createMemoryHistory,createRouter} from 'vue-router';
import {afterEach,expect,it,vi} from 'vitest';
import ImportView from './ImportView.vue';
import {useAccountStore} from '../../stores/account';
import {useImportDraftStore} from './draftStore';
import {useImportBatchStore} from './batchStore';
import {clearSession,setSession} from '../../core/http';

const scopes:ReturnType<typeof effectScope>[]=[];
afterEach(()=>{scopes.splice(0).forEach(scope=>scope.stop());clearSession();vi.restoreAllMocks();vi.unstubAllGlobals()});
async function open(signed=true){
  const pinia=createPinia(),router=createRouter({history:createMemoryHistory(),routes:[{path:'/imports/new',component:ImportView},{path:'/imports/:id/sources',component:{render:()=>null}},{path:'/home',component:{render:()=>null}}]});
  await router.push('/imports/new');
  if(signed){setSession('synthetic-access','synthetic-refresh');useAccountStore(pinia).user={id:'owner-a',email:'c02@example.invalid'}}
  useImportDraftStore(pinia);useImportBatchStore(pinia);
  let page:any;
  const app=createSSRApp({...ImportView,setup(props:any,context:any){page=(ImportView as any).setup(props,context);return page}}).use(pinia).use(router);
  const html=await renderToString(app);
  const scope=effectScope();scopes.push(scope);
  const live=createApp({}).use(pinia).use(router);
  live.provide(ssrContextKey,{});
  page=live.runWithContext(()=>scope.run(()=>(ImportView as any).setup({},{expose:()=>{},emit:vi.fn()})));
  vi.stubGlobal('window',{confirm:vi.fn(()=>true)});
  return {page,html,draft:useImportDraftStore(pinia),batches:useImportBatchStore(pinia),account:useAccountStore(pinia),router};
}
it('renders three compact choices, guest login and no hero without writing',async()=>{
  const {html,page}=await open(false);expect(html).toContain('登录后保存');expect(html).not.toContain('hero_multi_source');expect(page.sources.value).toHaveLength(0);
});
it('derives effective sources, preserves inputs on switching and invalidates only content consent',async()=>{
  const {page,draft}=await open();draft.text='合成通知正文';draft.url='not a url';
  expect(page.sources.value).toHaveLength(1);expect(page.blockedReason.value).toContain('修正');
  page.consent.value=true;await page.focus('file');expect(page.consent.value).toBe(true);expect(draft.text).toBe('合成通知正文');
  draft.url='https://example.invalid/notice';expect(page.consent.value).toBe(false);expect(page.sources.value).toHaveLength(2);
  page.consent.value=true;draft.title='新标题';expect(page.consent.value).toBe(false);
  draft.text='';expect(page.sources.value).toHaveLength(1);
});
it('asks before explicit text removal and preserves it on cancellation',async()=>{
  const {page,draft}=await open();draft.text='合成正文';vi.mocked(window.confirm).mockReturnValueOnce(false);page.removeSource('text');expect(draft.text).toBe('合成正文');page.removeSource('text');expect(draft.text).toBe('');
});
it('keeps only unacknowledged input after partial save, queries rather than resending unknown writes',async()=>{
  const {page,draft,batches}=await open();draft.text='已保存文字';draft.url='https://example.invalid/notice';page.consent.value=true;
  vi.spyOn(batches,'create').mockResolvedValue({id:'saved-batch'} as any);
  const save=vi.spyOn(batches,'saveSources').mockResolvedValueOnce({id:'saved-batch'} as any).mockRejectedValueOnce(new Error('connection lost'));
  const load=vi.spyOn(batches,'load').mockResolvedValue({id:'saved-batch'} as any);
  await page.persistSources();expect(draft.text).toBe('');expect(draft.url).toContain('example.invalid');expect(page.uncertain.value).toBe(true);
  page.consent.value=true;await page.persistSources();expect(save).toHaveBeenCalledTimes(2);
  await page.checkSaved();expect(load).toHaveBeenCalledWith('saved-batch');expect(save).toHaveBeenCalledTimes(2);
});
it('locks duplicate saves and ignores a late old-account response',async()=>{
  const {page,draft,batches,account}=await open();draft.text='A-private synthetic';page.consent.value=true;
  let resolve!:(value:any)=>void,started!:()=>void;const creating=new Promise<void>(done=>{started=done});
  const create=vi.spyOn(batches,'create').mockImplementation(()=>new Promise(done=>{resolve=done;started()}));const save=vi.spyOn(batches,'saveSources');
  const pending=page.persistSources();await creating;await page.persistSources();expect(create).toHaveBeenCalledTimes(1);
  setSession('b-access','b-refresh');account.user={id:'owner-b',email:'b@example.invalid'};resolve({id:'a-batch'});await pending;
  expect(draft.text).toBe('');expect(page.consent.value).toBe(false);expect(page.savedBatchId.value).toBe('');expect(save).not.toHaveBeenCalled();
});
