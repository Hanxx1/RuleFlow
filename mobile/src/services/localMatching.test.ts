import {describe,it,expect} from 'vitest';
import {matchLocal} from './localMatching';
import {emptyWorkspace,formAssertions} from './clientWorkspace';
const resources={rules:[{id:'r',label:'排名',ast:{op:'lte',field:'profile.rank_percent',value:20},evidence_ids:['block:notice']}],evidence:[{id:'block:notice',text:'排名前20%'}]};
describe('local matching',()=>{
 it('explains TRUE/FALSE with both sources',()=>{const w=emptyWorkspace('a');w.assertions=formAssertions({rank_percent:10});expect(matchLocal(resources,w,'c').relevance).toBe('TRUE');expect(matchLocal(resources,w,'c').rows[0].profileEvidence).toHaveLength(1);w.assertions=formAssertions({rank_percent:25});expect(matchLocal(resources,w,'c').relevance).toBe('FALSE')});
 it('never treats unconfirmed, expired, conflicted or unsupported facts as approval',()=>{const w=emptyWorkspace('a');expect(matchLocal(resources,w,'c').relevance).toBe('UNKNOWN');w.assertions=formAssertions({rank_percent:10});expect(matchLocal({...resources,evaluation:{unsupported_conditions:[{}]}},w,'c').relevance).toBe('UNKNOWN');w.assertions[0].confirmed=false;expect(matchLocal(resources,w,'c').relevance).toBe('UNKNOWN')});
 it('requires rule evidence and rejects executable AST',()=>{const w=emptyWorkspace('a');w.assertions=formAssertions({rank_percent:10});expect(matchLocal({...resources,evidence:[]},w,'c').relevance).toBe('UNKNOWN');expect(matchLocal({...resources,rules:[{...resources.rules[0],ast:{op:'eval',code:'anything'}}]},w,'c').relevance).toBe('UNKNOWN')});
 it('does not ask for an unused alternative when an OR condition is already true',()=>{
  const w=emptyWorkspace('a');w.assertions=formAssertions({student_type:'undergraduate'});
  const r={...resources,rules:[{...resources.rules[0],ast:{op:'or',args:[
   {op:'eq',field:'profile.student_type',value:'undergraduate'},
   {op:'lte',field:'profile.rank_percent',value:20},
  ]}}]};
  const result=matchLocal(r,w,'c');expect(result.relevance).toBe('TRUE');
  expect(result.rows[0].missing).toEqual([]);
 });
 it('does not treat missing rule evidence as a request for personal data',()=>{
  const result=matchLocal({...resources,evidence:[]},emptyWorkspace('a'),'c');
  expect(result.relevance).toBe('UNKNOWN');expect(result.rows[0].missing).toEqual([]);
  expect(result.reason).toBe('insufficient_evidence');
 });
 it.each([
  {op:'and',args:[{op:'or',args:[{op:'eq',field:'profile.student_type',value:'undergraduate'},{op:'lte',field:'profile.rank_percent',value:20}]},{op:'gte',field:'profile.team_size',value:3}]},
  {op:'or',args:[{op:'and',args:[{op:'eq',field:'profile.student_type',value:'graduate'},{op:'lte',field:'profile.rank_percent',value:20}]},{op:'gte',field:'profile.team_size',value:3}]},
  {op:'not',args:[{op:'and',args:[{op:'or',args:[{op:'eq',field:'profile.student_type',value:'undergraduate'},{op:'lte',field:'profile.rank_percent',value:20}]},{op:'gte',field:'profile.team_size',value:3}]}]},
 ])('asks only for unresolved nested branches ($op)',ast=>{
  const w=emptyWorkspace('a');w.assertions=formAssertions({student_type:'undergraduate'});
  const result=matchLocal({...resources,rules:[{...resources.rules[0],ast}]},w,'c');
  expect(result.relevance).toBe('UNKNOWN');expect(result.rows[0].missing).toEqual(['team_size']);
  expect(result.rows[0].factIssues).toEqual([{field:'team_size',reason:'missing'}]);
 });
 it('does not surface a conflicting rank from an already satisfied nested branch',()=>{
  const w=emptyWorkspace('a');w.assertions=[...formAssertions({student_type:'undergraduate',rank_percent:10}),...formAssertions({rank_percent:30})];
  const ast={op:'and',args:[{op:'or',args:[{op:'eq',field:'profile.student_type',value:'undergraduate'},{op:'lte',field:'profile.rank_percent',value:20}]},{op:'gte',field:'profile.team_size',value:3}]};
  const result=matchLocal({...resources,rules:[{...resources.rules[0],ast}]},w,'c');
  expect(result.rows[0].missing).toEqual(['team_size']);expect(result.conflicts).toEqual([]);
  expect(result.reason).toBe('missing_profile_fact');
 });
 it('retains all missing fields when both nested alternatives are unresolved',()=>{
  const ast={op:'and',args:[{op:'or',args:[{op:'eq',field:'profile.student_type',value:'undergraduate'},{op:'lte',field:'profile.rank_percent',value:20}]},{op:'gte',field:'profile.team_size',value:3}]};
  const result=matchLocal({...resources,rules:[{...resources.rules[0],ast}]},emptyWorkspace('a'),'c');
  expect(result.relevance).toBe('UNKNOWN');expect(result.rows[0].missing).toEqual(['student_type','rank_percent','team_size']);
 });
 it('does not display unrelated profile conflicts as a current requirement',()=>{
  const w=emptyWorkspace('a');w.assertions=[...formAssertions({rank_percent:10}),
   ...formAssertions({team_size:3}),...formAssertions({team_size:5})];
  const result=matchLocal(resources,w,'c');expect(result.relevance).toBe('TRUE');
  expect(result.conflicts).toEqual([]);expect(result.reason).toBe('supported_rules');
 });
 it.each(['missing','unconfirmed','expired','out_of_scope','conflict'] as const)('explains %s without treating it as FALSE',reason=>{
  const w=emptyWorkspace('a');
  if(reason!=='missing')w.assertions=formAssertions({rank_percent:10});
  if(reason==='unconfirmed')w.assertions[0].confirmed=false;
  if(reason==='expired')w.assertions[0].validUntil='2026-11-29';
  if(reason==='out_of_scope')w.assertions[0].scope='other-case';
  if(reason==='conflict')w.assertions.push(...formAssertions({rank_percent:30}));
  const result=matchLocal(resources,w,'c','2026-11-30');
  expect(result.relevance).toBe('UNKNOWN');expect(result.rows[0].factIssues).toEqual([{field:'rank_percent',reason}]);
 });
 it('accepts confirmed in-scope data through its last valid day without asking again',()=>{
  const w=emptyWorkspace('a');w.assertions=formAssertions({rank_percent:10},'c','2026-11-30');
  const result=matchLocal(resources,w,'c','2026-11-30');expect(result.relevance).toBe('TRUE');
  expect(result.rows[0].factIssues).toEqual([]);expect(result.rows[0].profileEvidence).toHaveLength(1);
 });
 it('ignores action triggers and preserves FALSE over another missing condition',()=>{
  const w=emptyWorkspace('a');w.assertions=formAssertions({rank_percent:30});
  const trigger={...resources.rules[0],id:'trigger',kind:'action_trigger',ast:{op:'exists',field:'profile.role'}};
  const result=matchLocal({...resources,rules:[...resources.rules,trigger]},w,'c');
  expect(result.relevance).toBe('FALSE');expect(result.rows).toHaveLength(1);expect(result.rows[0].missing).toEqual([]);
  const only=matchLocal({...resources,rules:[trigger]},w,'c');expect(only.relevance).toBe('UNKNOWN');
 });
 it('keeps unmodeled conditions UNKNOWN even with complete local facts',()=>{
  const w=emptyWorkspace('a');w.assertions=formAssertions({rank_percent:10});
  expect(matchLocal({...resources,evaluation:{unsupported_conditions:[{value:'认可目录未知'}]}},w,'c').relevance).toBe('UNKNOWN');
 });
});
