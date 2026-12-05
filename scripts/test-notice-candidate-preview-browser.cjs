// Actual Vue panel and HTTP client; synthetic HTTP responses, no live model.
const assert=require('node:assert/strict');
const path=require('node:path');
const {mkdir}=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.NOTICE_TEST_BASE||'http://127.0.0.1:5197';
assert.equal(new URL(base).hostname,'127.0.0.1');
const fixture=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div><script type="module">
import {createApp,h,reactive} from '/node_modules/.vite/deps/vue.js';
import Panel from '/src/features/imports/CandidatePreviewPanel.vue';
import '/src/style.css';
const context=reactive({ownerId:'owner',batchId:'batch',revision:2,sources:[{id:'source',name:'合成通知',status:'ready'},{id:'failed',name:'失败来源',status:'failed'}]});
window.previewContext=context;
createApp({render:()=>h(Panel,context)}).mount('#app');
</script></html>`;
const result=()=>({batch_id:'batch',batch_revision:2,selected_source_ids:['source'],persisted:false,candidates:[{
  preview_id:'one',title:'合成奖学金申请',eligibility:'UNKNOWN',source_refs:[{source_id:'source',line_id:'line',document_id:'doc',quote:'请填写奖学金申请表。'}],
  analysis:{summary:'准备申请材料。',materials:[{title:'申请表'}],tasks:[{title:'填写申请表'}],questions:['核对报名资格']},dates:[],review_reasons:['USER_REVIEW_REQUIRED']} ]});
(async()=>{
  const output=path.resolve('.runtime/notice-preview-browser');await mkdir(output,{recursive:true});
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[],requests=[];
    let pending,mode='success';
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/__notice-preview',route=>route.fulfill({contentType:'text/html',body:fixture}));
    await page.route('**/api/v1/import-batches/batch/candidate-previews',async route=>{
      const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type,authorization'};
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
      requests.push(route.request().postDataJSON());
      if(mode==='pending')await new Promise(resolve=>{pending=resolve});
      const response=mode==='empty'?{...result(),candidates:[]}:result();
      await route.fulfill({contentType:'application/json',headers,body:JSON.stringify({data:response})}).catch(()=>{});
    });
    await page.goto(base+'/__notice-preview');
    const start=page.getByRole('button',{name:'开始多事项预览',exact:true});
    await start.waitFor();assert.equal(await start.isDisabled(),true);
    assert.equal(await page.getByLabel('失败来源',{exact:true}).count(),0);
    async function choose(){await page.getByLabel('合成通知',{exact:true}).check();await page.getByLabel(/我已核对所选来源/).check()}
    await choose();await start.click();
    await page.getByRole('heading',{name:'合成奖学金申请',exact:true}).waitFor();
    await page.getByText('查看本项来源与原句',{exact:true}).click();
    await page.getByText('请填写奖学金申请表。',{exact:true}).waitFor();
    assert.deepEqual(requests,[{expected_revision:2,source_ids:['source'],consent:true}]);
    assert.equal(await start.isDisabled(),true);
    for(const width of [320,390,1280]){
      await page.setViewportSize({width,height:844});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
    await page.setViewportSize({width:390,height:844});await page.screenshot({path:path.join(output,'preview-390.png'),fullPage:true});
    await page.getByRole('button',{name:'取消并清空预览',exact:true}).click();
    assert.equal(await page.getByRole('heading',{name:'合成奖学金申请',exact:true}).count(),0);
    mode='pending';await page.getByLabel(/我已核对所选来源/).check();await start.click();
    await page.getByText(/正在处理所选来源/).waitFor();
    await page.evaluate(()=>{window.previewContext.ownerId='other'});
    assert.equal(await page.getByLabel('合成通知',{exact:true}).isChecked(),false);
    pending?.();await page.waitForTimeout(100);
    assert.equal(await page.getByRole('heading',{name:'合成奖学金申请',exact:true}).count(),0);
    mode='empty';await choose();await start.click();
    await page.getByText('本次未识别出可办理事项，请核对原文。未创建任何事项或任务。',{exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS: explicit selection/consent, HTTP body, source quotes, cancel/account late-result isolation, empty result, 320/390/1280px; synthetic HTTP only');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
