// Real local matching/profile pages and IndexedDB; synthetic notice, no server.
const assert=require('node:assert/strict');
const path=require('node:path');
const {mkdir}=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.RF023_TEST_BASE||'http://127.0.0.1:5188';
assert.equal(new URL(base).hostname,'127.0.0.1');
const output=path.resolve('.runtime/rf023-browser');
const fixture=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:16px sans-serif;margin:12px}input,select{max-width:100%}button{padding:8px}*{box-sizing:border-box}</style><div id="app"></div><script type="module">
import {createApp,h,reactive} from '/node_modules/.vite/deps/vue.js';
import {createPinia} from '/node_modules/.vite/deps/pinia.js';
import {createRouter,createMemoryHistory,RouterView,RouterLink} from '/node_modules/.vite/deps/vue-router.js';
import Panel from '/src/components/LocalMatchPanel.vue';
import Profile from '/src/views/ClientProfileView.vue';
import Relevance from '/src/views/RelevanceView.vue';
import App from '/src/App.vue';
import {useCasesStore} from '/src/features/cases/store.ts';
import {emptyWorkspace,loadWorkspace,saveWorkspace,formAssertions,indexedWorkspace} from '/src/services/clientWorkspace.ts';
import {useAccountStore} from '/src/stores/account.ts';
const data=reactive({caseId:'case-one',compact:true,resources:{rules:[{id:'rank',label:'排名要求',ast:{op:'lte',field:'profile.rank_percent',value:20},evidence_ids:['block:notice']}],evidence:[{id:'block:notice',text:'专业排名前20%'}]}});
const pinia=createPinia();
const evaluated=[];
const router=createRouter({history:createMemoryHistory(),routes:[{path:'/',component:{render:()=>h(Panel,{...data,onEvaluated:value=>evaluated.push(value)})}},{path:'/profile',component:Profile},{path:'/relevance/:id',component:Relevance}]});
const originalRead=indexedWorkspace.read.bind(indexedWorkspace);let release;
const cases=useCasesStore(pinia);let releaseCase,delayedCase='';
cases.publicBundle=async id=>{
 const bundle={id,notice:{id,title:id==='demo-public-one'?'第一事项':'第二事项'},rules:[{id:'rank',label:'排名要求',ast:{op:'lte',field:'profile.rank_percent',value:id==='demo-public-one'?20:5},evidence_ids:['block:notice']}],blocks:[{id:'block:notice',text:'排名要求'}],tasks:{nodes:[]},materials:[],facts:[]};
 if(id===delayedCase){delayedCase='';await new Promise(resolve=>{releaseCase=resolve})}return bundle;
};
window.rf023={data,evaluated,async setFacts(facts,scope='',validUntil=null){const owner=useAccountStore(pinia).user?.id||'offline';const current=await loadWorkspace(owner);await saveWorkspace({...current,assertions:formAssertions(facts,scope,validUntil)});},
 async silentFacts(facts){const owner=useAccountStore(pinia).user?.id||'offline';const current=await originalRead(owner);await indexedWorkspace.write(owner,{...current,revision:current.revision+1,assertions:formAssertions(facts)});},
 async clear(){await indexedWorkspace.remove('offline');window.dispatchEvent(new Event('zhishi-client-changed'));},
 account(id){useAccountStore(pinia).user=id?{id,email:'synthetic@example.invalid'}:null;},
 fail(){indexedWorkspace.read=async()=>{throw Error('PRIVATE STORAGE ERROR')};window.dispatchEvent(new Event('zhishi-client-changed'));},
 recover(){indexedWorkspace.read=originalRead;},
 delay(){indexedWorkspace.read=owner=>{const snapshot=originalRead(owner);return new Promise(resolve=>{release=async()=>resolve(await snapshot)})};window.dispatchEvent(new Event('zhishi-client-changed'));},
 release(){indexedWorkspace.read=originalRead;return release?.();},
 routeCase(id,delay=false){if(delay)delayedCase=id;return router.push('/relevance/'+id)},
 switchCaseOwner(id){delayedCase=String(router.currentRoute.value.params.id);useAccountStore(pinia).user={id,email:'synthetic@example.invalid'};},
 releaseCase(){releaseCase?.();}};
