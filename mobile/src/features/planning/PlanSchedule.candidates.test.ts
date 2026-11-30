import {createApp,effectScope,ssrContextKey} from 'vue';
import {expect,it,vi} from 'vitest';
import PlanSchedule from './PlanSchedule.vue';
import {api} from '../../core/http';

vi.mock('../../core/http',()=>({api:vi.fn(),ApiError:Error}));
vi.mock('../../stores/account',()=>({useAccountStore:()=>({signedIn:true,user:{id:'owner'}})}));
const cases=vi.hoisted(()=>({
  selected:{id:'first',relevance:'TRUE'},
  items:[{id:'first',relevance:'TRUE'},{id:'second',relevance:'TRUE'}]
}));
vi.mock('../cases/store',()=>({useCasesStore:()=>cases}));
vi.mock('../../services/clientWorkspace',()=>({loadWorkspace:async()=>({revision:3,courses:[]})}));

it('selects across cases, compares returned candidates and confirms only the chosen draft',async()=>{
  let page:any;
  const bodies:any[]=[];
  const plans=[{draft_id:'one'},{draft_id:'two'}];
  const commits:string[]=[];
  vi.mocked(api).mockImplementation(async(path,init)=>{
    if(path.endsWith('/plan'))return {ordered_tasks:[{id:'b',status:'todo'}]};
    if(path.endsWith('/candidates')){
      bodies.push(JSON.parse(String(init?.body)));
      return {candidates:plans,unscheduled:[]};
    }
    if(path.endsWith('/commit'))commits.push(path);
    return [];
  });
  const scope=effectScope();
  const app=createApp({});
  app.provide(ssrContextKey,{});
  app.runWithContext(()=>scope.run(()=>{
    page=(PlanSchedule as any).setup({caseId:'first',tasks:[{id:'a',status:'todo'}]},{expose:()=>{}});
  }));
  await page.makePreview();
  expect(bodies).toHaveLength(0);
  page.extraCase.value='second';
  await page.addCaseTasks();
  expect(page.availableTasks.value.map((t:any)=>t.id)).toEqual(['a','b']);
  page.selectedIds.value=['a'];
  await page.makePreview();
  expect(page.preview.value.draft_id).toBe('one');
  page.selectedIds.value=['a','b'];
  expect(page.candidates.value).toEqual([]);
  await page.makePreview();
  expect(bodies.map(b=>b.task_ids)).toEqual([['a'],['a','b']]);
  expect(bodies[1].case_id).toBeUndefined();
  cases.selected.relevance='FALSE';
  page.selectedIds.value=['b'];
  await page.makePreview();
  expect(bodies[bodies.length-1].task_ids).toEqual(['b']);
  for(const selected of [['a'],['a','b']]){
    page.selectedIds.value=selected;
    await page.makePreview();
    expect(page.error.value).toContain('本机资料与资格条件不符');
    expect(bodies).toHaveLength(3);
  }
  cases.selected.relevance='TRUE';
  cases.items[1].relevance='FALSE';
  page.selectedIds.value=['b'];
  await page.makePreview();
  expect(page.error.value).toContain('本机资料与资格条件不符');
  expect(bodies).toHaveLength(3);
  cases.items[1].relevance='TRUE';
  await page.makePreview();
  expect(commits).toEqual([]);
  page.preview.value=page.candidates.value[1];
  vi.stubGlobal('window',{confirm:()=>true});
  try{await page.confirmDraft()}finally{vi.unstubAllGlobals()}
  scope.stop();
  expect(commits).toEqual(['/api/v1/schedule/drafts/two/commit']);
  expect(page.candidates.value).toEqual([]);
});


it('saves the edited candidate revision and uses it for confirmation',async()=>{
  const segment={task_id:'a',segment_index:1,starts_at:'2030-01-01T00:00:00Z'};
  const plan={draft_id:'old',revision:1,suggestions:[segment]};
  const updated={...plan,draft_id:'new',revision:2,suggestions:[{...segment,fixed:true}]};
  const writes:any[]=[];
  vi.mocked(api).mockImplementation(async(path,init)=>{
    if(path.endsWith('/candidates'))return {candidates:[plan],unscheduled:[]};
    if(init?.body)writes.push([path,JSON.parse(String(init.body))]);
    return path.endsWith('/revisions')?updated:[];
  });
  const app=createApp({}),scope=effectScope();
  app.provide(ssrContextKey,{});
  const page:any=app.runWithContext(()=>scope.run(()=>(PlanSchedule as any).setup(
    {caseId:'first',tasks:[{id:'a',status:'todo'}]},{expose:()=>{}})));
  try{
    page.selectedIds.value=['a'];
    await page.makePreview();
    page.openSegment(segment);
    page.segmentEdit.value.fixed=true;
    await page.saveSegment();
    expect(writes[0]).toEqual(['/api/v1/schedule/drafts/old/revisions',
      {revision:1,calendar_revision:3,task_id:'a',segment_index:1,starts_at:'2030-01-01T00:00:00.000Z',fixed:true}]);
    expect(page.preview.value).toEqual(updated);
    expect(page.segmentEdit.value).toBeNull();
    vi.stubGlobal('window',{confirm:()=>true});
    await page.confirmDraft();
    expect(writes[1]).toEqual(['/api/v1/schedule/drafts/new/commit',{consent:true,calendar_revision:3,revision:2}]);
  }finally{scope.stop();vi.unstubAllGlobals()}
});


