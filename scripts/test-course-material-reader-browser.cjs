// Local consumer integration only: synthetic injected client, no backend/API claim.
const assert = require('node:assert/strict');
const path = require('node:path');
const {mkdir} = require('node:fs/promises');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.COURSE_TEST_BASE || 'http://127.0.0.1:5187';
assert.equal(new URL(base).hostname, '127.0.0.1');
const output = path.resolve(process.argv[2] || '.runtime/course-material-reader');

const fixture = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:16px sans-serif;margin:16px}button{padding:10px}*{box-sizing:border-box}</style><div id="app"></div><script type="module">
import {createApp,h,reactive} from '/node_modules/.vite/deps/vue.js';
import Panel from '/src/features/courses/CourseMaterialReadPanel.vue';
const context=reactive({ownerId:'owner-one',courseId:'fall',revision:1,enabled:true,unavailable:false});
const calls=[];let mode='ready';let release;let extra=false;let invalidStatus='document_changed';
const data=()=>[{documentId:'shared',title:'合成课程资料',status:'valid'},
  {documentId:'denied',title:'PRIVATE TITLE',excerpt:'PRIVATE BODY',status:'unauthorized'},
  {documentId:'changed',title:'已改版资料',status:'document_changed'},
  ...(extra?[{documentId:'other',title:'其他有效资料',status:'valid'}]:[])];
const client={async list(owner,course){calls.push(['list',owner,course]);if(mode==='failure')throw Error('PRIVATE ERROR');return data();},
 async search(owner,course,query){calls.push(['search',owner,course,query]);if(mode==='pending')return new Promise(resolve=>release=resolve);
 if(mode==='revoked')return [{documentId:'shared',title:'REVOKED TITLE',status:'unauthorized',excerpt:'REVOKED BODY',evidence:'REVOKED EVIDENCE'}];
 if(mode==='invalid')return [{documentId:'shared',title:'合成课程资料',status:invalidStatus,excerpt:'INVALID RESPONSE BODY',evidence:'INVALID RESPONSE EVIDENCE'}];
 if(mode==='other')return [{documentId:'other',title:'其他有效命中',status:'valid',excerpt:'其他资料正文',evidence:'其他资料第1行'}];
 return mode==='empty'?[]:[{documentId:'shared',title:'合成检索命中',status:'valid',excerpt:'合成评分文字',evidence:'合成讲义第2行'}];}};
window.materialCheck={context,calls,setMode(value){mode=value},setExtra(value){extra=value},
 setInvalidStatus(value){invalidStatus=value;mode='invalid'},
 release(){release?.([{documentId:'shared',title:'OLD ACCOUNT',status:'valid'}])},
 releaseInvalid(){release?.([{documentId:'shared',title:'OLD INVALIDATION',status:'document_changed'}])}};
