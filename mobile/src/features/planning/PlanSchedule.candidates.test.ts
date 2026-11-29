import {createApp,effectScope,ssrContextKey} from 'vue';
import {expect,it,vi} from 'vitest';
import PlanSchedule from './PlanSchedule.vue';
import {api} from '../../core/http';

vi.mock('../../core/http',()=>({api:vi.fn(),ApiError:Error}));
vi.mock('../../stores/account',()=>({useAccountStore:()=>({signedIn:true,user:{id:'owner'}})}));
vi.mock('../cases/store',()=>({useCasesStore:()=>({items:[]})}));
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
  expect(commits).toEqual([]);
  page.preview.value=page.candidates.value[1];
  vi.stubGlobal('window',{confirm:()=>true});
  try{await page.confirmDraft()}finally{vi.unstubAllGlobals()}
  scope.stop();
  expect(commits).toEqual(['/api/v1/schedule/drafts/two/commit']);
  expect(page.candidates.value).toEqual([]);
});
