// R/V evidence for real public HTTP APIs and empty C03 only.
// Does not call candidate generation internals or inject candidates into a database.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const path=require('node:path');
const {mkdir,writeFile}=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const web=process.env.CANDIDATE_TEST_BASE||'http://127.0.0.1:5213',api=process.env.C03_API_BASE||'http://127.0.0.1:8213';
for(const value of [web,api])assert.equal(new URL(value).hostname,'127.0.0.1');
const out=path.resolve(process.env.C03_EVIDENCE||'.runtime/c03-live');
const observations=[];
async function request(endpoint,body,token){const r=await fetch(api+'/api/v1'+endpoint,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});const json=await r.json();return {status:r.status,data:json.data,...(!r.ok?{error:json.detail}:{})}}
async function createAccount(){const email='c03-'+crypto.randomUUID()+'@example.com',password=crypto.randomUUID()+'-C03';const r=await request('/auth/register',{email,password});assert.equal(r.status,200);assert.ok(r.data.development_verification_token);assert.equal((await request('/auth/verify',{token:r.data.development_verification_token})).status,200);const login=await request('/auth/login',{email,password});assert.equal(login.status,200);return {email,password,token:login.data.access_token}}
(async()=>{
 await mkdir(out,{recursive:true});const a=await createAccount(),b=await createAccount();
 const batch=await request('/import-batches',{title:'C03 合成来源批次'},a.token);assert.equal(batch.status,200);const id=batch.data.id;
 assert.equal((await request(`/import-batches/${id}/sources/text`,{text:'合成校园通知：请同学核对材料。本样本仅用于候选为空的真实 API 测试。',title:'C03 合成通知',consent:true},a.token)).status,200);
 const latest=await request(`/import-batches/${id}/candidate-sets/latest`,null,a.token);assert.equal(latest.status,200);assert.equal(latest.data,null);observations.push({check:'owner-latest-empty',status:200,data:null});
 const anonymous=await request(`/import-batches/${id}/candidate-sets/latest`);assert.equal(anonymous.status,401);observations.push({check:'anonymous-read',status:401});
 const forbidden=await request(`/import-batches/${id}/candidate-sets/latest`,null,b.token);assert.equal(forbidden.status,404);observations.push({check:'other-owner-batch-read',status:404});
 const browser=await chromium.launch({channel:'msedge',headless:true});const index=[];
 try{
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();const errors=[],calls=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/api/v1/'))calls.push({method:r.method(),path:u.pathname.replace(id,'BATCH_A')})});
 const capture=async(name,width,route)=>{await page.setViewportSize({width,height:844});await page.waitForTimeout(300);for(const fullPage of [false,true]){const filename=`${name}-${width}-${fullPage?'full':'first'}.png`;await page.screenshot({path:path.join(out,filename),fullPage,animations:'disabled'});index.push({filename,viewport:{width,height:844},fullPage,route,browser:browser.version(),mocked:false,data:'synthetic accounts and saved text through real HTTP APIs',collectedAt:new Date().toISOString()})}assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)};
 await page.goto(web+`/imports/${id}/review`);await page.getByText('登录后核对候选').waitFor();await capture('V01-guest',390,'/imports/BATCH_A/review');assert.equal(calls.length,0);
 await page.getByRole('link',{name:'登录',exact:true}).click();await page.locator('#auth-email').fill(a.email);await page.locator('#auth-password').fill(a.password);await page.getByRole('button',{name:'登录',exact:true}).click();await page.waitForURL('**/home');await page.locator('.page--home').waitFor();await page.waitForTimeout(300);await page.evaluate(async id=>{const router=document.querySelector('#app').__vue_app__.config.globalProperties.$router;await router.push(`/imports/${id}/review`)},id);await page.getByText('此批次尚未保存候选',{exact:true}).waitFor();
 for(const width of [320,360,375,390,430])await capture('V02-empty',width,'/imports/BATCH_A/review');
 await page.getByRole('link',{name:'返回来源批次',exact:true}).last().click();await page.waitForURL('**/sources');observations.push({check:'return-to-source-batch',passed:true});
 await page.evaluate(async()=>{const router=document.querySelector('#app').__vue_app__.config.globalProperties.$router;await router.push('/auth/login')});await page.locator('#auth-email').fill(b.email);await page.locator('#auth-password').fill(b.password);await page.getByRole('button',{name:'登录',exact:true}).click();await page.waitForURL('**/home');await page.locator('.page--home').waitFor();await page.waitForTimeout(300);
 await page.evaluate(async id=>{const router=document.querySelector('#app').__vue_app__.config.globalProperties.$router;await router.push(`/imports/${id}/review`)},id);await page.getByRole('alert').filter({hasText:'候选读取失败'}).waitFor();await capture('V20-other-owner',390,'/imports/BATCH_A/review');
 assert.equal(await page.locator('.candidate-card').count(),0);assert.equal(calls.some(c=>/candidate-previews|\/confirm$|\/decision$/.test(c.path)),false);assert.deepEqual(errors,[]);
 observations.push({check:'same-tab-second-account-no-previous-content',passed:true},{check:'no-candidate-generation-or-confirmation-requests',passed:true},{check:'page-errors',count:errors.length});
 await writeFile(path.join(out,'observations.json'),JSON.stringify(observations,null,2));await writeFile(path.join(out,'capture-index.json'),JSON.stringify(index,null,2));console.log(JSON.stringify(observations));
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
