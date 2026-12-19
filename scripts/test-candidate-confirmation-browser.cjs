// Real app route, Vue state and HTTP transport with synthetic server responses.
// Does not claim real-model or live-backend end-to-end acceptance.
const assert=require('node:assert/strict');
const path=require('node:path');
const {mkdir,writeFile}=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.CANDIDATE_TEST_BASE||'http://127.0.0.1:5207';
assert.equal(new URL(base).hostname,'127.0.0.1');
function sample(action='create_case'){
 return {id:'set-'+action,batch_id:'batch',analysis_version:1,batch_revision:2,snapshot_sha256:'a'.repeat(64),
 created_at:'2026-12-04',persisted:true,review_required:false,review_reasons:[],candidates:[{
 id:'candidate-'+action,decision_revision:1,confirmation:null,
 decision:{action,title:'合成奖学金事项',source_refs:action==='ignore'?[]:['src:one'],target_case_id:action==='link_case'?'existing':null},
 candidate:{kind:'case',title:'合成奖学金事项',summary:'核对后准备材料',course_id:null,eligibility:'UNKNOWN',
 source_refs:['src:one'],review_reasons:[],quoted_sources:[{source_ref:'src:one',quote:'请填写申请表。'}],
 references:[{source_ref:'src:one',quote:'请填写申请表。',source_id:'source',document_id:'doc',line_id:'line'}]}}]};
}
async function login(page){await page.evaluate(async()=>{
 const {setSession}=await import('/src/core/http.ts');setSession('synthetic-access','');
 const {useAccountStore}=await import('/src/stores/account.ts');useAccountStore().user={id:'synthetic-owner',email:'synthetic@example.com'};
})}
(async()=>{
 const output=path.resolve('.runtime/candidate-confirmation-browser');await mkdir(output,{recursive:true});
 const browser=await chromium.launch({channel:'msedge',headless:true}),results=[];
 try{for(const width of [320,390,1280]){
  const page=await browser.newPage({viewport:{width,height:950}}),errors=[],posts=[];
  let data=sample(),lost=true,lookupMissing=true,reviewReads=0;
  const receipts=new Map();page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/v1/**',async route=>{
   const request=route.request(),url=new URL(request.url()),method=request.method();
   const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type,authorization',
    'access-control-allow-methods':'GET,PUT,POST,OPTIONS','cache-control':'no-store'};
   const reply=(value,status=200)=>route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(value)});
   if(method==='OPTIONS')return route.fulfill({status:204,headers});
   let value;
   if(url.pathname==='/api/v1/cases')value=[{id:'existing',title:'已有合成事项',status:'review'}];
   else if(url.pathname.endsWith('/candidate-sets/latest'))value=data;
   else if(url.pathname==='/api/v1/cases/existing/reviews'){reviewReads++;value={case_id:'existing',revision:3};}
   else if(url.pathname.includes('/notice-candidate-confirmations/')){
    if(lookupMissing){lookupMissing=false;return reply({detail:{code:'CONFIRMATION_NOT_FOUND'}},404)}
    value=receipts.get(decodeURIComponent(url.pathname.split('/').pop()));
   }else if(method==='POST'&&url.pathname.endsWith('/confirm')){
    const body=request.postDataJSON();posts.push(body);
    assert.equal(body.consent,true);assert.equal(body.expected_decision_revision,1);
    assert.equal(body.expected_analysis_version,1);assert.equal(body.expected_batch_revision,2);
    assert.equal(body.expected_snapshot_sha256,'a'.repeat(64));
    const row=data.candidates[0];
    if(body.action==='link_case'){assert.equal(body.target_case_id,'existing');assert.equal(body.expected_target_review_revision,3)}
    value=receipts.get(body.operation_key)||{operation_key:body.operation_key,set_id:data.id,candidate_id:row.id,
     analysis_version:1,decision_revision:1,action:body.action,case_id:body.action==='ignore'?null:body.target_case_id||'new-case',
     evidence_map:body.source_refs.map(source_ref=>({source_ref,evidence_id:'block:one'})),
     review_revision:body.action==='ignore'?null:1,review_status:body.action==='ignore'?null:'needs_confirmation',confirmed_at:'2026-12-04T08:00:00Z'};
    receipts.set(body.operation_key,value);row.confirmation={action:value.action,case_id:value.case_id};
    if(lost){lost=false;return route.abort('failed')}
   }else return reply({},404);
   return reply({data:value,request_id:'synthetic'});
  });
  await page.goto(base+'/imports/batch/review');await login(page);await page.getByRole('button',{name:'展开核对详情'}).click();await page.getByRole('button',{name:'前往正式确认'}).click();
  const consent=page.getByLabel('我已核对标题、来源和处理方式，同意正式执行此项',{exact:true});
  const confirm=page.getByRole('button',{name:'确认此项',exact:true});
  await consent.waitFor();assert.equal(await confirm.isDisabled(),true);assert.equal(posts.length,0);

  await consent.check();await confirm.click();await page.getByText('待核实的确认请求',{exact:true}).waitFor();
  assert.equal(posts.length,1);assert.equal(await page.getByRole('button',{name:'确认此项',exact:true}).isDisabled(),true);
  await page.screenshot({path:path.join(output,`unknown-${width}.png`),fullPage:true});
  await page.reload();await login(page);await page.getByRole('button',{name:'查询原回执',exact:true}).waitFor();
  assert.equal(posts.length,1);
  await page.getByRole('button',{name:'查询原回执',exact:true}).click();
  await page.getByText(/尚未查到成功回执/).waitFor();assert.equal(posts.length,1);
  await page.getByRole('button',{name:'按原键重试确认',exact:true}).click();
  await page.getByRole('link',{name:'继续核对事项行动',exact:true}).waitFor();
  assert.equal(posts.length,2);assert.deepEqual(posts[0],posts[1]);
  assert.equal(await page.getByRole('button',{name:'查询原回执',exact:true}).count(),0);
  assert.equal(await page.getByRole('link',{name:'继续核对事项行动',exact:true}).getAttribute('href'),'/cases/new-case/analysis');
  for(const action of ['ignore','link_case']){
   data=sample(action);await page.reload();await login(page);await page.getByRole('button',{name:'展开核对详情'}).click();await page.getByRole('button',{name:'前往正式确认'}).click();await consent.waitFor();

   await consent.check();await page.getByRole('button',{name:action==='ignore'?'正式忽略此项':'确认此项',exact:true}).click();
   await page.getByText(action==='ignore'?'已正式忽略此候选。':'事项已确认；请打开事项继续核对日期与行动，随后才会生成任务。',{exact:true}).waitFor();
   await page.getByRole('button',{name:'返回候选核对',exact:false}).click();assert.equal(await page.getByLabel('事项标题',{exact:true}).isDisabled(),true);
  }
  assert.equal(reviewReads,1);assert.equal(posts.length,4);assert.deepEqual(posts[2].source_refs,[]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.screenshot({path:path.join(output,`confirmed-${width}.png`),fullPage:true});
  await page.evaluate(async()=>{const {useAccountStore}=await import('/src/stores/account.ts');useAccountStore().user=null;const {clearSession}=await import('/src/core/http.ts');clearSession()});
  await page.getByText('请先登录当前账户，再读取候选。').waitFor();
  assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).filter(key=>key.startsWith('campusweave:candidate-confirmation:')).length),0);
  assert.deepEqual(errors,[]);results.push({width,passed:true,posts:posts.length,reviewReads});await page.close();
 }}finally{await browser.close()}
 await writeFile(path.join(output,'results.json'),JSON.stringify(results,null,2));console.log('PASS candidate confirmation and recovery browser checks',JSON.stringify(results));
})().catch(error=>{console.error(error);process.exitCode=1});
