import {createApp,createSSRApp,effectScope,ssrContextKey,type SetupContext} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {createMemoryHistory,createRouter} from 'vue-router';
import {expect,it,vi} from 'vitest';
import TimetableView from './TimetableView.vue';
import {emptyWorkspace,loadWorkspace,saveWorkspace} from '../services/clientWorkspace';
import {api} from '../core/http';
import {requirePrivacyReview} from '../services/privacyGuard';
import {courseConflicts,parseTimetableText} from '../services/timetable';
import {applyImport,chooseMeeting,hasImportChange,previewImport} from '../services/timetableImport';

vi.mock('../components/AppBottomSheet.vue',()=>({default:(_:unknown,{slots}:SetupContext)=>slots.default?.()}));
vi.mock('../core/http',()=>({api:vi.fn()}));
vi.mock('../services/privacyGuard',()=>({requirePrivacyReview:vi.fn()}));
vi.mock('../stores/account',()=>({useAccountStore:()=>({user:{id:'owner'},signedIn:true})}));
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
    expect(page.rows.value.map((r:any)=>r.kind)).toEqual(['ambiguous','missing']);
    await page.confirmImport();
    expect(saveWorkspace).toHaveBeenCalledTimes(1);
    page.resolveMeeting(page.rows.value[0],id);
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
  expect(applyImport([course],[chooseMeeting(rows[0],course.id)])[0]).toMatchObject({weekday:3,startTime:'07:45',endTime:'10:00'});
});

