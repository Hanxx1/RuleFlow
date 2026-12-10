<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,onMounted,ref,watch} from 'vue';
import {onBeforeRouteLeave,onBeforeRouteUpdate,useRoute,useRouter} from 'vue-router';
import {Capacitor} from '@capacitor/core';
import AppHeader from '../../components/AppHeader.vue';
import GuideLink from '../../components/GuideLink.vue';
import ImportSourceList from './ImportSourceList.vue';
import {useImportDraftStore} from './draftStore';
import {SourceWriteRejected,useImportBatchStore} from './batchStore';
import {useAccountStore} from '../../stores/account';
import {redact} from '../../services/privacy';
import {requirePrivacyReview} from '../../services/privacyGuard';
import {importFileError,validImportUrl} from './c02Presentation';

const route=useRoute(),router=useRouter(),draft=useImportDraftStore(),batches=useImportBatchStore(),account=useAccountStore();
const fileInput=ref<HTMLInputElement|null>(null),textArea=ref<HTMLTextAreaElement|null>(null),urlInput=ref<HTMLInputElement|null>(null);
const error=ref(''),platformNotice=ref(''),consent=ref(false),busy=ref(false);
const shareCount=computed(()=>draft.shareCount);
const isNative=computed(()=>Capacitor.isNativePlatform());
const targetBatchId=computed(()=>String(route.query.batch||''));
const fileError=ref('');
const active=ref<'text'|'file'|'url'>('text');
const savedBatchId=ref(''),uncertain=ref(false),allowLeave=ref(false);
const invalidUrl=computed(()=>!validImportUrl(draft.url));
const sources=computed(()=>draft.sources.filter(source=>source.kind!=='url'||!invalidUrl.value));
const dirty=computed(()=>Boolean(draft.title.trim()||draft.text||draft.url||draft.files.length||shareCount.value));
const entryPath=String(router.options.history.state.back||'');
const returnTo=computed(()=>targetBatchId.value?`/imports/${targetBatchId.value}/sources`:String(route.query.from||'').startsWith('/')&&!String(route.query.from).startsWith('//')?String(route.query.from):entryPath.startsWith('/')&&!entryPath.startsWith('//')&&!entryPath.startsWith('/imports')?entryPath:'/home');
const uncheckedCount=computed(()=>draft.files.length+(draft.url.trim()?1:0));
const blockedReason=computed(()=>fileError.value|| (uncertain.value?'保存结果待核实，请先查询批次，不要重复保存。':invalidUrl.value?'请修正或清空无效网页链接。':!sources.value.length?'请先输入文字、有效网页链接或选择文件。':!consent.value?'请先核对隐私范围并授权。':''));
async function confirmLeave(formHandoff=false){
  if(allowLeave.value)return true;
  if(busy.value)return false;
  if(formHandoff&&!uncertain.value)return true;
  if(!dirty.value)return true;
  if(!window.confirm(uncertain.value?'保存结果尚未确认。离开会清除本地输入，已保存来源不会删除；请先查询原批次。仍要离开？':'离开并清除尚未保存的输入？已保存的来源不会删除。'))return false;
  const snapshot=draft.captureDraft();
  await draft.runWithDraft(async()=>{await snapshot.finish()?.cleared});
  return true;
}
onBeforeRouteLeave(to=>confirmLeave(to.path==='/forms/import'));
onBeforeRouteUpdate((to,from)=>to.query.batch!==from.query.batch?confirmLeave():!busy.value);
async function leave(){await router.push(returnTo.value)}
async function login(){
  if(busy.value)return;
  if(dirty.value&&!window.confirm('登录会按现有身份隔离规则清除访客输入。文字请先自行保留，文件需重新选择。继续登录？'))return;
  const here=captureView(),snapshot=draft.captureDraft();busy.value=true;
  try{await draft.runWithDraft(async()=>{await snapshot.finish()?.cleared});if(here()){allowLeave.value=true;await router.push('/auth/login')}}
  finally{if(here())busy.value=false}
}
function removeSource(id:string){if(busy.value||uncertain.value)return;if((id==='text'||id==='url')&&!window.confirm('移除此项未保存的输入？'))return;draft.remove(id)}
async function checkSaved(){if(busy.value||!savedBatchId.value)return;const here=captureView();busy.value=true;try{await batches.load(savedBatchId.value);if(here())error.value='已读取批次。请核对已保存来源；本页仍禁止重发结果未知的请求。'}catch{if(here())error.value='批次查询失败，保存结果仍待确认。'}finally{if(here())busy.value=false}}
const preview=computed(()=>redact(draft.text));
const unsupportedDetection=computed(()=>preview.value.types.length>0&&preview.value.count===0);
let mounted=true;
onBeforeUnmount(()=>{mounted=false});
let viewVersion=0;
watch([targetBatchId,()=>account.user?.id],()=>{
  viewVersion++;busy.value=false;error.value='';platformNotice.value='';fileError.value='';consent.value=false;uncertain.value=false;savedBatchId.value='';allowLeave.value=false;
},{flush:'sync'});
watch(()=>[account.user?.id,draft.title,draft.text,draft.url,...draft.files],()=>{consent.value=false},{flush:'sync'});
async function loadShared(){
  const isCurrent=draft.captureOwner();
  const here=()=>mounted&&route.path==='/imports/new'&&isCurrent();
  if(!here())return;
  try{
    const warning=await draft.loadShares();
    if(warning&&here())error.value=warning;
  }catch{if(here())error.value='无法读取系统分享内容'}
}
onMounted(loadShared);watch(()=>route.query.share,(share)=>{if(share)void loadShared()});
async function focus(target:'text'|'file'|'url'){
  if(busy.value||uncertain.value)return;active.value=target;if(target==='file')return;
  await nextTick();(target==='text'?textArea.value:urlInput.value)?.scrollIntoView({behavior:'smooth',block:'center'});(target==='text'?textArea.value:urlInput.value)?.focus();
}
function explainSystemShare(){platformNotice.value=isNative.value?'请打开其他应用的分享菜单并选择本应用；返回后待确认内容会显示在这里。':'系统分享需要移动端应用。当前浏览器可继续使用粘贴文字、网页链接和文件选择。'}
function chooseFiles(event:Event){
  error.value='';const chosen=Array.from((event.target as HTMLInputElement).files||[]);
  (event.target as HTMLInputElement).value='';
  fileError.value=importFileError(chosen);
  if(fileError.value)return;
  draft.files=chosen;
  (event.target as HTMLInputElement).value='';
}
function captureView(){
  const version=viewVersion;
  const isCurrent=draft.captureOwner();
  return ()=>mounted&&route.path==='/imports/new'&&version===viewVersion&&isCurrent();
}
async function persistSources(){
  if(busy.value||uncertain.value||fileError.value)return;
  error.value='';
  if(invalidUrl.value){error.value='请修正或清空无效网页链接。';return}
  if(!account.signedIn){error.value='保存导入来源需要先登录账户。';return}
  if(!draft.sources.length){error.value='请先粘贴文字、填写网页链接或选择文件。';return}
  if(!consent.value){error.value='请先确认来源和隐私处理范围。';return}
  const here=captureView();
  const target=targetBatchId.value;
  const snapshot=draft.captureDraft();
  const {inputs}=snapshot;
  busy.value=true;
  let sourceAttempted=false;
  let createAttempted=false;
  try{
    await draft.runWithDraft(async ()=>{
      if(!here()||!snapshot.isCurrent()||!consent.value)return;
      const guard=await requirePrivacyReview(inputs.text,inputs.files,inputs.url,consent.value);
      if(!here()||!snapshot.isCurrent()||!consent.value)return;
      if(guard.unchecked_sources.length&&!window.confirm(`以下来源未在端侧完成内容识别：${guard.unchecked_sources.join('、')}。请确认已人工核对敏感内容，同意发送到当前账户后端处理；这不代表内容安全。`))return;
      // Each acknowledged stage is removed from the local draft; a later failure cannot resend it.
      let id=target||savedBatchId.value;
      if(!id){createAttempted=true;const created=await batches.create(inputs.title.trim());if(!here()||!created)return;id=created.id;savedBatchId.value=id}
      savedBatchId.value=id;
      const originalOwner=draft.captureOwner();
      for(const kind of ['text','url','files'] as const){
        if(!inputs[kind].length)continue;
        const part={title:inputs.title,text:'',url:'',files:[] as File[]};
        if(kind==='files')part.files=inputs.files;else part[kind]=inputs[kind];
        sourceAttempted=true;
        const saved=await batches.saveSources(id,part);
        if(!here()||!saved||!originalOwner())return;
        if(kind==='files')draft.files=[];else draft[kind]='';
      }
      const batch=await batches.load(id);
      if(!batch||!here()||!originalOwner())return;
      const completion=draft.captureDraft().finish();
      if(!completion)return;
      await completion.cleared;
      if(here()&&completion.isCurrent()){allowLeave.value=true;await router.replace(`/imports/${batch.id}/sources`);}
    });
  }catch(e:any){if(here()){
      // A source POST can succeed before its readback fails. Without a receipt, do not repeat it.
      uncertain.value=sourceAttempted?!(e instanceof SourceWriteRejected):(createAttempted&&(!e?.status||e.status>=500));consent.value=false;
      error.value=uncertain.value?'保存结果暂时无法确认；已确认保存的项已从本页移除，其余输入保留。请先查询批次，勿重复保存。':(e?.message||'来源保存失败，未保存输入已保留。');
    }}finally{if(here())busy.value=false}
}
async function discardDraft(){
  if(busy.value||!window.confirm('清除本页尚未提交的输入和本次分享缓存？已保存到账户的来源不会删除。'))return;
  const here=captureView();
  const snapshot=draft.captureDraft();
  busy.value=true;
  try{
    await draft.runWithDraft(async ()=>{
      if(!here())return;
      const completion=snapshot.finish();
      if(!completion)return;
      const cleared=await completion.cleared;
      if(!here()||!completion.isCurrent())return;
      if(cleared)platformNotice.value='当前输入与本次分享缓存已清除。';
      else error.value='当前输入已清除，系统分享缓存暂未清理。';
    });
    if(here())await loadShared();
  }finally{if(here())busy.value=false}
}
</script>

