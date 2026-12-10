import {createApp, createSSRApp, effectScope, nextTick, reactive, ssrContextKey} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {afterEach, expect, it, vi} from 'vitest';
import ScheduleGridView from './ScheduleGridView.vue';
import {api} from '../../core/http';
import {emptyWorkspace, loadWorkspace, type Workspace} from '../../services/clientWorkspace';
import {expandCourses, parseTimetableText} from '../../services/timetable';
import {addDays, gridEvidence, gridKind, type GridItem} from './scheduleGrid';

vi.mock('../../core/http', () => ({api: vi.fn()}));
vi.mock('../../services/clientWorkspace', async original => ({
  ...await original<typeof import('../../services/clientWorkspace')>(), loadWorkspace: vi.fn(),
}));

const scopes: ReturnType<typeof effectScope>[] = [];
afterEach(() => {
  for (const scope of scopes.splice(0)) scope.stop();
  vi.resetAllMocks();
});

function openGrid(source: 'sample' | 'account' = 'account') {
  const props = reactive({source, ownerId: 'alice'});
  const app = createApp({});
  app.provide(ssrContextKey, {});
  const scope = effectScope();
  scopes.push(scope);
  const page = app.runWithContext(() => scope.run(() =>
    (ScheduleGridView as any).setup(props, {expose: () => {}})));
  return {props, page};
}

const wednesday = '2026-09-16';
const sourceLine = '课程甲 周三 08:00-10:00 第1-6周 双周';
function workspace() {
  const saved = emptyWorkspace('alice');
  saved.courses = parseTimetableText(sourceLine, '2026-09-07', '2026-11-01').courses;
  return saved;
}

it('displays the same occurrences as scheduling across moves, even weeks and cancelled classes', async () => {
  const saved = workspace();
  vi.mocked(loadWorkspace).mockResolvedValue(saved);
  const refId = saved.courses[0].evidence.id;
  const serverRow = {id:'remote', title:'课程甲', kind:'course', starts_at:wednesday+'T08:00:00+08:00',
    ends_at:wednesday+'T10:00:00+08:00', evidence_ids:[refId]};
  vi.mocked(api).mockResolvedValue([serverRow]);
  const {page} = openGrid();
  page.changeDay(wednesday);
  await vi.waitFor(() => expect(page.items.value).toHaveLength(2));
  const local = () => page.items.value.find((item: GridItem) => item.localEvidence);
  const assertParity = () => {
    const [block] = expandCourses(saved.courses, page.firstDay.value, page.days.value.at(-1));
    expect(local()).toMatchObject({starts_at:block.starts_at, ends_at:block.ends_at, evidence_ids:block.evidence_ids});
  };
  assertParity();
  expect(gridKind(local())).toBe('本机课表');
  expect(gridEvidence(local(), refId, {})).toBe(sourceLine);
  expect(gridEvidence(page.items.value[0], refId, {})).toBeUndefined();
  page.mode.value = 'week';
  expect(page.days.value).toHaveLength(7);
  saved.courses[0].startTime = '10:15';
  saved.courses[0].endTime = '11:15';
  page.workspaceChanged(new CustomEvent('zhishi-client-changed', {detail:{owner:'alice'}}));
  await vi.waitFor(() => expect(local()?.starts_at).toContain('T10:15'));
  assertParity();
  page.changeDay('2026-09-23');
  await vi.waitFor(() => expect(local()).toBeUndefined());
  saved.courses[0].cancelledDates.push('2026-09-30');
  page.changeDay('2026-09-30');
  await nextTick();
  await vi.waitFor(() => expect(page.localLoading.value).toBe(false));
  expect(local()).toBeUndefined();
  expect(page.items.value).toHaveLength(1);
  expect(vi.mocked(api).mock.calls.every(([path, init]) =>
    path.startsWith('/api/v1/schedule?') && !init?.body)).toBe(true);
});