await router.push('/');await router.isReady();
createApp({render:()=>h('main',[h(RouterLink,{to:'/'},()=> '返回资格核对'),h(App)])}).use(pinia).use(router).mount('#app');
</script></html>`;
(async()=>{
 await mkdir(output,{recursive:true});const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[],requests=[];
  page.on('pageerror',error=>{errors.push(error.message);console.error('PAGE ERROR:',error.message)});
  page.on('response',response=>{if(response.status()>=400)console.error('HTTP:',response.status(),response.url())});
  page.on('request',request=>{if(request.url().includes('/api/'))requests.push(request.url())});
  // Use the same optimized module URLs as Vite's transformed application;
  // two Pinia URL identities would create different injection symbols.
  const modules=await Promise.all(['/src/components/LocalMatchPanel.vue','/src/stores/account.ts','/src/views/ClientProfileView.vue']
   .map(async target=>(await fetch(base+target)).text()));
  const html=fixture.replace(/\/node_modules\/\.vite\/deps\/(vue|pinia|vue-router)\.js/g,
   (module,name)=>{const url=modules.join('\n').match(new RegExp('/node_modules/\\.vite/deps/'+name+'\\.js\\?v=[a-z0-9]+'));
    assert.ok(url,'missing transformed dependency '+name);return url[0]});
  await page.route('**/__rf023-check',route=>route.fulfill({contentType:'text/html',body:html}));
  await page.goto(base+'/__rf023-check');
  const panel=page.getByRole('region',{name:'本机资料关联判断'});
  async function expand(){await panel.locator('details').waitFor();if(!await panel.locator('details').evaluate(element=>element.open))await page.getByText('查看判断依据与资料',{exact:true}).click()}
  // section uses aria-label and is exposed as a region by the browser.
  try{await panel.getByText('待核对资料：排名百分比',{exact:true}).waitFor({timeout:10000})}
  catch(error){console.error('BODY:',await page.locator('body').innerText());throw error}
  await page.getByText('查看判断依据与资料',{exact:true}).click();
  await panel.getByText('排名百分比：尚未记录',{exact:true}).waitFor();
  await page.getByRole('link',{name:'查看修改本机资料'}).click();
  await page.getByLabel('排名百分比',{exact:true}).fill('10');
  await page.getByRole('button',{name:'保存画像',exact:true}).click();
  await page.getByText('个人画像已保存在本机，匹配将读取这份资料。',{exact:true}).waitFor();
  await page.getByRole('link',{name:'返回资格核对',exact:true}).click();
  await panel.locator('.status-badge').filter({hasText:'相关'}).waitFor();
  assert.equal(await panel.getByText('待核对资料：排名百分比',{exact:true}).count(),0);
  await page.evaluate(()=>window.rf023.delay());
  await panel.getByText('正在读取本机资料，读取完成后再核对条件。',{exact:true}).waitFor();
  assert.equal(await panel.getByText('待核对资料：排名百分比',{exact:true}).count(),0);
  await page.evaluate(()=>window.rf023.release());
  await panel.locator('.status-badge').filter({hasText:'相关'}).waitFor();
  await page.evaluate(()=>window.rf023.fail());
  await panel.getByRole('alert').waitFor();assert.ok(!(await panel.innerText()).includes('PRIVATE'));
  assert.equal(await panel.getByText('待核对资料：排名百分比',{exact:true}).count(),0);
  await page.evaluate(()=>window.rf023.recover());await page.getByRole('button',{name:'重新读取本机资料'}).click();
  await panel.locator('.status-badge').filter({hasText:'相关'}).waitFor();
  await page.evaluate(()=>window.rf023.setFacts({rank_percent:10},'other-case'));
  await page.getByText('查看判断依据与资料',{exact:true}).click();
  await panel.getByText('排名百分比：已有资料不适用于当前事项',{exact:true}).waitFor();
  await page.evaluate(()=>window.rf023.setFacts({rank_percent:10},'', '2020-01-01'));
  await panel.getByText('待核对资料：排名百分比',{exact:true}).waitFor();await expand();
  await panel.getByText('排名百分比：已有资料已过期',{exact:true}).waitFor();
  await page.evaluate(()=>{window.rf023.data.resources.rules[0].ast={op:'or',args:[{op:'eq',field:'profile.student_type',value:'undergraduate'},{op:'lte',field:'profile.rank_percent',value:20}]};return window.rf023.setFacts({student_type:'undergraduate'})});
  await panel.locator('.status-badge').filter({hasText:'相关'}).waitFor();
  assert.equal(await panel.getByText('待核对资料：排名百分比',{exact:true}).count(),0);
  // The parent stays UNKNOWN, but its satisfied inner OR must not request rank.
  await page.evaluate(()=>{const alternative=window.rf023.data.resources.rules[0].ast;window.rf023.data.resources.rules[0].ast={op:'and',args:[alternative,{op:'gte',field:'profile.team_size',value:3}]};});
  await panel.getByText('待核对资料：学生队员人数',{exact:true}).waitFor();await expand();
  assert.ok(!(await panel.innerText()).includes('排名百分比'));
  await panel.getByText('学生队员人数：尚未记录',{exact:true}).waitFor();
  await page.evaluate(()=>{window.rf023.data.compact=false;});
  await panel.getByText('学生队员人数：尚未记录',{exact:true}).waitFor();
  assert.ok(!(await panel.innerText()).includes('排名百分比'));
  await page.evaluate(()=>{window.rf023.data.compact=true;window.rf023.data.resources.rules[0].ast=window.rf023.data.resources.rules[0].ast.args[0];});
  await panel.locator('.status-badge').filter({hasText:'相关'}).waitFor();
  await page.evaluate(()=>window.rf023.account('another-owner'));
  await panel.getByText('待核对资料：身份、排名百分比',{exact:true}).waitFor();
  await expand();
  await page.evaluate(()=>{window.rf023.data.resources.evidence=[];});
  await panel.getByText('通知依据缺失，请先核对来源；补充个人资料不能替代通知依据。',{exact:true}).waitFor();
  assert.equal(await panel.getByText('待核对资料：身份、排名百分比',{exact:true}).count(),0);
  // Resume events must re-read IndexedDB even without an in-page change event.
  await page.evaluate(()=>{
   window.rf023.data.resources.evidence=[{id:'block:notice',text:'专业排名前20%'}];
   window.rf023.data.resources.rules[0].ast={op:'lte',field:'profile.rank_percent',value:20};
   return window.rf023.setFacts({rank_percent:10});
  });
  await panel.locator('.status-badge').filter({hasText:'相关'}).waitFor();
  for(const event of ['focus','pageshow','visibilitychange']){
   await page.evaluate(()=>window.rf023.silentFacts({rank_percent:30}));
   assert.equal(await panel.locator('.status-badge').innerText(),'相关');
   await page.evaluate(event=>{(event==='visibilitychange'?document:window).dispatchEvent(new Event(event));},event);
   await panel.locator('.status-badge').filter({hasText:'不相关'}).waitFor();
   await page.evaluate(()=>window.rf023.setFacts({rank_percent:10}));
   await panel.locator('.status-badge').filter({hasText:'相关'}).waitFor();
  }
  await page.evaluate(()=>window.rf023.delay());
  await panel.getByText('正在读取本机资料，读取完成后再核对条件。',{exact:true}).waitFor();
  await page.evaluate(()=>window.rf023.silentFacts({rank_percent:30}));
  await page.evaluate(()=>{window.rf023.evaluated.length=0;for(const event of ['focus','pageshow'])window.dispatchEvent(new Event(event));document.dispatchEvent(new Event('visibilitychange'));});
  await page.evaluate(()=>window.rf023.release());
  await panel.locator('.status-badge').filter({hasText:'不相关'}).waitFor();
  assert.ok(!(await page.evaluate(()=>window.rf023.evaluated)).includes('TRUE'));
  await page.evaluate(()=>window.rf023.setFacts({rank_percent:10}));
  await page.clock.install({time:new Date('2026-12-01T15:59:59Z')});
  await page.clock.pauseAt(new Date('2026-12-01T15:59:59Z'));
  await page.evaluate(()=>window.rf023.setFacts({rank_percent:10},'','2026-12-01'));
  await panel.locator('.status-badge').filter({hasText:'相关'}).waitFor();
  await page.clock.fastForward(1000);
  await panel.locator('.status-badge').filter({hasText:'待确认'}).waitFor();
  await expand();await panel.getByText('排名百分比：已有资料已过期',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.rf023.evaluated.at(-1)),'UNKNOWN');
  await page.evaluate(()=>window.rf023.setFacts({rank_percent:10},'','2026-12-03'));
  await panel.locator('.status-badge').filter({hasText:'相关'}).waitFor();
  await page.clock.fastForward(4*86400000);
  await panel.locator('.status-badge').filter({hasText:'待确认'}).waitFor();
  await expand();await panel.getByText('排名百分比：已有资料已过期',{exact:true}).waitFor();
  for(const width of [320,390,1280]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)}
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:path.join(output,'rf023-mobile.png'),fullPage:true});
  // App's real route transition needs animation frames after the clock checks.
  await page.clock.resume();
  await page.evaluate(async()=>{await window.rf023.setFacts({rank_percent:10});await window.rf023.routeCase('demo-public-one')});
  try{await page.getByRole('heading',{name:'第一事项',exact:true}).waitFor()}
  catch(error){console.error('RELEVANCE BODY:',await page.locator('body').innerText());throw error}
  await panel.locator('.status-badge').filter({hasText:'相关'}).waitFor();
  await page.evaluate(()=>window.rf023.routeCase('demo-public-two',true));
  await page.getByRole('heading',{name:'正在读取判断依据',exact:true}).waitFor();
  assert.equal(await panel.count(),0);
  await page.evaluate(()=>window.rf023.releaseCase());
  await page.getByRole('heading',{name:'第二事项',exact:true}).waitFor();
  await panel.locator('.status-badge').filter({hasText:'不相关'}).waitFor();
  // The actual App account watcher resets Pinia while Relevance is mounted.
  // New-owner reads must start after that reset, with the old panel withdrawn.
  await page.evaluate(()=>window.rf023.switchCaseOwner('fresh-owner'));
  await page.getByRole('heading',{name:'正在读取判断依据',exact:true}).waitFor();
  assert.equal(await panel.count(),0);
  await page.evaluate(()=>window.rf023.releaseCase());
  await page.getByRole('heading',{name:'第二事项',exact:true}).waitFor();
  await panel.getByText('排名百分比：尚未记录',{exact:true}).waitFor();
  await page.evaluate(()=>window.rf023.setFacts({rank_percent:1}));
  await panel.locator('.status-badge').filter({hasText:'相关'}).waitFor();
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log('PASS RF-023: real App account reset with Relevance mounted, new-owner reload, IndexedDB/profile save/return, loading, error/retry, scope/expiry, OR and nested conditions, account isolation, missing evidence, coalesced pending focus/pageshow/visibility refresh, Shanghai midnight and late timer expiry, UNKNOWN event, relevance route ID switch, 320/390/1280px; no API requests');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
