// Synthetic HTTP regression only. Does not create real candidates or receipts.
const assert=require('node:assert/strict');
const path=require('node:path');
const {mkdir,writeFile}=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.CANDIDATE_TEST_BASE||'http://127.0.0.1:5213';
assert.equal(new URL(base).hostname,'127.0.0.1');
const output=path.resolve(process.env.C03_EVIDENCE||'.runtime/c03-f01');
function sample(){return {id:'set',batch_id:'batch',analysis_version:1,batch_revision:2,snapshot_sha256:'a'.repeat(64),created_at:'2026-12-08',persisted:true,review_required:false,review_reasons:[],candidates:[{id:'candidate',decision_revision:1,decision:{action:'create_case',title:'服务端已保存标题',source_refs:['ref'],target_case_id:null},confirmation:null,candidate:{kind:'case',title:'合成原始标题',summary:'合成原始候选内容。',course_id:null,eligibility:'UNKNOWN',source_refs:['ref'],quoted_sources:[{source_ref:'ref',quote:'合成原文依据'}],review_reasons:[],references:[{source_ref:'ref',quote:'合成原文依据',source_id:'synthetic-source',document_id:null,line_id:null}]}}]}}
(async()=>{
 await mkdir(output,{recursive:true});const browser=await chromium.launch({channel:'msedge',headless:true}),results=[];
 try{for(const width of [320,360,375,390,430])for(const action of ['create_case','link_case','ignore']){
  const page=await browser.newPage({viewport:{width,height:844}}),errors=[],calls=[];let data=sample();page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/v1/**',async route=>{
   const req=route.request(),url=new URL(req.url());const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type,authorization','access-control-allow-methods':'GET,OPTIONS'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});calls.push({method:req.method(),path:url.pathname});
   let value;
   if(url.pathname==='/api/v1/cases')value=[{id:'local-target',title:'合成本地选用目标',status:'review'},{id:'remote-target',title:'合成远端正式目标',status:'review'}];
   else if(url.pathname.endsWith('/candidate-sets/latest')||url.pathname==='/api/v1/notice-candidate-sets/set')value=data;
   else return route.fulfill({status:404,headers,contentType:'application/json',body:'{}'});
   return route.fulfill({headers,contentType:'application/json',body:JSON.stringify({data:value,request_id:'synthetic-f01'})});
  });
  await page.goto(base+'/imports/batch/review');await page.getByText('登录后核对候选').waitFor();
  await page.evaluate(async()=>{const {setSession}=await import('/src/core/http.ts');setSession('synthetic-access','');const {useAccountStore}=await import('/src/stores/account.ts');useAccountStore().user={id:'synthetic-owner',email:'synthetic@example.com'}});
  await page.getByRole('button',{name:'展开核对详情'}).click();const card=page.locator('.candidate-card');
  await card.getByLabel('事项标题',{exact:true}).fill('未保存的本地标题');await card.getByRole('radio',{name:'关联已有事项',exact:false}).check();await card.getByLabel('关联到哪一事项').selectOption('local-target');
  data.candidates[0].decision={action,title:'服务端已保存标题',source_refs:action==='ignore'?[]:['ref'],target_case_id:action==='link_case'?'remote-target':null};
  data.candidates[0].confirmation={action,case_id:action==='ignore'?null:'remote-target'};
  await page.getByRole('button',{name:'重新读取并核对',exact:true}).click();const retained=page.getByRole('region',{name:'保留的未保存输入'});await retained.waitFor();
  assert.equal(await card.getByRole('heading',{level:2}).innerText(),'服务端已保存标题');assert.equal(await card.getByLabel('事项标题',{exact:true}).inputValue(),'服务端已保存标题');assert.equal(await card.getByLabel('事项标题',{exact:true}).isDisabled(),true);
  await retained.getByRole('heading',{name:'未保存的本地标题',exact:true}).waitFor();await retained.getByText('未执行的关联目标标识：local-target',{exact:true}).waitFor();
  await page.getByRole('button',{name:'重新读取并核对',exact:true}).click();assert.equal(await retained.locator('.retained-input').count(),1);
  let prompted=false;page.once('dialog',async dialog=>{prompted=true;await dialog.dismiss()});await page.getByRole('link',{name:'返回来源批次',exact:true}).last().click();assert.equal(prompted,true);assert.equal(new URL(page.url()).pathname,'/imports/batch/review');
  page.once('dialog',dialog=>dialog.dismiss());await retained.getByRole('button',{name:'放弃这份未保存输入',exact:true}).click();assert.equal(await retained.count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(action==='link_case')await page.screenshot({path:path.join(output,`synthetic-f01-retained-${width}.png`),fullPage:true});
  page.once('dialog',dialog=>dialog.accept());await retained.getByRole('button',{name:'放弃这份未保存输入',exact:true}).click();await retained.waitFor({state:'detached'});
  let extraDialog=false;page.on('dialog',async dialog=>{extraDialog=true;await dialog.dismiss()});await page.getByRole('link',{name:'返回来源批次',exact:true}).last().click();await page.waitForURL('**/sources');assert.equal(extraDialog,false);
  assert.equal(calls.some(call=>call.method!=='GET'),false);assert.deepEqual(errors,[]);results.push({width,action,passed:true,synthetic:true,localInputRetained:true,serverTitleUsed:true,leaveCancel:true,discardCancel:true,explicitDiscard:true,noBusinessWrites:true});await page.close();
 }
 await writeFile(path.join(output,'results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results));
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
