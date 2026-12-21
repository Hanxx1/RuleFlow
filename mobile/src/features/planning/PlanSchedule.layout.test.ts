import {createPinia} from 'pinia';
import {createSSRApp, h} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {createMemoryHistory, createRouter} from 'vue-router';
import {expect, it, vi} from 'vitest';
import {api} from '../../core/http';
import PlanSchedule from './PlanSchedule.vue';
import {useCasesStore} from '../cases/store';
import {useAccountStore} from '../../stores/account';

vi.mock('../../core/http', async original => ({
  ...await original<typeof import('../../core/http')>(), api: vi.fn().mockResolvedValue([]),
}));
vi.mock('../../components/AppBottomSheet.vue', () => ({default: {render: () => null}}));
vi.mock('../../core/native/reminders', () => ({androidReminders: false, isReminderEnabled: vi.fn(), saveReminder: vi.fn(), updateSegmentReminder: vi.fn()}));

async function renderSchedule(account: boolean, tasks: any[] = []) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{path: '/:pathMatch(.*)*', component: PlanSchedule}],
  });
  await router.push('/plan?tab=schedule');
  const pinia = createPinia();
  if (account) useAccountStore(pinia).user = {id: 'local', email: 'demo@example.invalid'};
  const cases = useCasesStore(pinia);
  cases.selected = {id: 'case'};
  cases.resources = {evidence: [{id: 'block:case-1:line-2', text: '请在周五前准备材料。'}]};
  const app = createSSRApp({render: () => h(PlanSchedule, {caseId: 'case', tasks})});
  return renderToString(app.use(pinia).use(router));
}

it('places manual scheduling in the day panel and keeps consent visible before the preview action', async () => {
  vi.mocked(api).mockResolvedValue([]);
  const html = await renderSchedule(true, [
    {id: 't1', title: '准备材料', status: 'todo', evidence_ids: ['block:case-1:line-2']},
    {id: 't2', title: '核对通知', status: 'todo', evidence_ids: []},
  ]);
  const order = ['本周与当天安排', '添加安排', '任务排程', '选择排程任务', '填写步骤耗时与拆分方式',
    '排程偏好（仅用于本次草稿）', '查看课程表占用', '同意使用课程表占用生成账户排程草稿', '查看发送字段与保存说明', '预览任务排程'];
  let offset = 0;
  for (const label of order) {
    const index = html.indexOf(label, offset);
    expect(index, label).toBeGreaterThanOrEqual(offset);
    offset = index + label.length;
  }
  expect(html).not.toContain('本机课表');
  expect(html).not.toContain('同等任务覆盖下成本越低越优先');
  expect(html).toContain('课程名称与原文件不随请求发送');
  expect(html).toContain('查看依据');
  expect(html).toContain('请在周五前准备材料。');
  expect(html).not.toContain('block:case-1:line-2');
  expect(html).toContain('待核对');
  expect(html).toMatch(/class="schedule-consent"[\s\S]*?<label class="consent-row"[^>]*><input[^>]*type="checkbox"[^>]*>/);
  expect(html.match(/>添加安排<\/button>/g)).toHaveLength(1);
});

it('separates schedule read failure from an empty day and offers retry', async () => {
  vi.mocked(api).mockRejectedValueOnce(new Error('Failed to fetch http://127.0.0.1:8000'));
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{path: '/:pathMatch(.*)*', component: PlanSchedule}],
  });
  await router.push('/plan?tab=schedule');
  const pinia = createPinia();
  useAccountStore(pinia).user = {id: 'local', email: 'demo@example.invalid'};
  const AsyncPlanSchedule = {
    ...PlanSchedule,
    async setup(props: any, ctx: any) {
      const state = (PlanSchedule as any).setup(props, ctx);
      await vi.waitFor(() => expect(state.loading.value).toBe(false));
      return state;
    },
  };
  const failedHtml = await renderToString(
    createSSRApp(AsyncPlanSchedule, {caseId: 'case', tasks: []}).use(pinia).use(router),
  );
  expect(failedHtml).toContain('日程读取失败');
  expect(failedHtml).toContain('>重试</button>');
  expect(failedHtml).not.toContain('当天没有安排');
  expect(failedHtml).not.toContain('127.0.0.1');
});

it('keeps the local calendar demo and login gate available to guests', async () => {
  const html = await renderSchedule(false);
  expect(html).toContain('离线课程表避让演示（不保存到账户）');
  expect(html).toContain('登录后管理日程');
  expect(html).not.toContain('同意使用课程表占用生成账户排程草稿');
  expect(html).not.toContain('>添加安排</button>');
});

it('keeps evidence scoped to the task’s case and flags unresolved references', async () => {
  const html = await renderSchedule(true, [
    {id: 'other', case_id: 'another', title: '其他事项任务', status: 'todo', evidence_ids: ['block:case-1:line-2']},
  ]);
  expect(html).not.toContain('请在周五前准备材料。');
  expect(html).not.toContain('block:case-1:line-2');
  expect(html).toContain('待核对');
  expect(html).toContain('href="/cases/another/sources"');
});
