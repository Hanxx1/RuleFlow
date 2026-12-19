import {createSSRApp, h} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {expect, it, vi} from 'vitest';
import PlanSchedule from './PlanSchedule.vue';
import {api} from '../../core/http';

vi.mock('../../core/http', () => ({api: vi.fn(), ApiError: Error}));
vi.mock('../../core/native/reminders', () => ({
  androidReminders: false, isReminderEnabled: async () => false, saveReminder: async () => '',
}));
vi.mock('../../stores/account', () => ({useAccountStore: () => ({signedIn: true, user: {id: 'u'}})}));
vi.mock('../cases/store', () => ({useCasesStore: () => ({})}));

vi.mock('../../components/AppBottomSheet.vue', () => ({
  default: {template: '<section><slot/></section>'},
}));
vi.mock('../../components/ClientCalendarPanel.vue', () => ({default: {render: () => null}}));

const night = {
  id: 'night', kind: 'busy', title: '晚间安排', case_id: 'B', task_id: null,
  starts_at: '2030-05-12T23:30:00', ends_at: '2030-05-13T00:30:00',
};

async function setup(rows: unknown[]) {
  let page: any;
  const writes: any[] = [];
  vi.mocked(api).mockImplementation(async (_url, init) => {
    if (!init?.method) return rows;
    const body = JSON.parse(String(init.body));
    writes.push(body);
    return {...night, ...body};
  });
  await renderToString(createSSRApp({setup() {
    page = (PlanSchedule as any).setup({caseId: 'A', tasks: [{id: 'task-A', title: 'A'}]}, {expose() {}});
    return () => h('div');
  }}));
  await page.load();
  return {page, writes};
}

it.each([
  ['busy', 'B', null], ['course', null, null], ['task', 'B', 'task-B'], ['task', null, 'standalone'],
])('preserves the original scope when editing %s (%s, %s)', async (kind, case_id, task_id) => {
  const item = {...night, kind, case_id, task_id};
  const {page, writes} = await setup([item]);
  await page.openEdit(item);
  page.form.value.title = '改标题';
  await page.save();
  expect(writes).toHaveLength(1);
  expect({...item, ...writes[0]}).toMatchObject({title: '改标题', case_id, task_id});
});

it('uses the active case for new items and explicitly reselected tasks', async () => {
  const {page, writes} = await setup([night]);
  await page.openEdit({...night, kind: 'task', task_id: 'task-B'});
  page.form.value.task_id = 'task-A';
  await page.save();
  expect(writes[0]).toMatchObject({case_id: 'A', task_id: 'task-A'});
  page.openNew();
  page.form.value.title = '新增';
  await page.save();
  expect(writes[1]).toMatchObject({case_id: 'A', task_id: null});
});

it('keeps the same editable item on both sides of the Sunday/Monday boundary', async () => {
  const {page} = await setup([night]);
  page.selected.value = '2030-05-12';
  expect(page.dayItems.value).toEqual([night]);
  expect(page.dayRange(night)).toContain('23:30');
  expect(page.dayRange(night)).toContain('跨日');
  page.selected.value = '2030-05-13';
  expect(page.dayItems.value).toEqual([night]);
  expect(page.dayRange(night)).toContain('00:30');
  expect(page.dayRange(night)).toContain('跨日');
  await page.openEdit(page.dayItems.value[0]);
  expect(page.form.value.starts_at).toBe('2030-05-12T23:30');
});

it('counts covered days including a whole middle day but excludes an exact midnight end', async () => {
  const middle = {...night, ends_at: '2030-05-14T00:00:00'};
  const {page} = await setup([middle, {...night, id: 'ends', ends_at: '2030-05-13T00:00:00'}]);
  page.selected.value = '2030-05-13';
  expect(page.dayItems.value).toEqual([middle]);
  expect(page.itemsOnDay('2030-05-12')).toHaveLength(2);
  expect(page.itemsOnDay('2030-05-13')).toHaveLength(1);
  expect(page.itemsOnDay('2030-05-14')).toHaveLength(0);
});

it('renders the Monday continuation, day count and original out-of-case option', async () => {
  const row = {...night, kind: 'task', task_id: 'task-B'};
  vi.mocked(api).mockResolvedValue([row]);
  const view = {...PlanSchedule, async setup(props: unknown, ctx: unknown) {
    const state = (PlanSchedule as any).setup(props, ctx);
    state.weekStart.value = new Date('2030-05-13T00:00:00');
    state.selected.value = '2030-05-13';
    await state.load();
    await state.openEdit(row);
    return state;
  }};
  const app = createSSRApp(view, {caseId: 'A', tasks: []});
  const html = await renderToString(app);
  expect(html).toMatch(/<b[^>]*>13<\/b><small[^>]*>1<\/small>/);
  expect(html).toContain('00:00—00:30 · 跨日');
  expect(html).toMatch(/<option value="task-B"[^>]* selected>保留原关联步骤/);
  expect(html).not.toContain('当天没有安排');
});