it('leaves ambiguous same-name meetings untouched and matches exact meetings regardless of order',()=>{
  const saved=parse(first+'\n'+first.replace('周一','周二'));
  const ambiguous=previewImport(saved,parse(moved));
  expect(ambiguous[0].kind).toBe('ambiguous');
  expect(applyImport(saved,ambiguous)).toEqual(saved);
  const rows=previewImport(saved,parse(moved+'\n'+first));
  expect(rows.find(row=>row.kind==='ambiguous')?.options?.map(option=>option.course.id)).toEqual([saved[1].id]);
  const added=applyImport(saved,[chooseMeeting(ambiguous[0],'new')]);
  expect(added).toHaveLength(3);
  expect(added.slice(0,2)).toEqual(saved);
  const alternate=previewImport(saved,parse(moved.replace('周三','周四')))[0];
  expect(()=>applyImport(saved,[chooseMeeting(ambiguous[0],saved[0].id),chooseMeeting(alternate,saved[0].id)])).toThrow('只能替换一次');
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
  expect(changes.map(row => row.kind)).toEqual(['ambiguous', 'missing']);
  expect(applyImport(saved,changes)).toEqual(saved);
  changes[0]=chooseMeeting(changes[0],saved[0].id);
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

function deferred<T>(){
  let resolve!:(value:T)=>void, reject!:(error:Error)=>void;
  const promise=new Promise<T>((yes,no)=>{resolve=yes;reject=no});
  return {promise,resolve,reject};
}

async function withPage(run:(page:any)=>Promise<void>){
  vi.resetAllMocks();
  const stored=emptyWorkspace('owner');
  stored.courses=parse(first);
  vi.mocked(loadWorkspace).mockResolvedValue(stored);
  vi.mocked(saveWorkspace).mockImplementation(async input=>({...input,revision:input.revision+1}));
  const scope=effectScope(),app=createApp({});
  app.provide(ssrContextKey,{});
  const page=app.runWithContext(()=>scope.run(()=>(TimetableView as any).setup({}, {expose:()=>{}})));
  try{await page.reload();await run(page)}finally{scope.stop()}
}

it('offers the saved same-name meetings and replaces only the selected one',()=>withPage(async page=>{
  const target=page.data.value.courses[0];
  target.cancelledDates=['2026-10-05'];
  const [other]=parse(first.replace('周一','周二'));
  page.data.value.courses.push(other);
  page.openPanel('import',{currentTarget:null});
  page.text.value=moved;page.parse();
  const router=createRouter({history:createMemoryHistory(),routes:[
    {path:'/:pathMatch(.*)*',component:{render:()=>null}},
  ]});
  const html=await renderToString(createSSRApp({...TimetableView,setup:()=>page}).use(router));
  expect(html).toContain('新增课次');
  expect(html).toContain(`value="${target.id}"`);
  expect(html).toContain('替换 周一 08:00–10:00');
  expect(html).toContain('替换 周二 08:00–10:00');
  expect(page.selectedRows.value).toHaveLength(0);
  page.resolveMeeting(page.displayRows.value[0],target.id);
  expect(saveWorkspace).not.toHaveBeenCalled();
  await page.confirmImport();
  expect(vi.mocked(saveWorkspace).mock.calls[0][0].courses).toEqual([
    expect.objectContaining({id:target.id,weekday:3,startTime:'10:00',endTime:'12:00',
      cancelledDates:['2026-10-05'],evidence:{id:target.evidence.id,text:moved}}),
    other,
  ]);
}));

it('saves the edited preview when a same-name meeting is checked after adjusting its slot',()=>withPage(async page=>{
  const original=page.data.value.courses[0];
  page.text.value=moved;page.parse();
  const row=page.displayRows.value[0];
  const edits={weekday:4,startTime:'10:15',endTime:'11:45',startWeek:2,endWeek:16,parity:'even'};
  Object.assign(row.draft,edits);
  page.toggleImportRow(row,true);
  expect(page.selectedRows.value[0].draft).toMatchObject(edits);
  await page.confirmImport();
  expect(vi.mocked(saveWorkspace).mock.calls[0][0].courses).toEqual([
    original,expect.objectContaining({...edits,id:row.source.id,evidence:row.source.evidence}),
  ]);
}));

it('keeps preview edits but leaves saved corrections and cancellations with their meeting when switching back to new',()=>withPage(async page=>{
  const target=page.data.value.courses[0];
  const times={startTime:'10:15',endTime:'11:45'};
  Object.assign(target,times,{startWeek:3,cancelledDates:['2026-10-05']});
  page.text.value=moved;page.parse();
  const current=()=>page.displayRows.value[0];
  Object.assign(current().draft,times,{parity:'even'});
  page.resolveMeeting(current(),target.id);
  expect(current().draft).toMatchObject({...times,id:target.id,startWeek:3,cancelledDates:target.cancelledDates});
  current().draft.parity='odd';
  page.resolveMeeting(current(),'new');
  await page.confirmImport();
  expect(vi.mocked(saveWorkspace).mock.calls[0][0].courses).toEqual([
    target,expect.objectContaining({...times,parity:'odd',startWeek:1,cancelledDates:[]}),
  ]);
}));

it('captures confirmed values before delayed storage and isolates failed manual edits',()=>withPage(async page=>{
  page.text.value=second;page.parse();
  const pending=deferred<void>();
  vi.mocked(saveWorkspace).mockImplementationOnce(async input=>{await pending.promise;return {...input,revision:1}});
  const saving=page.confirmImport();
  page.rows.value[0].draft.startTime='14:00';
  pending.resolve();await saving;
  expect(page.data.value.courses[1].startTime).toBe('13:00');
  const initial=JSON.parse(JSON.stringify(page.data.value.courses));
  const rejectNext=()=>vi.mocked(saveWorkspace).mockRejectedValueOnce(Error('disk full'));
  rejectNext();await page.cancelDate(page.data.value.courses[0],{target:{value:'2026-09-14'}});
  rejectNext();await page.remove(initial[0].id);
  rejectNext();page.form.value.title='未保存';await page.add();
  rejectNext();await page.demo();
  expect(page.data.value.courses).toEqual(initial);
  await page.remove(initial[1].id);
  expect(vi.mocked(saveWorkspace).mock.lastCall?.[0].courses).toEqual([initial[0]]);
}));

it('binds privacy confirmation to the selected file and never uploads a replacement silently',()=>withPage(async page=>{
  const guard=deferred<any>();
  vi.mocked(requirePrivacyReview).mockReturnValueOnce(guard.promise);
  const a=new File(['A'],'a.pdf'),b=new File(['B'],'b.pdf');
  page.file.value=a;page.consent.value=true;
  const upload=page.upload();
  expect(requirePrivacyReview).toHaveBeenCalledWith('',[a],'',true);
  page.file.value=b;
  expect(page.consent.value).toBe(false);
  guard.resolve({});await upload;
  expect(api).not.toHaveBeenCalled();
}));

it.each(['success','failure'])('ignores a late %s after a newer file preview',outcome=>withPage(async page=>{
  const old=deferred<any>();
  vi.mocked(api).mockReturnValueOnce(old.promise).mockResolvedValueOnce({lines:[{text:second}]});
  page.file.value=new File(['A'],'a.pdf');page.consent.value=true;
  const a=page.upload();
  await vi.waitFor(()=>expect(api).toHaveBeenCalledTimes(1));
  const init=vi.mocked(api).mock.calls[0][1]!;
  expect(((init.body as FormData).get('file') as File).name).toBe('a.pdf');
  page.file.value=new File(['B'],'b.pdf');page.consent.value=true;
  await page.upload();
  expect(init.signal?.aborted).toBe(true);
  if(outcome==='success')old.resolve({lines:[{text:first}]});else old.reject(Error('stale'));
  await a;
  expect(page.text.value).toBe(second);
  expect(page.rows.value[0].source.title).toBe('课程乙');
  expect(page.error.value).toBe('');
}));

it.each(['text','cancel','semester','consent'])('invalidates file parsing on %s change',change=>withPage(async page=>{
  const pending=deferred<any>();
  vi.mocked(api).mockReturnValueOnce(pending.promise);
  page.file.value=new File(['A'],'a.pdf');page.consent.value=true;
  const upload=page.upload();
  await vi.waitFor(()=>expect(api).toHaveBeenCalledTimes(1));
  if(change==='text')page.text.value=second;
  if(change==='cancel')page.clearPreview();
  if(change==='semester')page.semesterEnd.value='2027-01-17';
  if(change==='consent')page.consent.value=false;
  expect(vi.mocked(api).mock.calls[0][1]?.signal?.aborted).toBe(true);
  pending.resolve({lines:[{text:first}]});await upload;
  expect(page.text.value).toBe(change==='text'?second:'');
  expect(page.rows.value).toHaveLength(0);
}));
