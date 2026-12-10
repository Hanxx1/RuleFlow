import {createPinia} from 'pinia';
import {createSSRApp} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {createMemoryHistory, createRouter} from 'vue-router';
import {expect, it, vi} from 'vitest';
import {useAccountStore} from '../../stores/account';
import {useCasesStore} from '../cases/store';
import PlanView from './PlanView.vue';

// The browser regression exercises the real sheet, including its DOM focus and scrolling.
vi.mock('../../components/AppBottomSheet.vue', () => ({default: {render: () => null}}));
vi.mock('../../core/native/reminders', () => ({androidReminders: false, isReminderEnabled: vi.fn(), saveReminder: vi.fn(), updateSegmentReminder: vi.fn()}));

type PlanPage = {
  loadCases(): Promise<void>;
  selectCase(id: string): Promise<void>;
  selectedId: {value: string};
};

async function renderPlan(signedIn: boolean, state: 'no-case' | 'no-steps' | 'steps',
  scenario?: (page: PlanPage, cases: ReturnType<typeof useCasesStore>) => Promise<void>) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{path: '/:pathMatch(.*)*', component: PlanView}],
  });
  await router.push('/plan');
  const pinia = createPinia();
  if (signedIn) useAccountStore(pinia).user = {id: 'owner', email: 'owner@example.invalid'};
  const cases = useCasesStore(pinia);
  const tasks = state === 'steps' ? [{id: 't1', title: '准备申请表', status: 'todo', is_actionable: true}] : [];
  if (state !== 'no-case') cases.items = [{id: 'case', title: '合成事项', relevance: 'UNKNOWN'}];
  vi.spyOn(cases, 'load').mockResolvedValue(undefined);
  vi.spyOn(cases, 'loadOne').mockImplementation(async id => {
    cases.selected = cases.items.find(item => item.id === id);
    return cases.selected;
  });
  vi.spyOn(cases, 'loadResources').mockResolvedValue({});
  vi.spyOn(cases, 'loadPlan').mockImplementation(async () => {
    cases.plan = {ordered_tasks: tasks, current_tasks: tasks, overall_progress: 0, completed_tasks: 0, pending_tasks: tasks.length};
    return cases.plan;
  });

  const view = {...PlanView, async setup(props: unknown, ctx: unknown) {
    const page = (PlanView as any).setup(props, ctx);
    if (scenario) await scenario(page, cases);
    else await page.loadCases();
    return page;
  }};
  return renderToString(createSSRApp(view).use(pinia).use(router));
}

it('keeps the account grid and import action available without any cases', async () => {
  const html = await renderPlan(true, 'no-case');
  expect(html).toContain('账户日程网格');
  expect(html).toContain('查看时间网格样例');
  expect(html).toContain('href="/imports/new"');
  expect(html).not.toContain('核对分析候选');
});

it('shows the existing review action and explanation without zero progress cards', async () => {
  const html = await renderPlan(true, 'no-steps');
  expect(html).toContain('尚未生成可执行步骤');
  expect(html).toContain('请先在解析结果页核对并确认行动候选；没有原文动作时不会补造任务。');
  expect(html).toContain('核对分析候选');
  expect(html).not.toContain('总体进度');
});

it('keeps the guest source, progress and task controls ahead of help', async () => {
  const html = await renderPlan(false, 'steps');
  expect(html).toContain('时间网格样例');
  expect(html).toContain('离线样例计划');
  expect(html).not.toContain('账户日程网格');
  for (const label of ['总体进度', '已完成', '待处理', '现在可以做', '准备申请表', '修改任务状态']) {
    expect(html).toContain(label);
    expect(html.indexOf(label)).toBeLessThan(html.indexOf('任务状态、课表避让和排程确认怎么用？'));
  }
  expect(html).not.toContain('核对分析候选');
});

it('offers retry instead of candidate review after a failed first plan read', async () => {
  const html = await renderPlan(true, 'no-steps', async (page, cases) => {
    vi.mocked(cases.loadPlan).mockRejectedValueOnce(Error('offline'));
    await page.loadCases();
  });
  expect(html).toContain('执行计划读取失败');
  expect(html).toContain('>重试</button>');
  expect(html).not.toContain('尚未生成可执行步骤');
  expect(html).not.toContain('核对分析候选');
});

it.each(['no-steps', 'steps'] as const)('renders the actual %s result after retrying the same case', async state => {
  const html = await renderPlan(true, state, async (page, cases) => {
    vi.mocked(cases.loadPlan).mockRejectedValueOnce(Error('offline'));
    await page.loadCases();
    await page.selectCase(page.selectedId.value);
    expect(vi.mocked(cases.loadPlan).mock.calls).toEqual([['case'], ['case']]);
  });
  expect(html).not.toContain('执行计划读取失败');
  if (state === 'no-steps') expect(html).toContain('href="/cases/case/analysis"');
  else expect(html).toContain('准备申请表');
});

it('hides the previous plan when switching to a case whose resources fail to load', async () => {
  const html = await renderPlan(true, 'steps', async (page, cases) => {
    await page.loadCases();
    cases.items.push({id: 'next', title: '第二事项'});
    vi.mocked(cases.loadResources).mockRejectedValueOnce(Error('offline'));
    await page.selectCase('next');
  });
  expect(html).toContain('第二事项');
  expect(html).toContain('执行计划读取失败');
  expect(html).not.toContain('准备申请表');
  expect(html).not.toContain('核对分析候选');
});

it('shows a list retry instead of an empty account when the case list fails', async () => {
  const html = await renderPlan(true, 'no-case', async (page, cases) => {
    vi.mocked(cases.load).mockImplementationOnce(async () => { cases.error = 'offline'; });
    await page.loadCases();
  });
  expect(html).toContain('事项列表读取失败');
  expect(html).toContain('>重试</button>');
  expect(html).not.toContain('还没有可执行事项');
});
