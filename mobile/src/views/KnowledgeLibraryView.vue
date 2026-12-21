<script setup lang="ts">
import {computed,onBeforeUnmount,ref,watch} from 'vue';
import {useAccountStore} from '../stores/account';
import AppHeader from '../components/AppHeader.vue';
import AppState from '../components/AppState.vue';
import AppBottomSheet from '../components/AppBottomSheet.vue';
import GuideLink from '../components/GuideLink.vue';
import KnowledgeSource from '../features/knowledge/KnowledgeSource.vue';
import {knowledgeRequest as request,knowledgeError,uncertain} from '../features/knowledge/knowledgeUi';
import {requirePrivacyReview} from '../services/privacyGuard';

const account=useAccountStore();
const documentsOpen=ref(false);
const items=ref<any[]>([]),listLoading=ref(false),listError=ref('');
const query=ref(''),searched=ref(''),searching=ref(false),searchError=ref(''),result=ref<any>(null);
const importOpen=ref(false),mode=ref<'text'|'file'>('text'),title=ref(''),text=ref(''),file=ref<File|null>(null),fileKey=ref(0),consent=ref(false),manual=ref(false),saving=ref(false),importError=ref(''),importMessage=ref(''),importUnknown=ref(false),importResult=ref<any>(null);
const deleting=ref(false),deleteTarget=ref<any>(null),deleteError=ref(''),message=ref('');
const pendingDeletes=ref(new Set<string>());
const deleteUnknown=computed(()=>pendingDeletes.value.has(deleteTarget.value?.id));
const unknownDeleteMessage='删除结果未知，请重新读取资料列表核实；不会自动重发删除。';
let epoch=0,listRun=0,searchRun=0;
const current=(value:number)=>value===epoch&&account.signedIn;
watch(()=>account.user?.id,()=>{epoch++;documentsOpen.value=false;listRun++;searchRun++;items.value=[];listLoading.value=false;listError.value='';query.value='';searched.value='';searching.value=false;searchError.value='';result.value=null;importOpen.value=false;title.value='';text.value='';file.value=null;fileKey.value++;consent.value=false;manual.value=false;saving.value=false;importUnknown.value=false;importResult.value=null;importError.value='';importMessage.value='';deleteTarget.value=null;deleting.value=false;deleteError.value='';pendingDeletes.value.clear();message.value='';if(account.signedIn)void load()},{immediate:true,flush:'sync'});
watch([mode,title,text,file],()=>{consent.value=false;manual.value=false;if(!saving.value){importMessage.value='';importResult.value=null;importError.value=''}});
watch(query,()=>{searchRun++;searching.value=false;result.value=null;searchError.value='';searched.value=''});
onBeforeUnmount(()=>{epoch++});
function clearSearchResults(){searchRun++;result.value=null;searching.value=false;searched.value='';searchError.value=''}
async function load(){
  if(!account.signedIn)return;
  const e=epoch,r=++listRun,pending=[...pendingDeletes.value];
  listLoading.value=true;listError.value='';
  try{
    const data=await request('/api/v1/knowledge/documents');
    if(!current(e)||r!==listRun)return;
    items.value=data;
    for(const id of pending){
      if(items.value.some(item=>item.id===id)){
        if(deleteTarget.value?.id===id)deleteError.value='资料仍在列表中，删除结果尚未核实，请稍后再次读取。';
        continue;
      }
      pendingDeletes.value.delete(id);
      if(deleteTarget.value?.id===id)deleteTarget.value=null;
      clearSearchResults();
      message.value='已核实：该索引不在资料列表中。原件与已关联证据保留。';
    }
  }catch(error){if(current(e)&&r===listRun)listError.value=knowledgeError(error)}
  finally{if(current(e)&&r===listRun)listLoading.value=false}
}
async function search(){if(!account.signedIn||!query.value.trim())return;documentsOpen.value=false;const e=epoch,r=++searchRun,q=query.value.trim();searching.value=true;result.value=null;searchError.value='';searched.value=q;try{const data=await request('/api/v1/knowledge/search',{method:'POST',body:JSON.stringify({query:q})});if(current(e)&&r===searchRun)result.value=data}catch(error){if(current(e)&&r===searchRun)searchError.value=knowledgeError(error)}finally{if(current(e)&&r===searchRun)searching.value=false}}
function closeImport(){if(!saving.value)importOpen.value=false}
function openImport(){if(!saving.value&&!importUnknown.value){importError.value='';importMessage.value='';importResult.value=null}importOpen.value=true}
function selectFile(event:Event){file.value=(event.target as HTMLInputElement).files?.[0]||null}
async function save(){
  if(saving.value||importUnknown.value||!account.signedIn||!consent.value||!title.value.trim()||(mode.value==='file'?!file.value:!text.value.trim()))return;
  const e=epoch,input={title:title.value.trim(),text:text.value,file:mode.value==='file'?file.value:null,mode:mode.value};
  saving.value=true;importError.value='';importMessage.value='';importResult.value=null;let sent=false;
  try{
    const guard=await requirePrivacyReview(input.mode==='text'?input.text:'',input.file?[input.file]:[],'',true);
    if(!current(e))return;
    if(guard.unchecked_sources.length&&!manual.value){importError.value='此文件未完成端侧识别，请确认已人工核对文件隐私。';return}
    let init:RequestInit;
    if(input.file){const body=new FormData();body.append('file',input.file);body.append('title',input.title);body.append('consent','true');init={method:'POST',body}}
    else init={method:'POST',body:JSON.stringify({title:input.title,text:input.text,consent:true})};
    sent=true;const saved=await request(input.file?'/api/v1/knowledge/documents':'/api/v1/knowledge/text',init);
    if(!current(e))return;documentsOpen.value=true;importResult.value=saved;consent.value=false;manual.value=false;
    if(saved.status==='indexed'){importMessage.value='资料已保存，索引已完成。';text.value='';file.value=null;fileKey.value++;title.value='';searchRun++;result.value=null;searching.value=false;await load()}
    else{importError.value=saved.status==='indexing_failed'?'资料已保存，但索引失败。请核对文件内容后重新导入。':'资料已保存，索引尚未完成，请重新读取资料列表。';await load()}
  }catch(error){if(current(e)){importUnknown.value=sent&&uncertain(error);importError.value=importUnknown.value?'导入结果未知。请重新读取资料列表核对，勿重复导入；当前表单已保留。':knowledgeError(error)}}
  finally{if(current(e))saving.value=false}
}
function askDelete(item:any){if(deleting.value)return;deleteTarget.value=item;deleteError.value=deleteUnknown.value?unknownDeleteMessage:''}
function closeDelete(){if(!deleting.value)deleteTarget.value=null}
async function reconcileDelete(){if(deleteUnknown.value)await load()}
async function remove(){if(!deleteTarget.value||deleting.value||deleteUnknown.value)return;const e=epoch,target=deleteTarget.value;deleting.value=true;deleteError.value='';try{await request('/api/v1/knowledge/documents/'+encodeURIComponent(target.id),{method:'DELETE'});if(!current(e))return;clearSearchResults();message.value='索引已删除，原始资料与已关联事项证据保留。';deleteTarget.value=null;await load()}catch(error){if(current(e)){if(uncertain(error))pendingDeletes.value.add(target.id);deleteError.value=deleteUnknown.value?unknownDeleteMessage:knowledgeError(error)}}finally{if(current(e))deleting.value=false}}
function statusLabel(status:string){return ({indexed:'已索引',indexing_failed:'索引失败',processing:'处理中',pending:'待索引'} as Record<string,string>)[status]||status||'状态待核对'}
</script>
<template><div class="page page--utility knowledge-library">
  <AppHeader title="知识库" :subtitle="account.signedIn?undefined:'管理和检索校园规则、课程知识资料。'" :back-to="{path:'/me'}">
    <template v-if="account.signedIn" #action>
      <button type="button" class="import-action" @click="openImport">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5"/></svg>导入资料
      </button>
    </template>
  </AppHeader>
  <AppState v-if="!account.signedIn" title="登录后使用知识库" description="资料按账户隔离保存。"><RouterLink class="button button--primary" to="/auth/login">登录</RouterLink></AppState>
  <template v-else>
    <div>
      <form class="search-bar" aria-label="知识检索" @submit.prevent="search">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
        <input v-model="query" aria-label="检索规则与知识原文" type="search" required maxlength="4000" placeholder="检索资料原文">
        <button type="submit" :disabled="!query.trim()">{{searching?'重新检索':'检索'}}</button>
      </form>
      <div class="library-scope">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l10 5-10 5L2 7Zm-10 10 10 5 10-5M2 17l10 5 10-5"/></svg>
        个人知识库
        <button class="text-button" aria-controls="library-documents" :aria-expanded="documentsOpen" @click="documentsOpen=!documentsOpen">
          已导入资料<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>
        </button>
      </div>
    </div>
    <section v-if="!documentsOpen" aria-label="检索结果" aria-live="polite">
      <p v-if="searching" role="status">正在检索原文…</p>
      <div v-if="searchError" role="alert" class="notice notice--danger">{{searchError}}<button class="text-button" @click="search">重新检索</button></div>
      <template v-if="result">
        <div class="section-heading">
          <h2>检索结果</h2>
          <span v-if="result.status!=='unavailable'" class="secondary">{{result.items?.length||0}} 个原文片段</span>
        </div>
        <p v-if="result.status==='unavailable'" class="notice notice--warning">知识检索当前不可用：{{result.reason==='knowledge_provider_not_configured'?'当前账户没有可检索索引，请先导入资料。':result.reason||'服务暂不可用'}} </p>
        <p v-else-if="!result.items?.length" class="notice">没有匹配到原文片段。可换个关键词，或导入相关资料。</p>
        <div v-else class="result-list">
          <KnowledgeSource v-for="source in result.items" :key="source.id" :item="source" :query="searched"/>
        </div>
      </template>
      <p v-else-if="!searching&&!searchError" class="notice">输入关键词查找原文，或从右上角导入资料。</p>
      <p class="scope-note">仅检索当前账户已导入的资料。检索命中仅供核对，不能据此认定资格或政策适用性。</p>
    </section>
    <section v-show="documentsOpen" id="library-documents" class="surface-card library-documents" aria-label="已导入资料"><div class="section-heading"><h2>已导入资料</h2><button class="text-button" :disabled="listLoading" @click="load">刷新</button></div>
      <p v-if="listLoading" role="status">正在读取资料…</p><p v-if="listError" class="notice notice--danger" role="alert">{{listError}}</p><p v-if="message" class="notice notice--success" role="status">{{message}}</p>
      <p v-if="!listLoading&&!listError&&!items.length" class="secondary">尚未导入资料。导入后可按关键词查找原文。</p>
      <ul><li v-for="item in items" :key="item.id"><div><strong>{{item.title}}</strong><small>{{item.publisher}} · {{statusLabel(item.status)}}</small></div><button class="text-button danger" :disabled="deleting" @click="askDelete(item)">{{pendingDeletes.has(item.id)?'核实删除结果':'删除索引'}}</button></li></ul>
    </section>
    <details class="scope-help">
      <summary>检索范围与使用说明</summary>
      <p>管理和检索校园规则、课程知识资料。课程范围检索与具体课程筛选尚未接通。</p>
      <GuideLink topic="knowledge" label="知识库导入与检索说明"/>
    </details>
  </template>
  <AppBottomSheet v-if="importOpen" :open="importOpen" title="导入知识资料" @close="closeImport"><form class="form-card" @submit.prevent="save">
    <fieldset :disabled="saving||importUnknown"><legend>导入方式</legend><div class="mode-switch"><label><input v-model="mode" type="radio" value="text">文字</label><label><input v-model="mode" type="radio" value="file">文件</label></div>
      <label>资料标题<input v-model="title" required maxlength="300"></label>
      <label v-if="mode==='text'">资料正文<textarea v-model="text" required rows="6" maxlength="200000"></textarea></label>
      <label v-else>选择文件<input :key="fileKey" type="file" required accept=".txt,.pdf,.docx,.png,.jpg,.jpeg,.xlsx,.xls" @change="selectFile"><span v-if="file">{{file.name}}</span></label>
      <label class="consent-row"><input v-model="consent" type="checkbox">我已核对资料隐私，同意将资料发送到服务端并保存到当前账户知识库。本地文字检索不发送给远程模型。</label>
      <label v-if="mode==='file'" class="consent-row"><input v-model="manual" type="checkbox">文件可能无法端侧识别，我已人工核对其中的隐私内容。</label>
    </fieldset>
    <p v-if="importError" class="notice notice--danger" role="alert">{{importError}}</p><p v-if="importMessage" class="notice notice--success" role="status">{{importMessage}}</p><p v-if="importResult" class="secondary">服务端索引状态：{{statusLabel(importResult.status)}}<span v-if="importResult.error_code"> · {{importResult.error_code}}</span></p>
    <button v-if="importUnknown||importResult&&importResult.status!=='indexed'" type="button" class="button button--secondary" @click="load">重新读取资料列表</button><p v-if="importUnknown" class="secondary">确认列表前保持暂停。列表不能按请求唯一定位导入回执，结果不明确时请勿重新提交。</p>
    <button class="button button--primary" :disabled="saving||importUnknown||!consent||mode==='file'&&!manual">{{saving?'正在导入…':'确认导入'}}</button><button type="button" class="button button--secondary" :disabled="saving" @click="closeImport">关闭</button>
  </form></AppBottomSheet>
  <AppBottomSheet v-if="deleteTarget" :open="Boolean(deleteTarget)" title="删除知识索引" @close="closeDelete"><h3>{{deleteTarget?.title}}</h3><p>删除后，该资料不再参与知识库检索。原始文件不会删除，已关联事项 Evidence 保留。</p><p v-if="deleteError" role="alert" class="notice notice--danger">{{deleteError}}</p><button v-if="deleteUnknown" class="button button--secondary" :disabled="listLoading" @click="reconcileDelete">重新读取并核实</button><div class="button-row"><button class="button button--secondary" :disabled="deleting" @click="closeDelete">{{deleteUnknown?'关闭':'取消'}}</button><button class="button button--danger" :disabled="deleting||deleteUnknown" @click="remove">{{deleting?'正在删除…':'确认删除索引'}}</button></div></AppBottomSheet>
