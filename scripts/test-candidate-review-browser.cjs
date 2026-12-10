// Actual app route, Vue panel and HTTP transport with synthetic HTTP responses.
// No live account, model, migration or business execution is claimed.
const assert=require('node:assert/strict');
const path=require('node:path');
const {mkdir,writeFile}=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.CANDIDATE_TEST_BASE||'http://127.0.0.1:5201';
assert.equal(new URL(base).hostname,'127.0.0.1');
const sample=()=>({id:'set',batch_id:'batch',analysis_version:1,batch_revision:2,snapshot_sha256:'a'.repeat(64),
 created_at:'2026-12-03',persisted:true,review_required:false,review_reasons:[],candidates:[{
 id:'candidate',decision_revision:0,decision:null,confirmation:null,candidate:{kind:'case',title:'合成奖学金申请',
 summary:'核对后准备材料',course_id:null,eligibility:'UNKNOWN',source_refs:['src:one'],review_reasons:[],
 quoted_sources:[{source_ref:'src:one',quote:'请填写申请表。'}],references:[{source_ref:'src:one',quote:'请填写申请表。',source_id:'source',document_id:'doc',line_id:'line'}]}}]});
(async()=>{
 const output=path.resolve('.runtime/candidate-review-browser');await mkdir(output,{recursive:true});
 const browser=await chromium.launch({channel:'msedge',headless:true});const results=[];
 try{
  for(const width of [320,390,1280]){
   const page=await browser.newPage({viewport:{width,height:900}}),errors=[],calls=[];
   let mode='ready',data=sample();
   page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/api/v1/**',async route=>{
    const request=route.request(),url=new URL(request.url());
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type,authorization','access-control-allow-methods':'GET,PUT,OPTIONS','cache-control':'no-store'};
    if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
    calls.push([request.method(),url.pathname]);
    let result;
    if(url.pathname==='/api/v1/cases')result=[{id:'existing',title:'已有合成事项',status:'review'}];
    else if(url.pathname==='/api/v1/notice-candidate-sets/set')result=data;
    else if(url.pathname.endsWith('/candidate-sets/latest'))result=mode==='unsaved'?null:mode==='empty'?{...data,candidates:[]}:data;
    else if(request.method()==='PUT'&&url.pathname.endsWith('/decision')){
     const body=request.postDataJSON();
     if(mode==='conflict'){
      data.candidates[0].decision_revision++;
      return route.fulfill({status:409,headers,contentType:'application/json',body:JSON.stringify({detail:{code:'CANDIDATE_DECISION_STALE'}})});
     }
     assert.equal(body.expected_decision_revision,data.candidates[0].decision_revision);
     data.candidates[0].decision_revision++;data.candidates[0].decision=body.decision;
     result={candidate_id:'candidate',decision_revision:data.candidates[0].decision_revision,decision:body.decision};
    }else return route.fulfill({status:404,headers,contentType:'application/json',body:'{}'});
    return route.fulfill({headers,contentType:'application/json',body:JSON.stringify({data:result,request_id:'synthetic'})});
   });
   await page.goto(base+'/imports/batch/review');
   await page.getByText('请先登录当前账户，再读取候选。').waitFor();
   await page.evaluate(async()=>{
    const {setSession}=await import('/src/core/http.ts');setSession('synthetic-access','');
    const {useAccountStore}=await import('/src/stores/account.ts');useAccountStore().user={id:'synthetic-owner',email:'synthetic@example.com'};
   });
   await page.getByRole('button',{name:'展开核对详情',exact:true}).click();
   await page.getByRole('radio',{name:'新建事项',exact:false}).check();
   const title=page.getByLabel('事项标题',{exact:true});await title.waitFor();
   const save=page.getByRole('button',{name:'保存核对草稿',exact:true});
   await page.waitForFunction(()=>!document.querySelector('fieldset')?.disabled);
   await title.fill('人工核对标题');await save.click();await page.getByText('核对草稿已保存，尚未执行正式事项确认。').waitFor();
   await page.reload();
   await page.evaluate(async()=>{const {setSession}=await import('/src/core/http.ts');setSession('synthetic-access','');const {useAccountStore}=await import('/src/stores/account.ts');useAccountStore().user={id:'synthetic-owner',email:'synthetic@example.com'}});
   await page.getByRole('button',{name:'展开核对详情',exact:true}).click();await title.waitFor();assert.equal(await title.inputValue(),'人工核对标题');
   await page.waitForFunction(()=>!document.querySelector('fieldset')?.disabled);
   mode='conflict';await title.fill('冲突后保留的输入');await save.click();await page.getByRole('alert').waitFor();
   assert.equal(await title.inputValue(),'冲突后保留的输入');assert.equal(await save.isDisabled(),true);
   mode='ready';await page.getByRole('button',{name:'重新读取并核对',exact:true}).click();
   await page.getByText('已重新读取当前版本；原输入已保留，请核对后再保存。').waitFor();
   assert.equal(await title.inputValue(),'冲突后保留的输入');
   await page.screenshot({path:path.join(output,`review-${width}.png`),fullPage:true});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
   mode='empty';await page.getByRole('button',{name:'手动读取最新版本',exact:true}).click();await page.getByText('最新分析没有可办理候选，不回退显示旧版本。').waitFor();
   mode='unsaved';await page.getByRole('button',{name:'手动读取最新版本',exact:true}).click();await page.getByText('此批次尚未保存候选').waitFor();
   mode='ready';data.candidates[0].confirmation={action:'ignore',case_id:null};
   await page.getByRole('button',{name:'重新读取并核对',exact:true}).click();await page.getByRole('button',{name:'展开核对详情',exact:true}).click();await page.getByText('已正式忽略，核对草稿不可再修改。').waitFor();
   assert.equal(await title.isDisabled(),true);
   assert.equal(calls.filter(([method])=>method==='POST').length,0);
   assert.deepEqual(errors,[]);results.push({width,passed:true,requests:calls.length});await page.close();
  }
  await writeFile(path.join(output,'results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results));
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
