import {beforeEach,describe,expect,it,vi} from 'vitest';
import {createSSRApp,h} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {createPinia} from 'pinia';
import {createMemoryHistory,createRouter} from 'vue-router';
import {useAccountStore} from '../stores/account';
import {useCasesStore} from '../features/cases/store';
import Page from './Page.vue';
import {api,ApiError} from '../core/http';
vi.mock('../core/http',async original=>({...await original<any>(),api:vi.fn()}));
async function screen(path='/cases/new'){
 const pinia=createPinia(),router=createRouter({history:createMemoryHistory(),routes:[{path:'/cases/new',component:Page},{path:'/cases/:id/:tab?',component:Page},{path:'/cases',component:Page}]});
 useAccountStore(pinia).user={id:'test',email:'synthetic@example.invalid'};
 const cases=useCasesStore(pinia);
 vi.spyOn(cases,'loadOne').mockImplementation(async id=>{cases.selected={id,title:'合成事项'};return cases.selected});
 vi.spyOn(cases,'loadResources').mockResolvedValue({materials:[],files:[],evidence:[],conflicts:[],analysis:{questions:['核对时间']}});
 await router.push(path);let state:any;
 const Wrapper={setup(p:any,c:any){state=(Page as any).setup(p,c);return ()=>null}};
 await renderToString(createSSRApp({render:()=>h(Wrapper)}).use(pinia).use(router));
 return {state,router,account:useAccountStore(pinia)};
}
beforeEach(()=>{vi.mocked(api).mockReset()});
describe('C06 page state recovery',()=>{
 it('rejects whitespace and overlong names without requests',async()=>{const {state:s}=await screen();s.caseTitle.value='   ';await s.createCase();s.caseTitle.value='x'.repeat(301);await s.createCase();expect(api).not.toHaveBeenCalled()});
 it('trims names and suppresses duplicate submissions',async()=>{const {state:s}=await screen();let finish:any;vi.mocked(api).mockReturnValue(new Promise(r=>finish=r));s.caseTitle.value=' 合成事项 ';const first=s.createCase();await s.createCase();expect(api).toHaveBeenCalledTimes(1);expect(JSON.parse(vi.mocked(api).mock.calls[0][1]!.body as string)).toEqual({title:'合成事项',category:'other'});finish({id:'made'});await first});
 it('preserves form and permits retry after explicit rejection',async()=>{const {state:s}=await screen();s.caseTitle.value='保留内容';vi.mocked(api).mockRejectedValue(new ApiError('校验失败','invalid',422));await s.createCase();expect(s.createState.value).toBe('definite_failure');expect(s.caseTitle.value).toBe('保留内容');await s.createCase();expect(api).toHaveBeenCalledTimes(2)});
 it('locks uncertain network outcomes instead of retrying',async()=>{const {state:s}=await screen();s.caseTitle.value='测试';vi.mocked(api).mockRejectedValue(Error('网络断开'));await s.createCase();await s.createCase();expect(s.createState.value).toBe('unknown_result');expect(api).toHaveBeenCalledTimes(1)});
 it('keeps successful creation distinct from navigation failure',async()=>{const {state:s,router}=await screen();s.caseTitle.value='测试';vi.mocked(api).mockResolvedValue({id:'made'});vi.spyOn(router,'push').mockRejectedValue(Error('导航失败'));await s.createCase();expect(s.createState.value).toBe('created_navigation_failed');expect(s.createdId.value).toBe('made');await s.createCase();expect(api).toHaveBeenCalledTimes(1)});
 it('ignores creation responses after owner changes',async()=>{const {state:s,account,router}=await screen();let finish:any;vi.mocked(api).mockReturnValue(new Promise(r=>finish=r));s.caseTitle.value='测试';const pending=s.createCase();account.user={id:'other',email:'other@example.invalid'};finish({id:'private-old'});await pending;expect(router.currentRoute.value.path).toBe('/cases/new');expect(s.createdId.value).toBe('')});
 it('keeps resource errors separate from empty records',async()=>{const {state:s}=await screen('/cases/example/materials');const cases=useCasesStore();vi.mocked(cases.loadResources).mockRejectedValue(new ApiError('拒绝访问','forbidden',403));await s.load();expect(s.phase.value).toBe('error');expect(s.readStatus.value).toBe(403);expect(s.resources.value).toBe(null)});
});
it('copies the resolved relevance into the subpage header after resources load',async()=>{
 const {state}=await screen('/cases/example/materials'),cases=useCasesStore();
 vi.mocked(cases.loadOne).mockImplementation(async id=>cases.selected={id,title:'合成事项',relevance:'UNKNOWN'});
 vi.mocked(cases.loadResources).mockImplementation(async()=>{await Promise.resolve();cases.selected.relevance='TRUE';return {materials:[]}});
 await state.load();
 expect(state.phase.value).toBe('ready');expect(state.selected.value.relevance).toBe('TRUE');
});
