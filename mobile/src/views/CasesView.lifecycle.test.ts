import {afterEach,expect,it,vi} from 'vitest';
import {h} from 'vue';
import {createPinia} from 'pinia';
import {createMemoryHistory,createRouter,RouterView} from 'vue-router';
import App from '../App.vue';
import CasesView from './CasesView.vue';
import {useCasesStore} from '../features/cases/store';
import {useAccountStore} from '../stores/account';
import {setSession,clearSession} from '../core/http';
import {emptyWorkspace,loadWorkspace} from '../services/clientWorkspace';
import {app,capture,container,deferred,environment,flush,response} from '../testSupport/mountedPage';
vi.mock('../services/clientWorkspace',async original=>({...await original<any>(),loadWorkspace:vi.fn(async(owner:string)=>emptyWorkspace(owner))}));
let mounted:ReturnType<typeof app>;
afterEach(()=>{mounted?.unmount();clearSession();vi.restoreAllMocks();vi.unstubAllGlobals()});
async function open(){
 environment();const pinia=createPinia(),account=useAccountStore(pinia);setSession('a-access','');account.user={id:'a',email:'a@example.invalid'};
 const requests:{url:string;auth:string;reply:ReturnType<typeof deferred>}[]=[];
 vi.stubGlobal('fetch',vi.fn((url:string,init:any)=>{if(url.includes('/resources'))return Promise.resolve(response({rules:[],evidence:[]}));const reply=deferred();requests.push({url,auth:init.headers.Authorization,reply});return reply.promise}));
 let page:any;const view=capture(CasesView,p=>page=p),router=createRouter({history:createMemoryHistory(),routes:[{path:'/cases',component:view},{path:'/away',component:{render:()=>null}}]});
 await router.push('/cases');mounted=app(capture(App,()=>{},()=>h(RouterView))).use(pinia).use(router);mounted.mount(container());await flush();
 return {get page(){return page},router,account,store:useCasesStore(pinia),requests};
}
it('discards old results and errors after leave/reenter, without draining an old query queue',async()=>{
 const f=await open();f.page.q.value='旧关键词';const search=f.page.submitSearch();await flush();
 await f.router.push('/away');await f.router.push('/cases');await flush();
 expect(f.requests).toHaveLength(3);f.requests[2].reply.resolve(response([{id:'current',title:'当前事项'}]));await flush();expect(f.store.items[0].id).toBe('current');
 f.requests[0].reply.resolve(response([{id:'old',title:'旧事项'}]));f.requests[1].reply.resolve(response({detail:'旧请求失败'},500));await search;await flush();
 expect(f.store.items.map(i=>i.id)).toEqual(['current']);expect(f.store.error).toBe('');expect(f.store.loading).toBe(false);expect(f.requests).toHaveLength(3);
});
it('loads a new account after the real App reset without sending the previous account search',async()=>{
 const f=await open();f.page.q.value='A私有关键词';const search=f.page.submitSearch();await flush();
 setSession('b-access','');f.account.user={id:'b',email:'b@example.invalid'};await flush();
 expect(f.requests).toHaveLength(3);expect(f.requests[2].auth).toBe('Bearer b-access');expect(new URL(f.requests[2].url).searchParams.get('q')).toBeNull();
 f.requests[2].reply.resolve(response([{id:'b-case',title:'B事项'}]));await flush();
 f.requests[0].reply.resolve(response([{id:'a-case',title:'A事项'}]));f.requests[1].reply.resolve(response([]));await search;await flush();
 expect(f.store.items.map(i=>i.id)).toEqual(['b-case']);expect(f.store.error).toBe('');expect(f.page.refreshing.value).toBe(false);
 expect(f.requests.filter(r=>r.auth==='Bearer b-access').every(r=>!r.url.includes('q='))).toBe(true);
});
it('retains default load for shared Store consumers and ignores a replaced list read',async()=>{
 const f=await open(),outside=f.store.load({q:'outside'});await flush();f.requests[1].reply.resolve(response([{id:'outside',title:'其他消费者'}]));await outside;
 f.requests[0].reply.resolve(response([{id:'old',title:'旧页面'}]));await flush();expect(f.store.items.map(i=>i.id)).toEqual(['outside']);
});
it('keeps default load items UNKNOWN when the local profile read fails',async()=>{
 const f=await open();f.requests[0].reply.resolve(response([]));await flush();
 vi.mocked(loadWorkspace).mockRejectedValueOnce(Error('IndexedDB failed'));
 const loading=f.store.load();await flush();
 f.requests[1].reply.resolve(response([{id:'available',title:'可读取事项',relevance:'TRUE'}]));
 await loading;
 expect(f.store.items).toEqual([{id:'available',title:'可读取事项',relevance:'UNKNOWN'}]);
 expect(f.store.error).toBe('');expect(f.store.loading).toBe(false);
});
