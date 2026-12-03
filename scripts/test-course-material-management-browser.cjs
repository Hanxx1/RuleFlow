// Synthetic adapter integration; does not claim a live HTTP backend.
const assert=require('node:assert/strict');
const path=require('node:path');
const {mkdir}=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base=process.env.COURSE_TEST_BASE || 'http://127.0.0.1:5187';
assert.equal(new URL(base).hostname,'127.0.0.1');
const output=path.resolve(process.argv[2] || '.runtime/course-material-management');
const fixture=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:16px sans-serif;margin:16px}button{padding:10px}*{box-sizing:border-box}</style><p>课程资料合成联调样例</p><div id="app"></div><script type="module">
import {createApp,h,reactive} from '/node_modules/.vite/deps/vue.js';
import Panel from '/src/features/courses/CourseMaterialsPanel.vue';
import {createSampleCourseMaterialClient} from '/src/features/courses/courseMaterialClient.ts';
const context=reactive({ownerId:'sample',courseId:'sample-current',revision:0,enabled:true,unavailable:false,readOnly:false});
const client=createSampleCourseMaterialClient('sample');
window.materialCheck={context,client};
createApp({render:()=>h(Panel,{...context,reader:client,client:context.readOnly?undefined:client})}).mount('#app');
</script></html>`;
(async()=>{
 await mkdir(output,{recursive:true});
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try {
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/__course-material-management',route=>route.fulfill({contentType:'text/html',body:fixture}));
  await page.goto(base+'/__course-material-management');
  await page.getByText('课程项目手册',{exact:true}).waitFor();
  await page.getByText('暂未完成核验，待核对',{exact:true}).waitFor();
  assert.equal(await page.getByRole('heading',{name:'课程资料',exact:true}).count(),1);
  await page.getByLabel('选择资料').selectOption('seminar');
  await page.getByRole('button',{name:'关联到本课',exact:true}).click();
  await page.locator('li').filter({has:page.getByText('研讨课提纲',{exact:true})}).waitFor();
  await page.getByLabel('在本课程资料中检索').fill('讨论');
  await page.getByRole('button',{name:'检索',exact:true}).click();
  await page.getByRole('list',{name:'课程资料检索结果'}).getByText('研讨课提纲',{exact:true}).waitFor();
  for(const width of [320,390,1280]){
   await page.setViewportSize({width,height:844});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:path.join(output,'materials-composed-390.png'),fullPage:true});
  const guide=page.locator('li').filter({has:page.getByText('课程项目手册',{exact:true})});
  await guide.getByRole('button',{name:'解除关联',exact:true}).click();
  await guide.getByText('解除本课关联后，共享原件及其他课程关联仍保留。').waitFor();
  await guide.getByRole('button',{name:'取消',exact:true}).click();
  await guide.getByRole('button',{name:'解除关联',exact:true}).click();
  await guide.getByRole('button',{name:'确认解除',exact:true}).click();
  await guide.waitFor({state:'detached'});
  assert.equal(await page.getByRole('list',{name:'课程资料检索结果'}).count(),0);
  assert.equal(await page.evaluate(async()=> (await window.materialCheck.client.available('sample')).some(x=>x.documentId==='guide')),true);
  await page.evaluate(()=>window.materialCheck.context.courseId='sample-previous');
  await page.getByText('课程项目手册',{exact:true}).waitFor();
  await page.evaluate(()=>window.materialCheck.context.readOnly=true);
  await page.getByRole('button',{name:'解除关联',exact:true}).first().waitFor({state:'detached'});
  await page.getByLabel('在本课程资料中检索').fill('项目');
  await page.getByRole('button',{name:'检索',exact:true}).click();
  await page.getByRole('list',{name:'课程资料检索结果'}).waitFor();
  await page.evaluate(()=>window.materialCheck.context.ownerId='offline');
  await page.getByText('登录并接入课程资料服务后可查询；当前未查询资料。').waitFor();
  assert.equal(await page.getByText('课程项目手册',{exact:true}).count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS: composed reader, link/search/unlink/cancel, other-course and original retention, read-only fallback, logout, 320/390/1280px');
 } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