createApp({render:()=>h(Panel,{...context,reader:client})}).mount('#app');
</script></html>`;

(async()=>{
  await mkdir(output,{recursive:true});
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR:',e.message)});
    page.on('response',response=>{if(response.status()>=400)console.error('HTTP:',response.status(),response.url())});
    page.on('console',message=>{if(message.type()==='error')console.error('CONSOLE:',message.text())});
    await page.route('**/__course-material-reader',route=>route.fulfill({contentType:'text/html',body:fixture}));
    await page.goto(base+'/__course-material-reader');
    try {await page.getByText('合成课程资料',{exact:true}).waitFor({timeout:10000})}
    catch(error){console.error('BODY:',await page.locator('body').innerText());console.error('CALLS:',await page.evaluate(()=>window.materialCheck?.calls));throw error}
    assert.ok(!(await page.locator('body').innerText()).includes('PRIVATE'));
    await page.getByLabel('在本课程资料中检索').fill('评分');
    await page.getByRole('button',{name:'检索',exact:true}).click();
    await page.getByText('合成检索命中',{exact:true}).waitFor();
    await page.getByText('来源文字（正式依据待核对）：合成讲义第2行',{exact:true}).waitFor();
    for(const width of [320,390,1280]){
      await page.setViewportSize({width,height:844});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
    await page.setViewportSize({width:390,height:844});
    await page.screenshot({path:path.join(output,'materials-390.png'),fullPage:true});
    const invalidLabels={document_changed:'资料已更新，待核对',original_missing:'原件缺失，待核对',
      index_missing:'索引缺失，待核对',index_version_unknown:'索引版本未知，待核对',pending_offline:'离线，待核对'};
    for(const [status,label] of Object.entries(invalidLabels)){
      await page.evaluate(()=>{window.materialCheck.setExtra(true);window.materialCheck.setMode('ready')});
      await page.getByRole('button',{name:'刷新资料',exact:true}).click();
      await page.getByText('其他有效资料',{exact:true}).waitFor();
      await page.getByLabel('在本课程资料中检索').fill('失效前查询');
      await page.getByRole('button',{name:'检索',exact:true}).click();
      await page.getByText('合成评分文字',{exact:true}).waitFor();
      await page.evaluate(value=>window.materialCheck.setInvalidStatus(value),status);
      await page.getByRole('button',{name:'检索',exact:true}).click();
      const shared=page.locator('.material-reader ul').first().locator('li').filter({hasText:'合成课程资料'});
      await shared.getByText(label,{exact:true}).waitFor();
      assert.equal(await page.getByText('当前版本已核验',{exact:true}).count(),1);
      assert.equal(await page.getByText('合成评分文字',{exact:true}).count(),0);
      assert.equal(await page.getByText('合成检索命中',{exact:true}).count(),0);
      assert.ok(!(await page.locator('body').innerText()).includes('INVALID RESPONSE'));
      assert.equal(await page.getByRole('button',{name:'检索',exact:true}).isEnabled(),true);
      if(status==='original_missing')await page.screenshot({path:path.join(output,'materials-invalid-390.png'),fullPage:true});
      await page.evaluate(()=>window.materialCheck.setMode('other'));
      await page.getByRole('button',{name:'检索',exact:true}).click();
      await page.getByText('其他有效命中',{exact:true}).waitFor();
    }
    // The last verified document becoming invalid disables search; stale
    // invalidations after a course change cannot alter the new course list.
    await page.evaluate(()=>{window.materialCheck.setExtra(false);window.materialCheck.setMode('ready')});
    await page.getByRole('button',{name:'刷新资料',exact:true}).click();
    await page.getByText('合成课程资料',{exact:true}).waitFor();
    await page.getByLabel('在本课程资料中检索').fill('缺失检查');
    await page.evaluate(()=>window.materialCheck.setInvalidStatus('original_missing'));
    await page.getByRole('button',{name:'检索',exact:true}).click();
    await page.getByText('原件缺失，待核对',{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'检索',exact:true}).isEnabled(),false);
    await page.evaluate(()=>window.materialCheck.setMode('ready'));
    await page.getByRole('button',{name:'刷新资料',exact:true}).click();
    await page.getByText('当前版本已核验',{exact:true}).waitFor();
    await page.getByLabel('在本课程资料中检索').fill('旧课程请求');
    await page.evaluate(()=>window.materialCheck.setMode('pending'));
    await page.getByRole('button',{name:'检索',exact:true}).click();
    await page.getByText('正在检索…',{exact:true}).waitFor();
    await page.evaluate(()=>{window.materialCheck.setMode('ready');window.materialCheck.context.courseId='spring'});
    await page.getByText('当前版本已核验',{exact:true}).waitFor();
    await page.evaluate(()=>window.materialCheck.releaseInvalid());
    assert.equal(await page.getByText('当前版本已核验',{exact:true}).count(),1);
    assert.ok(!(await page.locator('body').innerText()).includes('OLD INVALIDATION'));
    await page.getByLabel('在本课程资料中检索').fill('评分');
    await page.evaluate(()=>window.materialCheck.setMode('empty'));
    await page.getByRole('button',{name:'检索',exact:true}).click();
    await page.getByText('本次检索无匹配结果，不能据此判断没有相关要求。',{exact:true}).waitFor();
    await page.evaluate(()=>window.materialCheck.setMode('pending'));
    await page.getByRole('button',{name:'检索',exact:true}).click();
    await page.getByText('正在检索…',{exact:true}).waitFor();
    await page.evaluate(()=>{window.materialCheck.context.ownerId='owner-two';});
    await page.getByText('合成课程资料',{exact:true}).waitFor();
    await page.evaluate(()=>window.materialCheck.release());
    assert.ok(!(await page.locator('body').innerText()).includes('OLD ACCOUNT'));
    assert.equal(await page.getByLabel('在本课程资料中检索').inputValue(),'');
    await page.evaluate(()=>{window.materialCheck.context.unavailable=true});
    await page.getByText('课程记录已变化或正在读取，请先核对最新课程记录。',{exact:true}).waitFor();
    assert.equal(await page.getByText('合成课程资料',{exact:true}).count(),0);
    await page.evaluate(()=>{window.materialCheck.setMode('failure');window.materialCheck.context.unavailable=false});
    await page.getByRole('alert').waitFor();
    assert.ok(!(await page.locator('body').innerText()).includes('PRIVATE ERROR'));
    await page.evaluate(()=>window.materialCheck.setMode('ready'));
    await page.getByRole('button',{name:'刷新资料',exact:true}).click();
    await page.getByText('合成课程资料',{exact:true}).waitFor();
    await page.getByLabel('在本课程资料中检索').fill('撤权核验');
    await page.evaluate(()=>window.materialCheck.setMode('revoked'));
    await page.getByRole('button',{name:'检索',exact:true}).click();
    await page.getByRole('alert').waitFor();
    assert.equal(await page.getByText('合成课程资料',{exact:true}).count(),0);
    assert.equal(await page.getByText('当前版本已核验',{exact:true}).count(),0);
    assert.equal(await page.getByText('无权读取',{exact:true}).count(),2);
    assert.ok(!(await page.locator('body').innerText()).includes('REVOKED'));
    await page.evaluate(()=>{window.materialCheck.context.ownerId='offline'});
    await page.getByText('登录并接入课程资料服务后可查询；当前未查询资料。',{exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS: list/search, five invalidation states and old-hit eviction, other/last valid document controls, late course invalidation, revoked-title eviction, empty/error/retry, account/stale isolation, 320/390/1280px; synthetic client only');
  } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