<template>
  <div class="page page--product c02-editor">
    <AppHeader :title="targetBatchId?'补充导入来源':'导入通知'"><template #leading><button class="icon-button icon-button--plain" type="button" aria-label="返回" :disabled="busy" @click="leave">←</button></template></AppHeader>
    <GuideLink topic="import" label="导入说明与文件限制"/>
    <p v-if="!account.signedIn" class="notice">可先在本机编辑，登录后才能保存。登录时输入需自行保留，文件需重选。</p>
    <div v-if="!targetBatchId&&batches.activeBatchId" class="notice"><RouterLink :to="`/imports/${batches.activeBatchId}/sources`">继续已保存的导入批次</RouterLink></div>
    <p class="c02-intro">整理文字、网页和文件，保存后核对来源，再主动开始分析。</p>
    <p v-if="error" class="notice notice--danger" role="alert">{{error}}</p>
    <p v-if="platformNotice" class="notice" role="status">{{platformNotice}}</p>
    <p v-if="draft.unassignedShareCount" class="notice" role="status">有 {{draft.unassignedShareCount}} 项分享无法确认账户归属，请自行粘贴或选择原件。</p>
    <div class="c02-types" aria-label="导入来源">
      <button v-for="choice in [{key:'text',label:'文字'},{key:'file',label:'文件'},{key:'url',label:'链接'}]" :key="choice.key" type="button" class="button button--secondary" :class="{'c02-selected':active===choice.key}" :aria-pressed="active===choice.key" :disabled="busy||uncertain" @click="focus(choice.key as 'text'|'file'|'url')">{{choice.label}} · {{sources.filter(s=>s.kind===choice.key).length}}</button>
    </div>
    <button class="text-button" type="button" :disabled="busy" @click="explainSystemShare">系统分享{{shareCount?` · ${shareCount} 项待核对`:isNative?'':'（移动端）'}}</button>
    <section class="surface-card import-editor">
      <label v-if="!targetBatchId">事项标题 <span class="field-optional">选填</span><input v-model="draft.title" maxlength="120" :disabled="busy||uncertain" placeholder="留空时由内容推断"></label>
      <label v-show="active==='text'">粘贴文字<textarea ref="textArea" v-model="draft.text" :disabled="busy||uncertain" rows="5" placeholder="粘贴通知、公告或转发文字"></textarea></label>
      <label v-show="active==='url'">网页链接<input ref="urlInput" v-model="draft.url" :disabled="busy||uncertain" type="url" placeholder="https://…" :aria-invalid="invalidUrl"></label>
      <label v-if="active==='file'" class="file-picker"><input ref="fileInput" type="file" :disabled="busy||uncertain" multiple accept=".pdf,.png,.jpg,.jpeg,.txt,.html,.docx,.xlsx,.xls" @change="chooseFiles"><span><b>选择文件{{draft.files.length?`（${draft.files.length}）`:''}}</b><small>最多 10 个；图片 10 MB，其他文件 20 MB；PDF 最多 20 页</small></span></label>
    </section>
    <div v-if="invalidUrl" class="notice notice--danger" role="alert">网页链接格式无效，不计入来源且无法保存。<button type="button" class="text-button" :disabled="busy||uncertain" @click="focus('url')">修正链接</button><button type="button" class="text-button" :disabled="busy||uncertain" @click="removeSource('url')">清空链接</button></div>
    <div v-if="fileError" class="notice notice--danger" role="alert">{{fileError}}<button type="button" class="text-button" :disabled="busy||uncertain" @click="fileError=''">放弃无效文件选择</button></div>
    <section class="surface-card"><h2>待保存来源 · {{sources.length}}</h2><p v-if="!sources.length">尚无有效来源。</p><ImportSourceList v-else :sources="sources" :removable="!busy&&!uncertain" editable @edit="focus($event as 'text'|'url')" @remove="removeSource"/></section>
    <section class="c02-privacy" aria-label="隐私核对">
      <p v-if="!sources.length">添加来源后，请核对隐私范围再授权保存。</p>
      <template v-else>
        <p v-if="draft.text">正文已执行本机规则检查，实际遮盖 {{preview.count}} 项；不代表内容绝对安全。</p>
        <p v-if="preview.types.length" class="notice notice--warning">需核对：{{preview.types.join('、')}}。{{unsupportedDetection?'部分类型不能自动遮盖，请人工处理。':''}}</p>
        <p v-if="uncheckedCount" class="notice notice--warning">{{uncheckedCount}} 项文件/网页尚未在此预览完成扫描；保存前仍按既有隐私检查处理，未扫描内容须人工核对。</p>
        <details v-if="draft.text"><summary>查看完整本机隐私预览</summary><pre>{{preview.redacted}}</pre></details>
      </template>
    </section>
    <label class="consent-row"><input v-model="consent" :disabled="busy||uncertain" type="checkbox"><span>我已核对来源与隐私范围，同意保存到当前账户。图片、PDF 和网页需人工核对后发送到后端处理。</span></label>
    <button v-if="!account.signedIn" type="button" class="button button--primary button--block" :disabled="busy" @click="login">登录后保存</button>
    <button v-else class="button button--primary button--block" type="button" :disabled="busy||Boolean(blockedReason)" @click="persistSources">{{busy?'正在保存来源…':targetBatchId?'保存补充来源':'保存并核对来源'}}</button>
    <p v-if="blockedReason" role="status">{{blockedReason}}</p>
    <template v-if="uncertain"><button v-if="savedBatchId" class="button button--secondary" :disabled="busy" @click="checkSaved">重新查询已保存批次</button><RouterLink v-if="savedBatchId" :to="`/imports/${savedBatchId}/sources`">核对已保存来源</RouterLink><p v-else>批次创建结果未知，当前接口无法查询丢失的创建回执，请联系联调负责人。</p></template>
    <button v-if="dirty" class="button button--secondary button--block" type="button" :disabled="busy" @click="discardDraft">放弃当前导入</button>
    <RouterLink v-if="!targetBatchId" class="text-link" :to="{path:'/forms/import',query:{share:route.query.share}}">在本机按通知填写附件</RouterLink>
  </div>
</template>
<style scoped>
.c02-editor .consent-row{font-size:13px;line-height:1.55}.c02-editor .text-link{display:inline-block;min-height:40px;padding-top:8px}
.c02-editor{overflow-wrap:anywhere}.c02-intro{margin:0;color:var(--color-text-secondary)}.c02-types{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--space-2)}.c02-types button{padding:9px 4px;font-size:14px}.c02-selected{border-color:var(--color-primary);background:var(--color-primary-soft)}.c02-editor h2{font-size:var(--text-card)}.c02-editor pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:12px 0}.c02-editor :deep(.import-source-row>span){min-width:0}.c02-editor details summary{cursor:pointer;min-height:42px;display:flex;align-items:center}.c02-privacy p{margin:8px 0}
</style>
