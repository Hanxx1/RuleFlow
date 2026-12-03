// Compare actual frontend aggregation with the backend on identical resolved
// valid facts and grounded rules. No database, account, model or network used.
const path=require('node:path');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const {createServer}=require(path.join(root,'mobile/node_modules/vite'));
const rule=(id,ast,kind='eligibility')=>({id,label:id,kind,ast,evidence_ids:['block:notice']});
const rank={op:'lte',field:'profile.rank_percent',value:20};
const identity={op:'eq',field:'profile.student_type',value:'undergraduate'};
const cases=[
 {name:'no rules',rules:[],facts:{}},
 {name:'missing rank',rules:[rule('rank',rank)],facts:{}},
 {name:'eligible rank',rules:[rule('rank',rank)],facts:{rank_percent:10}},
 {name:'ineligible rank',rules:[rule('rank',rank)],facts:{rank_percent:30}},
 {name:'OR satisfied without other fact',rules:[rule('or',{op:'or',args:[identity,rank]})],facts:{student_type:'undergraduate'}},
 {name:'OR unresolved',rules:[rule('or',{op:'or',args:[identity,rank]})],facts:{student_type:'graduate'}},
 {name:'AND unresolved',rules:[rule('and',{op:'and',args:[identity,rank]})],facts:{student_type:'undergraduate'}},
 {name:'hard FALSE dominates UNKNOWN',rules:[rule('rank',rank),rule('identity',identity)],facts:{rank_percent:30}},
 {name:'action trigger excluded',rules:[rule('rank',rank),rule('optional',{op:'exists',field:'profile.role'},'action_trigger')],facts:{rank_percent:10}},
 {name:'only action trigger',rules:[rule('optional',{op:'exists',field:'profile.role'},'action_trigger')],facts:{role:'student'}},
 {name:'NOT unknown',rules:[rule('not',{op:'not',args:[identity]})],facts:{}},
 {name:'NOT false',rules:[rule('not',{op:'not',args:[identity]})],facts:{student_type:'undergraduate'}},
];
(async()=>{
 const vite=await createServer({root:path.join(root,'mobile'),server:{middlewareMode:true},appType:'custom'});
 try{
  const {matchLocal}=await vite.ssrLoadModule('/src/services/localMatching.ts');
  const {emptyWorkspace,formAssertions}=await vite.ssrLoadModule('/src/services/clientWorkspace.ts');
  const rows=cases.map(test=>{const workspace=emptyWorkspace('synthetic');workspace.assertions=formAssertions(test.facts);
   const actual=matchLocal({rules:test.rules,evidence:[{id:'block:notice',text:'合成条件'}]},workspace,'synthetic-case','2026-11-30');
   return {...test,facts:actual.facts,actual:actual.relevance};});
  const code="import json,sys;sys.path.insert(0,sys.argv[1]);from app.services.relevance import evaluate_rules;rows=json.load(sys.stdin);print(json.dumps([evaluate_rules(row['rules'],row['facts'])['relevance'] for row in rows]))";
  const result=spawnSync(process.env.RULEFLOW_TEST_PYTHON||'python',['-X','utf8','-c',code,path.join(root,'server')],
   {input:JSON.stringify(rows),encoding:'utf8',timeout:30000});
  if(result.error)throw result.error;
  assert.equal(result.status,0,result.stderr);const expected=JSON.parse(result.stdout);
  rows.forEach((test,index)=>assert.equal(test.actual,expected[index],test.name));
  console.log('PASS RF-023: '+rows.length+' frontend/backend cases agree on identical resolved facts and grounded rules');
 }finally{await vite.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
