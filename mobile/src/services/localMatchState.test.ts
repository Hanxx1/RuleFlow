import {describe,it,expect,vi} from 'vitest';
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
describe('RF-023 local profile read lifecycle',()=>{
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