it('discards late workspace and schedule responses after the owner changes', async () => {
  let finishLocal!: (value: Workspace) => void;
  let finishRemote!: (value: unknown[]) => void;
  vi.mocked(loadWorkspace).mockImplementation(owner => owner === 'alice'
    ? new Promise(resolve => {finishLocal = resolve;}) : Promise.resolve(emptyWorkspace(owner)));
  vi.mocked(api).mockImplementationOnce(() => new Promise(resolve => {finishRemote = resolve;}))
    .mockResolvedValue([]);
  const {props, page} = openGrid();
  const stale = workspace();
  Object.assign(stale.courses[0], {semesterStart:page.firstDay.value, semesterEnd:addDays(page.firstDay.value, 42), parity:'all'});
  expect(expandCourses(stale.courses, page.firstDay.value, addDays(page.firstDay.value, 6))).toHaveLength(1);
  props.ownerId = 'bob';
  await vi.waitFor(() => expect(loadWorkspace).toHaveBeenCalledWith('bob'));
  finishLocal(stale);
  finishRemote([{id:'alice-event', title:'旧账户', evidence_ids:[]}]);
  await nextTick();
  expect(page.items.value).toEqual([]);
  const reads = vi.mocked(loadWorkspace).mock.calls.length;
  page.workspaceChanged(new CustomEvent('zhishi-client-changed', {detail:{owner:'alice'}}));
  await nextTick();
  expect(loadWorkspace).toHaveBeenCalledTimes(reads);
});

it('retains the local timetable when the account schedule fails and keeps the sample independent', async () => {
  vi.mocked(loadWorkspace).mockResolvedValue(workspace());
  vi.mocked(api).mockRejectedValue(Error('账户日程读取失败'));
  const {page} = openGrid();
  page.changeDay(wednesday);
  await vi.waitFor(() => expect(page.items.value).toHaveLength(1));
  expect(page.error.value).toContain('失败');
  expect(page.incomplete.value).toBe(true);
  vi.clearAllMocks();
  const {page: sample} = openGrid('sample');
  expect(sample.items.value.length).toBeGreaterThan(0);
  expect(loadWorkspace).not.toHaveBeenCalled();
  expect(api).not.toHaveBeenCalled();
});

it('keeps server events available when the device workspace cannot be read', async () => {
  vi.mocked(loadWorkspace).mockRejectedValue(Error('storage unavailable'));
  vi.mocked(api).mockResolvedValue([{id:'server-event', title:'线上日程', evidence_ids:[]}]);
  const {page} = openGrid();
  await vi.waitFor(() => expect(page.localError.value).toContain('本机课表读取失败'));
  expect(page.items.value.map((item: GridItem) => item.id)).toEqual(['server-event']);
  expect(page.incomplete.value).toBe(true);
});

it('shows concise failure copy without technical details and only mentions local timetable when loaded', async () => {
  const renderAfterLoad = async (saved: Workspace) => {
    vi.mocked(loadWorkspace).mockResolvedValue(saved);
    vi.mocked(api).mockRejectedValue(Error('CORS blocked http://127.0.0.1:8000/api/v1/schedule'));
    const {props, page} = openGrid();
    page.changeDay(wednesday);
    await vi.waitFor(() => expect(page.loading.value).toBe(false));
    await vi.waitFor(() => expect(page.localLoading.value).toBe(false));
    return renderToString(createSSRApp({...ScheduleGridView, setup: () => page}, props));
  };

  const withLocal = await renderAfterLoad(workspace());
  expect(withLocal).toContain('账户日程读取失败。仍可查看本机课表。');
  expect(withLocal).toContain('>重试</button>');
  expect(withLocal).not.toContain('CORS');
  expect(withLocal).not.toContain('127.0.0.1');

  const withoutLocal = await renderAfterLoad(emptyWorkspace('alice'));
  expect(withoutLocal).toContain('账户日程读取失败。');
  expect(withoutLocal).not.toContain('仍可查看本机课表');
});
