import {createApp, effectScope, ssrContextKey} from 'vue';
import {afterEach, expect, it, vi} from 'vitest';
import PlanSchedule from './PlanSchedule.vue';
import {api} from '../../core/http';

const account=vi.hoisted(()=>({signedIn:true,user:{id:'owner'}}));
vi.mock('../../stores/account',()=>({useAccountStore:()=>account}));
vi.mock('../cases/store',()=>({useCasesStore:()=>({})}));
vi.mock('../../core/http',()=>({api:vi.fn(),ApiError:Error}));

import {updateSegmentReminder} from '../../core/native/reminders';
vi.mock('../../core/native/reminders',()=>({androidReminders:true,isReminderEnabled:vi.fn(),saveReminder:vi.fn(),updateSegmentReminder:vi.fn()}));

const task={id:'task',status:'todo'};
function segments(){
  return ['a','b','c'].map(id=>({id,task_id:task.id,completed:false}));
}
function open(){
  const scope=effectScope(), app=createApp({});
  app.provide(ssrContextKey,{});
  const page=app.runWithContext(()=>scope.run(()=>(PlanSchedule as any).setup(
    {caseId:'case',tasks:[task]}, {expose:()=>{}})));
  return {scope,page};
}
afterEach(()=>{account.user.id='owner';vi.resetAllMocks()});

it('completes and reopens only the chosen segment, including after a fresh list read',async()=>{
  const saved=segments(),writes:boolean[]=[];
  vi.mocked(api).mockImplementation(async(path,init)=>{
    if(!init)return saved.map(row=>({...row}));
    expect(path).toBe('/api/v1/schedule/items/b/completion');
    expect(init.method).toBe('PUT');
    const {completed}=JSON.parse(String(init.body));
    writes.push(completed);
    saved[1].completed=completed;
    return {id:'b',completed};
  });
  const {scope,page}=open();
  try{
    await page.load();
    for(const desired of [true,false]){
      await page.toggleCompletion(page.items.value[1]);
      expect(page.items.value.map((row:any)=>row.completed)).toEqual([false,desired,false]);
      await page.load();
      expect(page.items.value).toEqual(saved);
      expect(task.status).toBe('todo');
    }
    expect(writes).toEqual([true,false]);
    expect(vi.mocked(updateSegmentReminder).mock.calls).toEqual([['owner','b',true],['owner','b',false]]);
  }finally{scope.stop()}
});

it('ignores duplicate taps, keeps the old value on error, and permits retry',async()=>{
  let fail!:(err:Error)=>void;
  const put=vi.fn()
    .mockImplementationOnce(()=>new Promise((_,reject)=>{fail=reject}))
    .mockResolvedValue({id:'b',completed:true});
  vi.mocked(api).mockImplementation(async(_path,init)=>init?put():segments());
  const {scope,page}=open();
  try{
    await page.load();
    const target=page.items.value[1];
    const pending=page.toggleCompletion(target);
    await page.toggleCompletion(target);
    expect(put).toHaveBeenCalledTimes(1);
    fail(new Error('连接失败'));
    await pending;
    expect(page.items.value).toEqual(segments());
    expect(page.error.value).toContain('连接失败');
    expect(updateSegmentReminder).not.toHaveBeenCalled();
    vi.mocked(updateSegmentReminder).mockResolvedValue('本机提醒同步失败');
    await page.toggleCompletion(target);
    expect(target.completed).toBe(true);
    expect(page.message.value).toContain('本机提醒同步失败');
    expect(page.error.value).toBe('');
  }finally{scope.stop()}
});

it('discards a late completion response after the account changes',async()=>{
  let finish!:(result:{id:string;completed:boolean})=>void;
  vi.mocked(api).mockImplementation(async(_path,init)=>init?new Promise(resolve=>{finish=resolve}):segments());
  const {scope,page}=open();
  try{
    await page.load();
    const pending=page.toggleCompletion(page.items.value[1]);
    account.user.id='other';
    await page.load();
    finish({id:'b',completed:true});
    await pending;
    expect(updateSegmentReminder).not.toHaveBeenCalled();
    expect(page.items.value).toEqual(segments());
  }finally{scope.stop()}
});
