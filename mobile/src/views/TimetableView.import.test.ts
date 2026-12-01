import {createApp,effectScope,ssrContextKey} from 'vue';
import {expect,it,vi} from 'vitest';
import TimetableView from './TimetableView.vue';
import {emptyWorkspace,loadWorkspace,saveWorkspace} from '../services/clientWorkspace';
import {courseConflicts,parseTimetableText} from '../services/timetable';
import {applyImport,hasImportChange,previewImport} from '../services/timetableImport';

vi.mock('../stores/account',()=>({useAccountStore:()=>({user:{id:'owner'}})}));
vi.mock('../services/clientWorkspace',async importOriginal=>({
  ...await importOriginal<typeof import('../services/clientWorkspace')>(),
  loadWorkspace:vi.fn(),saveWorkspace:vi.fn(),
}));
const first='课程甲 周一 08:00-10:00 第1-18周 单周';
const moved='课程甲 周三 10:00-12:00 第1-18周 单周';
const second='课程乙 周五 13:00-15:00 第1-12周';
const parse=(text:string)=>parseTimetableText(text,'2026-09-07','2027-01-10').courses;

it('previews before saving, ignores an identical reimport, and retains corrections through a move',async()=>{
  let stored=emptyWorkspace('owner');
  vi.mocked(loadWorkspace).mockImplementation(async()=>structuredClone(stored));
  vi.mocked(saveWorkspace).mockImplementation(async input=>{
    stored=JSON.parse(JSON.stringify({...input,revision:input.revision+1}));
    return stored;
  });
  const scope=effectScope(),app=createApp({});
  app.provide(ssrContextKey,{});
  const page=app.runWithContext(()=>scope.run(()=>(TimetableView as any).setup({}, {expose:()=>{}})));
  try{
    await page.reload();
    page.text.value=[first,second].join('\n');
    page.parse();
    expect(page.rows.value.map((r:any)=>r.kind)).toEqual(['added','added']);
    page.selected.value=[page.rows.value[1].source.id];
    expect(page.selectedRows.value.map((r:any)=>r.source.title)).toEqual(['课程乙']);
    page.clearPreview();
    expect(stored.courses).toHaveLength(0);
    page.parse();
    page.rows.value[0].draft.startWeek=3;
    await page.confirmImport();
    const id=stored.courses[0].id;
    stored.courses[0].cancelledDates.push('2026-10-05');
    await page.reload();
    page.text.value=[second,first,first].join('\n');
    page.parse();
    expect(page.rows.value.map((r:any)=>r.kind)).toEqual(['unchanged','unchanged']);
    await page.confirmImport();
    expect(saveWorkspace).toHaveBeenCalledTimes(1);
    page.text.value=moved;
    page.parse();
    expect(page.rows.value.map((r:any)=>r.kind)).toEqual(['changed','missing']);
    expect(stored.courses[0].weekday).toBe(1);
    await page.confirmImport();
    expect(stored.courses).toHaveLength(2);
    expect(stored.courses[0]).toMatchObject({id,weekday:3,startTime:'10:00',startWeek:3,
      cancelledDates:['2026-10-05'],evidence:{text:moved}});
    expect(stored.courses[1].title).toBe('课程乙');
    page.parse();
    expect(page.rows.value[0].kind).toBe('unchanged');
  }finally{scope.stop()}
});

it('preserves manual edits when both the source and user changed the same time interval',()=>{
  const [course]=parse(first);
  course.startTime='07:45';
  const rows=previewImport([course],parse(moved));
  expect(applyImport([course],rows)[0]).toMatchObject({weekday:3,startTime:'07:45',endTime:'10:00'});
});

it('leaves ambiguous same-name meetings untouched and matches exact meetings regardless of order',()=>{
  const saved=parse(first+'\n'+first.replace('周一','周二'));
  const ambiguous=previewImport(saved,parse(moved));
  expect(ambiguous[0].kind).toBe('ambiguous');
  expect(applyImport(saved,ambiguous)).toEqual(saved);
  const rows=previewImport(saved,parse(moved+'\n'+first));
  expect(rows.find(row=>row.kind==='changed')?.before?.id).toBe(saved[1].id);
});

it('detects a week-15 conflict after reimport while preserving a manual time and week-16 cancellation', () => {
  const original = '课程甲 周三 08:00-10:00 第1-18周 双周';
  const weekly = '课程甲 周三 08:00-10:00 第1-18周';
  const overlapping = '课程乙 周三 09:00-10:00 第15-16周';
  const initial = previewImport([], parse([original, overlapping].join('\n')));
  initial[0].draft.startTime = '08:15';
  const saved = applyImport([], initial);
  saved[0].cancelledDates.push('2026-12-23');

  const repeated = previewImport(saved, parse([overlapping, original, original].join('\n')));
  expect(repeated.map(row => row.kind)).toEqual(['unchanged', 'unchanged']);
  expect(repeated.some(hasImportChange)).toBe(false);
  expect(applyImport(saved, repeated)).toEqual(saved);

  const unknownPeriod = '课程丙 星期五 第1-2节';
  const parsed = parseTimetableText([weekly, unknownPeriod].join('\n'), '2026-09-07', '2027-01-10');
  expect(parsed.unparsed).toEqual([unknownPeriod]);
  const changes = previewImport(saved, parsed.courses);
  expect(changes.map(row => row.kind)).toEqual(['changed', 'missing']);
  expect(courseConflicts(saved)).toEqual([]);

  const confirmed = applyImport(saved, changes);
  expect(confirmed).toHaveLength(2);
  expect(confirmed[0]).toMatchObject({
    id: saved[0].id, parity: 'all', startTime: '08:15',
    cancelledDates: ['2026-12-23'], evidence: {text: weekly},
  });
  expect(confirmed[1]).toEqual(saved[1]);
  expect(courseConflicts(confirmed).map(hit => hit.starts_at)).toEqual(['2026-12-16T09:00:00+08:00']);
});