</div></template>
<style scoped>
.knowledge-library{display:grid;align-content:start;grid-template-columns:minmax(0,1fr);gap:var(--space-3)}
.knowledge-library :deep(.app-header){margin:0 0 4px}
.knowledge-library :deep(.app-header h1){font-size:22px}
.knowledge-library :deep(.app-header__back){margin-left:-10px}
h2{font-size:18px}
.knowledge-library svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-width:1.8;flex:none}
.import-action,.search-bar,.library-scope,.library-scope button{display:flex;align-items:center;gap:6px}
.import-action,.library-scope button{font-weight:600;color:var(--color-primary-strong);cursor:pointer;min-height:44px}
.import-action{border-radius:var(--radius-sm);border:1px solid var(--color-border);background:var(--color-surface);padding:0 11px}
.search-bar{padding:4px 5px 4px 12px;border-radius:var(--radius-md);background:var(--color-surface);border:1px solid var(--color-primary);color:var(--color-text-secondary)}
.search-bar:focus-within{box-shadow:0 0 0 3px var(--color-primary-soft)}
.search-bar input{flex:1;min-width:0;font-size:16px;color:var(--color-text-primary);border:0;background:transparent;padding:0 4px;min-height:44px}
.search-bar button{flex:none;cursor:pointer;color:var(--color-surface);background:var(--color-primary-strong);border:0;border-radius:var(--radius-sm);min-height:44px;font-weight:600;padding:0 16px}
.search-bar button:disabled{opacity:.55;cursor:default}
.library-scope,.section-heading,.scope-help{font-size:13px;color:var(--color-text-secondary)}
.section-heading h2{color:var(--color-text-primary)}
.library-scope{margin-top:4px}
.library-scope button{margin-left:auto}
.library-scope button[aria-expanded=true] svg{transform:rotate(90deg)}
.result-list{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;margin-top:12px}
.knowledge-library .scope-note{font-size:12px;color:var(--color-text-secondary);margin:16px 4px 0}
.scope-help summary{min-height:44px;cursor:pointer;padding:12px 4px}
.secondary,small{color:var(--color-text-secondary)}p{margin:6px 0}.section-heading{display:flex;align-items:center;justify-content:space-between;gap:12px}.text-button{min-height:44px}.danger{color:var(--color-danger)}ul{list-style:none;padding:0;margin:0}li{display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid var(--color-border);padding:10px 0}li>div{min-width:0}small{display:block}li button{flex-shrink:0}fieldset{border:0;padding:0;margin:0;display:grid;gap:12px;min-width:0}.mode-switch{display:flex;gap:24px}.mode-switch label{display:flex;gap:8px;align-items:center;min-height:44px}input[type=file]{max-width:100%}strong,span,small,p,h3{overflow-wrap:anywhere}.form-card{min-width:0}.button-row{flex-wrap:wrap}
</style>
