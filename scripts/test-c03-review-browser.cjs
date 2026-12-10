// U evidence only. All HTTP responses and identities in this suite are synthetic.
const assert=require('node:assert/strict');
const path=require('node:path');
const {mkdir,writeFile}=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.CANDIDATE_TEST_BASE||'http://127.0.0.1:5213';
const output=path.resolve(process.env.C03_EVIDENCE||'.runtime/c03-browser');
assert.equal(new URL(base).hostname,'127.0.0.1');
function sample(){return {id:'set',batch_id:'batch',analysis_version:1,batch_revision:2,snapshot_sha256:'a'.repeat(64),created_at:'2026-12-08',persisted:true,review_required:false,review_reasons:[],candidates:[1,2].map(n=>({id:'candidate'+n,decision_revision:0,decision:null,confirmation:null,candidate:{kind:'case',title:'合成候选'+n+'很长的校园通知事项标题'.repeat(4),summary:'合成候选完整摘要内容。'.repeat(35),course_id:null,eligibility:'UNKNOWN',source_refs:['ref-a','ref-b'],quoted_sources:[],review_reasons:[],references:[{source_ref:'ref-a',quote:'合成来源甲原文依据。'.repeat(25),source_id:'source-a',document_id:null,line_id:null},{source_ref:'ref-b',quote:'合成来源乙原文依据。',source_id:'source-b',document_id:'doc-b',line_id:'line-b'}]}}))}}
async function login(page,owner='synthetic-owner'){await page.evaluate(async owner=>{const {setSession}=await import('/src/core/http.ts');setSession('synthetic-access','');const {useAccountStore}=await import('/src/stores/account.ts');useAccountStore().user={id:owner,email:'synthetic@example.com'}},owner)}
(async()=>{
 await mkdir(output,{recursive:true});const browser=await chromium.launch({channel:'msedge',headless:true});const results=[];
 try{for(const width of [320,360,375,390,430]){
  const page=await browser.newPage({viewport:{width,height:844}});const errors=[],calls=[],receipts=new Map();let data=sample(),mode='ready',conflict=false,lost=false,missing=false;let delaySave=false;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),url=new URL(req.url()),method=req.method();const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type,authorization','access-control-allow-methods':'GET,PUT,POST,OPTIONS'};
   const reply=(value,status=200)=>route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(status===200?{data:value,request_id:'synthetic'}:{detail:value})});
   if(method==='OPTIONS')return route.fulfill({status:204,headers});calls.push({method,path:url.pathname});
   if(url.pathname==='/api/v1/cases')return reply([{id:'existing',title:'合成已有事项',status:'review'}]);
   if(url.pathname.endsWith('/review'))return reply({revision:3});
   if(url.pathname.endsWith('/candidate-sets/latest'))return reply(mode==='empty'?null:data);
   if(method==='GET'&&url.pathname.startsWith('/api/v1/notice-candidate-sets/'))return reply(data);
   if(method==='PUT'){
    const row=data.candidates.find(row=>url.pathname.includes('/'+row.id+'/')),body=req.postDataJSON();
    if(conflict){row.decision_revision++;return reply({code:'CANDIDATE_DECISION_STALE'},409)}
    if(delaySave)await new Promise(resolve=>setTimeout(resolve,200));assert.equal(body.expected_decision_revision,row.decision_revision);row.decision=body.decision;row.decision_revision++;
    return reply({candidate_id:row.id,decision_revision:row.decision_revision,decision:row.decision});
   }
   if(method==='POST'&&url.pathname.endsWith('/confirm')){
    const r=req.postDataJSON(),row=data.candidates.find(row=>url.pathname.includes('/'+row.id+'/'));
    const receipt={operation_key:r.operation_key,set_id:data.id,candidate_id:row.id,analysis_version:1,decision_revision:row.decision_revision,action:r.action,case_id:r.action==='ignore'?null:r.target_case_id||'created',evidence_map:r.source_refs.map(source_ref=>({source_ref,evidence_id:'evidence-'+source_ref})),review_revision:r.action==='ignore'?null:1,review_status:r.action==='ignore'?null:'needs_confirmation',confirmed_at:'2026-12-08T12:00:00Z'};
    if(receipts.has(r.operation_key))assert.deepEqual(receipts.get(r.operation_key).request,r);else receipts.set(r.operation_key,{request:r,receipt});
    if(lost){lost=false;return route.abort('failed')}row.confirmation={action:r.action,case_id:receipt.case_id};return reply(receipt);
   }
   if(url.pathname.includes('/notice-candidate-confirmations/')){if(missing)return reply({code:'CONFIRMATION_NOT_FOUND'},404);return reply(receipts.get(decodeURIComponent(url.pathname.split('/').pop())).receipt)}
   return reply({code:'SYNTHETIC_NOT_FOUND'},404);
  });
  await page.goto(base+'/imports/batch/review');await page.getByText('登录后核对候选').waitFor();assert.equal(calls.length,0);
  await login(page);await page.getByRole('button',{name:'展开核对详情'}).first().waitFor();
  assert.equal(await page.locator('.candidate-card').count(),2);assert.equal(await page.locator('input[type=radio]:checked').count(),0);
  assert.equal(await page.getByRole('button',{name:'展开核对详情'}).first().getAttribute('aria-expanded'),'false');
  await page.screenshot({path:path.join(output,`synthetic-collapsed-${width}.png`),fullPage:true});
  await page.getByRole('button',{name:'展开核对详情'}).first().click();const card=page.locator('.candidate-card').first();
  await card.getByLabel('事项标题',{exact:true}).fill('合成人工编辑标题');assert.equal(await card.getByText('未保存修改',{exact:true}).count(),1);
  await card.getByRole('radio',{name:'新建事项',exact:false}).check();delaySave=true;const save=card.getByRole('button',{name:'保存核对草稿',exact:true});await save.click();await page.getByRole('status').filter({hasText:'核对草稿已保存'}).waitFor();delaySave=false;
  assert.equal(calls.filter(c=>c.method==='PUT').length,1);
  // Route guard keeps draft and location after cancellation.
  await card.getByLabel('事项标题',{exact:true}).fill('冲突后保留');page.once('dialog',dialog=>dialog.dismiss());await page.getByRole('link',{name:'返回来源批次',exact:true}).last().click();assert.equal(new URL(page.url()).pathname,'/imports/batch/review');
  conflict=true;await save.click();await page.getByRole('alert').waitFor();assert.equal(await card.getByLabel('事项标题',{exact:true}).inputValue(),'冲突后保留');
  conflict=false;await page.getByRole('button',{name:'重新读取并核对',exact:true}).click();await page.getByText('已重新读取当前版本；原输入已保留，请核对后再保存。').waitFor();
  await save.click();await page.getByText('核对草稿已保存，尚未执行正式事项确认。').waitFor();
  await card.getByRole('button',{name:'前往正式确认'}).click();await page.getByRole('heading',{name:'正式确认此项',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'确认此项',exact:true}).isDisabled(),true);
  await page.getByRole('checkbox',{name:'我已核对标题、来源和处理方式，同意正式执行此项'}).check();lost=true;await page.getByRole('button',{name:'确认此项',exact:true}).click();await page.getByRole('heading',{name:'待核实的确认请求'}).waitFor();
  const original=[...receipts.keys()][0];missing=true;await page.getByRole('button',{name:'查询原回执',exact:true}).click();await page.getByText(/尚未查到成功回执/).waitFor();
  assert.equal(receipts.size,1);await page.getByRole('button',{name:'按原键重试确认',exact:true}).click();await page.getByText('已正式确认，核对草稿已锁定。').waitFor();assert.equal(receipts.size,1);assert.equal([...receipts.keys()][0],original);
  await page.screenshot({path:path.join(output,`synthetic-confirmed-${width}.png`),fullPage:true});
  await page.getByRole('button',{name:'返回候选核对',exact:false}).click();const second=page.locator('.candidate-card').nth(1);await second.getByRole('button',{name:'展开核对详情'}).click();
  await second.getByRole('radio',{name:'关联已有事项',exact:false}).check();await second.getByLabel('搜索已有事项').fill('合成');await second.getByRole('button',{name:'搜索已有事项',exact:true}).click();await second.getByLabel('关联到哪一事项').selectOption('existing');
  await second.getByRole('button',{name:'保存核对草稿',exact:true}).click();await page.getByText('核对草稿已保存，尚未执行正式事项确认。').waitFor();
  await page.screenshot({path:path.join(output,`synthetic-link-${width}.png`),fullPage:true});
  await second.getByRole('radio',{name:'暂不办理',exact:false}).check();await second.getByRole('button',{name:'保存核对草稿',exact:true}).click();await page.getByText('核对草稿已保存，尚未执行正式事项确认。').waitFor();
  await second.getByRole('button',{name:'前往正式确认'}).click();await page.getByRole('checkbox',{name:'我已核对标题、来源和处理方式，同意正式执行此项'}).check();await page.getByRole('button',{name:'正式忽略此项',exact:true}).click();await page.getByText('已正式忽略，核对草稿已锁定。').waitFor();
  await page.getByRole('button',{name:'返回候选核对',exact:false}).click();
  data.review_required=true;data.review_reasons=['CANDIDATE_SET_SUPERSEDED','CANDIDATE_SOURCE_STALE'];await page.getByRole('button',{name:'重新读取并核对'}).click();await page.getByText(/历史版本：/).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  mode='empty';await page.getByRole('button',{name:'手动读取最新版本'}).click();await page.getByText('此批次尚未保存候选',{exact:true}).waitFor();
  assert.equal(calls.some(c=>/preview|generate|tasks/.test(c.path)),false);assert.deepEqual(errors,[]);results.push({width,passed:true,synthetic:true,operationKeyReused:true});
  await page.close();
 }
 await writeFile(path.join(output,'results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
