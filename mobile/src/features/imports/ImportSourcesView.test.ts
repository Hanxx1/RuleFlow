import {createApp,createSSRApp,effectScope,ssrContextKey} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {createPinia} from 'pinia';
import {createMemoryHistory,createRouter} from 'vue-router';
import {afterEach,expect,it,vi} from 'vitest';
import ImportSourcesView from './ImportSourcesView.vue';
import {useAccountStore} from '../../stores/account';
import {useImportBatchStore} from './batchStore';
import {clearSession,setSession} from '../../core/http';
const scopes:ReturnType<typeof effectScope>[]=[];
afterEach(()=>{scopes.splice(0).forEach(s=>s.stop());clearSession();vi.restoreAllMocks();vi.unstubAllGlobals()});
async function open(){
  const pinia=createPinia(),router=createRouter({history:createMemoryHistory(),routes:[{path:'/imports/:id/sources',component:ImportSourcesView}]});
  await router.push('/imports/current/sources');setSession('test','test');useAccountStore(pinia).user={id:'synthetic',email:'c02@example.invalid'};
  const store=useImportBatchStore(pinia);store.data={id:'current',title:'合成来源',state:'draft',revision:1,source_count:1,failed_source_count:0,can_add_sources:true,sources:[{id:'s',kind:'text',name:'合成正文',status:'ready',metadata:{characters:10}}]} as any;
  const app=createApp({}).use(pinia).use(router);app.provide(ssrContextKey,{});const scope=effectScope();scopes.push(scope);
  const page:any=app.runWithContext(()=>scope.run(()=>(ImportSourcesView as any).setup({},{emit:vi.fn(),expose:()=>{}})));
  vi.stubGlobal('window',{confirm:vi.fn(()=>true)});
  return {page,store};
}
it('does not delete on cancellation and keeps sources when deletion fails, with a read-only recovery query',async()=>{
  const {page,store}=await open();const remove=vi.spyOn(store,'removeSource').mockRejectedValue(new Error('unknown deletion outcome'));
  const load=vi.spyOn(store,'load').mockResolvedValue(store.data!);
  vi.mocked(window.confirm).mockReturnValueOnce(false);await page.remove('s');expect(remove).not.toHaveBeenCalled();
  await page.remove('s');expect(remove).toHaveBeenCalledTimes(1);expect(load).toHaveBeenCalledWith('current');expect(store.data?.sources).toHaveLength(1);
  expect(page.mutationUnknown.value).toBe(true);await page.remove('s');expect(remove).toHaveBeenCalledTimes(1);
});
it('queries after an unknown analysis result and prevents another write even after a successful query',async()=>{
  const {page,store}=await open();const analyze=vi.spyOn(store,'analyze').mockRejectedValue(new Error('connection lost'));
  const load=vi.spyOn(store,'load').mockResolvedValue(store.data!);
  await page.analyze();expect(load).toHaveBeenCalledTimes(1);expect(page.mutationUnknown.value).toBe(true);
  await page.load();await page.analyze();expect(load).toHaveBeenCalledTimes(2);expect(analyze).toHaveBeenCalledTimes(1);
});
