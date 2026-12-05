import {describe,it,expect,vi,afterEach} from 'vitest';
import {effectScope,ref} from 'vue';
import {emptyWorkspace,formAssertions,type Workspace} from './clientWorkspace';
import {useLocalMatchState} from './localMatchState';
const resources={rules:[{id:'rank',label:'排名要求',ast:{op:'lte',field:'profile.rank_percent',value:20},evidence_ids:['block:notice']}],evidence:[{id:'block:notice',text:'专业排名前20%'}]};
const workspace=(owner='one',rank=10)=>({...emptyWorkspace(owner),assertions:formAssertions({rank_percent:rank}),revision:4});
function deferred(){let resolve!:(value:Workspace)=>void,reject!:(reason:unknown)=>void;const promise=new Promise<Workspace>((yes,no)=>{resolve=yes;reject=no});return {promise,resolve,reject}}
function setup(read=vi.fn(async(_owner:string)=>workspace())){
 const owner=ref('one'),caseId=ref('case-one'),scope=effectScope();
 const state=scope.run(()=>useLocalMatchState(()=>owner.value,()=>caseId.value,()=>resources,read))!;
 return {owner,caseId,state,read,stop:()=>scope.stop()};
}
const flush=async()=>{await Promise.resolve();await Promise.resolve()};
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers()});
describe('RF-023 local profile read lifecycle',()=>{
 it('uses one clock sample for the day and next midnight even if the clock crosses while scheduling',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-01T15:59:59Z'));
  const w=workspace();w.assertions[0].validUntil='2026-12-01';
  const s=setup(vi.fn(async()=>w));
  try{
   await s.state.refresh();
   const before=Date.parse('2026-12-01T15:59:59.999Z'),after=before+2;
   vi.spyOn(Date,'now').mockReturnValueOnce(before).mockReturnValueOnce(before).mockReturnValue(after);
   await s.state.refresh();
   // Both refresh start and scheduling see the old day; timer is only 1ms away.
   expect(s.state.relevance.value).toBe('TRUE');
   await vi.advanceTimersToNextTimerAsync();expect(s.state.relevance.value).toBe('UNKNOWN');
  }finally{s.stop()}
 });
 it.each(['success','failure'])('coalesces resume events during a %s read and never publishes its stale result',async outcome=>{
  const first=deferred(),second=deferred(),s=setup();
  s.read.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  try{
   const pending=s.state.refresh();s.state.resume();s.state.resume();s.state.resume();
   if(outcome==='success')first.resolve(workspace());else first.reject(Error('old failure'));
   await pending;await flush();
   expect(s.read).toHaveBeenCalledTimes(2);expect(s.state.loading.value).toBe(true);
   expect(s.state.relevance.value).toBe('UNKNOWN');expect(s.state.result.value.facts).toEqual({});
   expect(s.state.error.value).toBe('');
   second.resolve(workspace('one',30));await flush();
   expect(s.state.relevance.value).toBe('FALSE');expect(s.read).toHaveBeenCalledTimes(2);
  }finally{s.stop()}
 });
 it('expires cached facts at Shanghai midnight without another storage read',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-01T15:59:59Z'));
  const w=workspace();w.assertions[0].validUntil='2026-12-01';
  const s=setup(vi.fn(async()=>w));
  try{
   await s.state.refresh();expect(s.state.relevance.value).toBe('TRUE');
   await vi.advanceTimersByTimeAsync(999);expect(s.state.relevance.value).toBe('TRUE');
   await vi.advanceTimersByTimeAsync(1);expect(s.state.relevance.value).toBe('UNKNOWN');
   expect(s.state.result.value.rows[0].factIssues).toEqual([{field:'rank_percent',reason:'expired'}]);
   expect(s.read).toHaveBeenCalledTimes(1);
  }finally{s.stop()}
 });
 it('reevaluates the day on manual refresh even when the workspace contents are unchanged',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-01T15:59:59Z'));
  const w=workspace();w.assertions[0].validUntil='2026-12-01';
  const s=setup(vi.fn(async()=>w));
  try{
   await s.state.refresh();expect(s.state.relevance.value).toBe('TRUE');
   vi.setSystemTime(new Date('2026-12-02T08:00:00Z'));await s.state.refresh();
   expect(s.state.relevance.value).toBe('UNKNOWN');
   expect(s.state.result.value.rows[0].factIssues[0].reason).toBe('expired');
  }finally{s.stop()}
 });
 it('samples the actual day when a timer resumes after several days of suspension',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-01T15:59:59Z'));
  const w=workspace();w.assertions[0].validUntil='2026-12-02';
  const s=setup(vi.fn(async()=>w));
  try{
   await s.state.refresh();expect(s.state.relevance.value).toBe('TRUE');
   vi.setSystemTime(new Date('2026-12-05T05:00:00Z'));
   await vi.advanceTimersToNextTimerAsync();
   expect(s.state.relevance.value).toBe('UNKNOWN');
   expect(s.state.result.value.rows[0].factIssues[0].reason).toBe('expired');
   expect(s.read).toHaveBeenCalledTimes(1);expect(vi.getTimerCount()).toBe(1);
  }finally{s.stop()}
 });
 it('checks the completion date when a pending read crosses midnight',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-01T15:59:59Z'));
  const pending=deferred(),s=setup();s.read.mockReturnValueOnce(pending.promise);
  try{
   const refreshing=s.state.refresh();expect(s.state.relevance.value).toBe('UNKNOWN');
   vi.setSystemTime(new Date('2026-12-01T16:00:00Z'));
   const w=workspace();w.assertions[0].validUntil='2026-12-01';pending.resolve(w);await refreshing;
   expect(s.state.relevance.value).toBe('UNKNOWN');
   expect(s.state.result.value.rows[0].factIssues[0].reason).toBe('expired');
  }finally{s.stop()}
 });
 it('expires FALSE facts to UNKNOWN and keeps undated facts valid on later days',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-01T15:59:59Z'));
  const w=workspace('one',30);w.assertions[0].validUntil='2026-12-01';
  const s=setup(vi.fn(async()=>w));
  try{
   await s.state.refresh();expect(s.state.relevance.value).toBe('FALSE');
   await vi.advanceTimersByTimeAsync(1000);expect(s.state.relevance.value).toBe('UNKNOWN');
   s.read.mockResolvedValue(workspace());await s.state.refresh();
   await vi.advanceTimersByTimeAsync(86400000);expect(s.state.relevance.value).toBe('TRUE');
  }finally{s.stop()}
 });
 it('keeps only one day timer across refreshes and clears it on disposal',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-01T15:59:59Z'));
  const s=setup();await s.state.refresh();await s.state.refresh();expect(vi.getTimerCount()).toBe(1);
  s.stop();expect(vi.getTimerCount()).toBe(0);await vi.advanceTimersByTimeAsync(1000);
  await s.state.refresh();expect(vi.getTimerCount()).toBe(0);expect(s.read).toHaveBeenCalledTimes(2);
 });
 it('is pending before its first read and exposes no confirmed eligibility',()=>{
  const s=setup();expect(s.state.loading.value).toBe(true);expect(s.state.relevance.value).toBe('UNKNOWN');
  expect(s.read).not.toHaveBeenCalled();s.stop();
 });
 it('does not retain a TRUE result or report a completed read during refresh',async()=>{
  const s=setup();await s.state.refresh();expect(s.state.relevance.value).toBe('TRUE');
  const pending=deferred();s.read.mockReturnValueOnce(pending.promise);const refresh=s.state.refresh();
  expect(s.state.loading.value).toBe(true);expect(s.state.relevance.value).toBe('UNKNOWN');
  pending.resolve(workspace());await refresh;expect(s.state.result.value.rows[0].missing).toEqual([]);s.stop();
 });
 it('clears a failed read after a successful retry and does not expose raw errors',async()=>{
  const s=setup();s.read.mockRejectedValueOnce(Error('PRIVATE storage details'));await s.state.refresh();
  expect(s.state.error.value).toContain('暂时无法读取');expect(s.state.error.value).not.toContain('PRIVATE');
  expect(s.state.relevance.value).toBe('UNKNOWN');await s.state.refresh();
  expect(s.state.error.value).toBe('');expect(s.state.relevance.value).toBe('TRUE');s.stop();
 });
 it('ignores a late failure from a previous account',async()=>{
  const pending=deferred(),s=setup();s.read.mockReturnValueOnce(pending.promise);
  const first=s.state.refresh();s.read.mockResolvedValue(workspace('two',30));s.owner.value='two';await flush();
  pending.reject(Error('old-account-error'));await first;
  expect(s.state.error.value).toBe('');expect(s.state.result.value.facts.rank_percent).toBe(30);
  expect(s.state.relevance.value).toBe('FALSE');s.stop();
 });
 it('ignores a late success from a previous account or scope',async()=>{
  const pending=deferred(),s=setup();s.read.mockReturnValueOnce(pending.promise);const first=s.state.refresh();
  s.read.mockResolvedValue(workspace('one',30));s.caseId.value='case-two';await flush();
  pending.resolve(workspace('one',10));await first;expect(s.state.relevance.value).toBe('FALSE');s.stop();
 });
 it('does not accept a workspace belonging to another owner',async()=>{
  const s=setup();s.read.mockResolvedValue(workspace('other'));await s.state.refresh();
  expect(s.state.relevance.value).toBe('UNKNOWN');expect(s.state.error.value).not.toBe('');
  expect(s.state.result.value.facts).toEqual({});s.stop();
 });
 it('does not publish success or failure after component disposal',async()=>{
  const pending=deferred(),s=setup();s.read.mockReturnValueOnce(pending.promise);const first=s.state.refresh();
  s.stop();pending.resolve(workspace());await first;expect(s.state.result.value.facts).toEqual({});
  await s.state.refresh();expect(s.read).toHaveBeenCalledTimes(1);
 });
});
