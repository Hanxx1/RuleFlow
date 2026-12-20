import {describe,it,expect,vi} from 'vitest';
import {createSSRApp,h} from 'vue';
import {renderToString} from '@vue/server-renderer';
import {createPinia} from 'pinia';
import {createRouter,createMemoryHistory} from 'vue-router';
import AnalysisResultView from './AnalysisResultView.vue';
import {useCasesStore} from './store';
import {useAccountStore} from '../../stores/account';
vi.mock('../../core/http',async original=>({...await original<any>(),api:vi.fn(async()=>[]),hasSession:()=>false}));
// The sheet uses DOM focus/scroll locking, exercised by the browser check.
vi.mock('../../components/EvidenceBottomSheet.vue',()=>({default:{render:()=>null}}));

const originalSetup=(AnalysisResultView as any).setup;
// Snapshot-only SSR harness: provide an explicitly loaded view. Browser tests
// exercise the real async entry/loading path; no production loading is bypassed.
const LoadedView={...AnalysisResultView,setup(props:any,context:any){const state=originalSetup(props,context);state.ready.value=true;return state}};
async function render({signedIn=false,missing=0,tasks=[] as any[]}={}){
 const pinia=createPinia(),router=createRouter({history:createMemoryHistory(),routes:[{path:'/cases/:id/analysis',component:AnalysisResultView},{path:'/:pathMatch(.*)*',component:{render:()=>null}}]});
 await router.push('/cases/test-case/analysis');await router.isReady();
 const cases=useCasesStore(pinia);vi.spyOn(cases,'loadOne').mockResolvedValue(undefined);vi.spyOn(cases,'loadResources').mockResolvedValue(undefined);cases.selected={id:'test-case',title:'合成通知',status:'review'};
 cases.resources={analysis:{questions:['核对适用条件','核对适用条件'],review_reasons:['尚未核对年份'],summary:'分析说明'},attachments:{missing_count:missing,items:[]},rules:[],evidence:[],tasks,materials:[],files:[]};
 if(signedIn)useAccountStore(pinia).user={id:'synthetic',email:'test@example.invalid'};
 return renderToString(createSSRApp({render:()=>h(LoadedView)}).use(pinia).use(router));
}
describe('UX-A04 result hierarchy',()=>{
 it('puts notice and review before supporting panels; deduplicates identical questions',async()=>{
  const html=await render({signedIn:true});
  expect(html.indexOf('核对通知')).toBeLessThan(html.indexOf('id="analysis-review"'));
  expect(html.indexOf('id="analysis-review"')).toBeLessThan(html.indexOf('附件完整度'));
  expect(html.match(/核对适用条件/g)).toHaveLength(1);
  expect(html).not.toContain('product-hero');
  expect(html).toContain('href="#analysis-review"');
  expect(html).not.toMatch(/<details[^>]*\sopen[\s>]/);
  expect(html.indexOf('资格与资料核对')).toBeLessThan(html.indexOf('id="analysis-review"'));
  expect(html).toContain('id="analysis-result"');
  expect(html).toContain('事项详情');
 });
 it('keeps incomplete attachment warning before confirmation and risk reasons outside details',async()=>{
  const html=await render({signedIn:true,missing:2});
  const warning=/<p\b[^>]*\brole="alert"[^>]*>([\s\S]*?)<\/p>/.exec(html);
  expect(warning).not.toBeNull();
  expect(warning![1]).toContain('还缺 2 项附件或读取失败');
  const reviewStart=html.indexOf('id="analysis-review"');
  expect(reviewStart).toBeGreaterThanOrEqual(0);
  expect(warning!.index).toBeLessThan(reviewStart);
  expect(html.indexOf('尚未核对年份')).toBeLessThan(html.indexOf('>分析说明</summary>'));
 });
 it('keeps the current case flow reachable for a signed-in user with zero tasks',async()=>{
  const html=await render({signedIn:true,tasks:[]});
  expect(html).toContain('尚无正式任务，请先核对日期与行动');
  expect(html).toMatch(/<a\b[^>]*href="\/cases\/test-case\/flow"[^>]*>查看完整执行流程/);
 });
 it('retains existing tasks, evidence controls and navigation for offline reading',async()=>{
  const html=await render({tasks:[{id:'task',title:'提交申请',evidence_ids:['e1']}]});
  expect(html).toContain('提交申请');expect(html).toContain('查看完整执行流程');
  expect(html).toContain('href="/cases/test-case/sources"');
  expect(html).toContain('前往材料库管理关联文件');expect(html).toContain('规则依据');
  expect(html).not.toContain('id="analysis-review"');
 });
});