it('keeps the active preview on recalculation failure and confirms the recalculated revision',async()=>{
  const old={draft_id:'edited',revision:2,calendar_revision:3};
  const next={draft_id:'rebuilt',revision:3,calendar_revision:3,
    recalculation:{fixed_segments:1,fixed_minutes:30,changed_segments:2}};
  const writes:any[]=[];
  let reject=true;
  vi.mocked(api).mockImplementation(async(path,init)=>{
    if(path.endsWith('/candidates'))return {candidates:[old],unscheduled:[]};
    if(init?.body)writes.push([path,JSON.parse(String(init.body))]);
    if(path.endsWith('/recalculate')){
      if(reject)throw Error('可用时段不足');
      return next;
    }
    return [];
  });
  const app=createApp({}),scope=effectScope();
  app.provide(ssrContextKey,{});
  const page:any=app.runWithContext(()=>scope.run(()=>(PlanSchedule as any).setup(
    {caseId:'first',tasks:[{id:'a',status:'todo'}]},{expose:()=>{}})));
  try{
    page.selectedIds.value=['a'];
    await page.makePreview();
    await page.recalculate();
    expect(page.preview.value).toEqual(old);
    expect(page.error.value).toContain('可用时段不足');
    reject=false;
    await page.recalculate();
    expect(writes[1]).toEqual(['/api/v1/schedule/drafts/edited/recalculate',{revision:2,calendar_revision:3}]);
    expect(page.preview.value).toEqual(next);
    expect(page.message.value).toContain('1 个固定片段（30 分钟）');
    vi.stubGlobal('window',{confirm:()=>true});
    await page.confirmDraft();
    expect(writes[2]).toEqual(['/api/v1/schedule/drafts/rebuilt/commit',{consent:true,revision:3,calendar_revision:3}]);
  }finally{scope.stop();vi.unstubAllGlobals()}
});


it('compares task and segment numbers across reordered revisions; cancel never commits',async()=>{
  function segment(id:string,index:number,start:string,end:string,fixed=false){
    return {task_id:id,title:'准备材料',segment_index:index,segment_count:2,
      starts_at:'2030-01-01T'+start+'Z',ends_at:'2030-01-01T'+end+'Z',fixed,evidence_ids:['e-'+id]};
  }
  const pin=segment('a',1,'01:00','01:30',true);
  const moved=segment('a',2,'03:00','03:30');
  const removed=segment('b',1,'04:00','04:30');
  const added=segment('c',1,'06:00','06:30');
  const old={draft_id:'old',revision:1,suggestions:[pin,moved,removed]};
  const other={...old,draft_id:'other'};
  const next={draft_id:'new',revision:2,suggestions:[added,pin,segment('a',2,'05:00','05:30')],
    unscheduled:[{task_id:'b',reason:'no_available_slot'}],recalculation:{fixed_segments:1,fixed_minutes:30,changed_segments:2}};
  const paths:string[]=[];
  vi.mocked(api).mockImplementation(async(path)=>{
    paths.push(path);
    if(path.endsWith('/candidates'))return {candidates:[old,other],unscheduled:[]};
    if(path.endsWith('/recalculate'))return next;
    return [];
  });
  const app=createApp({}),scope=effectScope();
  app.provide(ssrContextKey,{});
  const page:any=app.runWithContext(()=>scope.run(()=>(PlanSchedule as any).setup(
    {caseId:'first',tasks:[{id:'a',status:'todo'}]},{expose:()=>{}})));
  const confirm=vi.fn(()=>false);
  vi.stubGlobal('window',{confirm});
  try{
    page.selectedIds.value=['a'];
    await page.makePreview();
    await page.recalculate();
    expect(page.comparison.value.revision).toBe(1);
    expect(page.comparison.value.removed).toEqual([removed]);
    expect(page.previousTime(next.suggestions[2])).toBe(page.segmentRange(moved));
    expect(page.previousTime(pin)).toBe('');
    expect(page.comparison.value.previousByKey.has(page.segmentKey(added))).toBe(false);
    page.preview.value=other;
    expect(page.comparison.value).toBeNull();
    page.preview.value=next;
    await page.confirmDraft();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('1 项未排入'));
    page.clearCandidates();
    expect(page.preview.value).toBeNull();
    expect(page.comparison.value).toBeNull();
    expect(page.message.value).toBe('');
    expect(paths.some(path=>path.endsWith('/commit'))).toBe(false);
  }finally{scope.stop();vi.unstubAllGlobals()}
});

it('blocks stale calendar confirmation and recovers with a fresh preview',async()=>{
  let revision=2;
  const commits:string[]=[];
  vi.mocked(api).mockImplementation(async(path)=>{
    if(path.endsWith('/candidates'))return {candidates:[{draft_id:'v'+revision,calendar_revision:revision}],unscheduled:[]};
    if(path.endsWith('/commit'))commits.push(path);
    return [];
  });
  const scope=effectScope(),app=createApp({});
  app.provide(ssrContextKey,{});
  const page:any=app.runWithContext(()=>scope.run(()=>(PlanSchedule as any).setup(
    {caseId:'first',tasks:[{id:'a',status:'todo'}]},{expose:()=>{}})));
  vi.stubGlobal('window',{confirm:()=>true});
  try{
    page.selectedIds.value=['a'];
    await page.makePreview();
    await page.confirmDraft();
    expect(page.draftExpired.value).toBe(true);
    expect(commits).toEqual([]);
    revision=3;
    await page.makePreview();
    expect(page.draftExpired.value).toBe(false);
    await page.confirmDraft();
    expect(commits).toEqual(['/api/v1/schedule/drafts/v3/commit']);
  }finally{scope.stop();vi.unstubAllGlobals()}
});
