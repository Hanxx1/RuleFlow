import {beforeEach,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({value:'[]',permission:'granted',queue:new Map<number,Date>()}));
vi.mock('@capacitor/core',()=>({Capacitor:{getPlatform:()=>'android'}}));
vi.mock('@capacitor/preferences',()=>({Preferences:{
  get:async()=>({value:state.value}),set:async({value}:{value:string})=>{state.value=value}
}}));
vi.mock('@capacitor/local-notifications',()=>({LocalNotifications:{
  checkPermissions:async()=>({display:state.permission}),
  requestPermissions:async()=>({display:'denied'}),
  cancel:async({notifications}:any)=>{for(const n of notifications)state.queue.delete(n.id)},
  schedule:async({notifications}:any)=>{for(const n of notifications)state.queue.set(n.id,n.schedule.at)}
}}));
vi.mock('../http',()=>({api:vi.fn()}));
import {api} from '../http';
import {updateSegmentReminder,saveReminder,updateTaskReminders,reconcileReminders,isReminderEnabled} from './reminders';
const future=(minutes:number)=>new Date(Date.now()+minutes*60000).toISOString();
beforeEach(()=>{state.value='[]';state.permission='granted';state.queue.clear();vi.resetAllMocks()});
it('replaces old times, preserves opted-in state on skip, and cancels idempotently',async()=>{
  const item={id:'s',task_id:'task',starts_at:future(5)};
  await saveReminder('owner',item,true);
  item.starts_at=future(20);
  await saveReminder('owner',item,true);
  expect([...state.queue.values()].map(v=>v.toISOString())).toEqual([item.starts_at]);
  await updateTaskReminders('owner','task','skipped');
  expect(state.queue.size).toBe(0);
  expect(await isReminderEnabled('owner','s')).toBe(true);
  vi.mocked(api).mockResolvedValue([item]);
  await updateTaskReminders('owner','task','todo');
  expect(state.queue.size).toBe(1);
  await saveReminder('owner',item,false);
  await saveReminder('owner',item,false);
  expect(state.queue.size).toBe(0);
});
it('reports denied permission and keeps the selection for a later authorized restore',async()=>{
  state.permission='prompt';
  const item={id:'s',starts_at:future(10)};
  expect(await saveReminder('owner',item,true)).toContain('通知权限未开启');
  expect(state.queue.size).toBe(0);
  state.permission='granted';
  vi.mocked(api).mockResolvedValue([item]);
  await reconcileReminders('owner');
  expect(state.queue.size).toBe(1);
});
it('restores only live future reminders for the authenticated owner',async()=>{
  const live={id:'live',starts_at:future(10)};
  for(const id of ['live','gone','past'])await saveReminder('a',{...live,id},true);
  await reconcileReminders('','a');
  await saveReminder('b',live,true);
  vi.mocked(api).mockResolvedValue([live,{id:'past',starts_at:future(-10)}]);
  await reconcileReminders('a','b');
  expect(state.queue.size).toBe(1);
  expect(await isReminderEnabled('a','gone')).toBe(false);
});

it('completes and undoes only the selected alarm across siblings and accounts',async()=>{
  const item={task_id:'task',starts_at:future(10)};
  for (const id of ['first','middle','last']) await saveReminder('a',{...item,id},true);
  await saveReminder('b',{...item,id:'middle'},true);
  const untouched=[1,3,4].map(id=>state.queue.get(id));
  for (const completed of [true,true,false,false]) {
    await updateSegmentReminder('a','middle',completed);
    expect(state.queue.has(2)).toBe(!completed);
    for (const [index,id] of [1,3,4].entries()) expect(state.queue.get(id)).toBe(untouched[index]);
  }
  await saveReminder('a',{...item,id:'middle'},false);
  await updateSegmentReminder('a','middle',false);
  expect(state.queue.has(2)).toBe(false);
});

it('reconciles legacy preferences and rechecks server completion on task restore',async()=>{
  const items=['first','middle','last'].map(id=>({id,task_id:'task',case_id:'case',starts_at:future(10)}));
  for (const item of items) await saveReminder('a',item,true);
  const live=items.map(item=>({...item,completed:item.id==='middle'}));
  vi.mocked(api).mockResolvedValueOnce(live).mockResolvedValueOnce({ordered_tasks:[{id:'task',status:'todo'}]});
  await reconcileReminders('a');
  expect([...state.queue.keys()].sort()).toEqual([1,3]);
  expect(await isReminderEnabled('a','middle')).toBe(true);
  await updateTaskReminders('a','task','done');
  await updateSegmentReminder('a','first',false);
  expect(state.queue.size).toBe(0);
  live[2].completed=true;
  vi.mocked(api).mockResolvedValue(live);
  await updateTaskReminders('a','task','todo');
  expect([...state.queue.keys()]).toEqual([1]);
});

it('retains persisted completion across a refresh missing the field and gates undo by permission and time',async()=>{
  const item={id:'s',starts_at:future(10)};
  await saveReminder('a',item,true);
  await updateSegmentReminder('a','s',true);
  vi.mocked(api).mockResolvedValue([item]);
  await reconcileReminders('a');
  expect(state.queue.size).toBe(0);
  state.permission='denied';
  expect(await updateSegmentReminder('a','s',false)).toContain('通知权限');
  expect(state.queue.size).toBe(0);
  state.permission='granted';
  await saveReminder('a',{...item,completed:true,starts_at:future(-1)},true);
  await updateSegmentReminder('a','s',false);
  expect(state.queue.size).toBe(0);
});
it('cancels a completed segment before an earlier sibling plan lookup fails',async()=>{
  const active={id:'active',starts_at:future(12),task_id:'task',case_id:'case'};
  const completed={...active,id:'completed'};
  await saveReminder('owner',active,true);
  await saveReminder('owner',completed,true);
  vi.mocked(api).mockResolvedValueOnce([active,{...completed,completed:true}])
    .mockRejectedValueOnce(new Error('plan unavailable'));
  expect(await reconcileReminders('owner')).toContain('同步失败');
  expect([...state.queue.keys()]).toEqual([1]);
  expect(await isReminderEnabled('owner','completed')).toBe(true);
  expect(JSON.parse(state.value)[1].item.completed).toBe(true);
});
