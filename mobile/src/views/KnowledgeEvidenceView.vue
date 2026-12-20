<script setup lang="ts">
import {computed,onBeforeUnmount,ref,watch} from 'vue';
import {useRoute} from 'vue-router';
import {useAccountStore} from '../stores/account';
import {useCasesStore} from '../features/cases/store';
import AppHeader from '../components/AppHeader.vue';
import AppState from '../components/AppState.vue';
import AppBottomSheet from '../components/AppBottomSheet.vue';
import CaseContextHeader from '../components/CaseContextHeader.vue';
import EvidenceLink from '../components/EvidenceLink.vue';
import EvidenceBottomSheet from '../components/EvidenceBottomSheet.vue';
import KnowledgeSource from '../features/knowledge/KnowledgeSource.vue';
import {knowledgeRequest as request,knowledgeError,uncertain,isKnowledgeEvidence} from '../features/knowledge/knowledgeUi';

const route=useRoute(),account=useAccountStore(),cases=useCasesStore();
const id=computed(()=>String(route.params.id)),real=computed(()=>account.signedIn&&!id.value.startsWith('demo-'));
const item=ref<any>(null),resources=ref<any>(null),loading=ref(false),error=ref('');
const knowledge=ref<any>(null),knowledgeLoading=ref(false),knowledgeErrorText=ref('');
const active=ref<any>(null),evidenceOpen=ref(false),target=ref<any>(null),attaching=ref(false),attachError=ref(''),attachUnknown=ref(false);
const receipt=ref<any>(null),linked=ref<any>(null),readLoading=ref(false),readError=ref('');
const savedKnowledge=computed(()=>(resources.value?.evidence||[]).filter(isKnowledgeEvidence));
const notificationRules=computed(()=>(resources.value?.rules||[]).filter((rule:any)=>!rule.evidence_ids?.length||rule.evidence_ids.some((key:string)=>!savedKnowledge.value.some((e:any)=>e.id===key))));
let epoch=0,resourceRun=0,knowledgeRun=0;
const valid=(e:number)=>e===epoch;
watch([id,()=>account.user?.id],()=>{epoch++;resourceRun++;knowledgeRun++;item.value=null;resources.value=null;knowledge.value=null;loading.value=false;knowledgeLoading.value=false;error.value='';knowledgeErrorText.value='';active.value=null;evidenceOpen.value=false;target.value=null;attaching.value=false;attachUnknown.value=false;attachError.value='';receipt.value=null;linked.value=null;readError.value='';readLoading.value=false;void load();void loadKnowledge()},{immediate:true,flush:'sync'});
onBeforeUnmount(()=>{epoch++});
async function load(){const e=epoch,r=++resourceRun,caseId=id.value;loading.value=true;error.value='';try{
  let data:any,details:any;
  if(caseId.startsWith('demo-')){await cases.loadOne(caseId);if(!valid(e))return;await cases.loadResources(caseId);data=cases.selected;details=cases.resources}
  else if(account.signedIn){[data,details]=await Promise.all([request(`/api/v1/cases/${encodeURIComponent(caseId)}`),request(`/api/v1/cases/${encodeURIComponent(caseId)}/resources`)])}
  else return;
  if(valid(e)&&r===resourceRun){item.value=data;resources.value=details}
}catch(err){if(valid(e)&&r===resourceRun){error.value=knowledgeError(err);resources.value=null;item.value=null}}finally{if(valid(e)&&r===resourceRun)loading.value=false}}
async function loadKnowledge(){if(!real.value)return;const e=epoch,r=++knowledgeRun;knowledgeLoading.value=true;knowledgeErrorText.value='';knowledge.value=null;try{const data=await request(`/api/v1/cases/${encodeURIComponent(id.value)}/knowledge-evidence`);if(valid(e)&&r===knowledgeRun)knowledge.value=data}catch(err){if(valid(e)&&r===knowledgeRun)knowledgeErrorText.value=knowledgeError(err)}finally{if(valid(e)&&r===knowledgeRun)knowledgeLoading.value=false}}
function show(rule:any){active.value=resources.value?.evidence?.find((e:any)=>rule.evidence_ids?.includes(e.id))||null;evidenceOpen.value=Boolean(active.value)}
function askAttach(source:any){if(!real.value||attaching.value||attachUnknown.value||readLoading.value)return;target.value=source;attachError.value=''}
function closeAttach(){if(!attaching.value)target.value=null}
async function readEvidence(){
  if(!receipt.value||readLoading.value)return;const e=epoch,evidenceId=receipt.value.evidence_id,caseId=id.value;resourceRun++;readLoading.value=true;loading.value=false;readError.value='';linked.value=null;
  try{const data=await request(`/api/v1/cases/${encodeURIComponent(caseId)}/resources`);if(!valid(e))return;const found=data.evidence?.find((entry:any)=>entry.id===evidenceId);resources.value=data;if(!found)throw Error('服务端回读中未找到本次 evidence_id，请稍后重新读取。');linked.value=found}
  catch(err){if(valid(e))readError.value=knowledgeError(err)}finally{if(valid(e))readLoading.value=false}
}
async function attach(){
  if(!target.value||!real.value||attaching.value||attachUnknown.value)return;const e=epoch,source=target.value,caseId=id.value;attaching.value=true;attachError.value='';receipt.value=null;linked.value=null;readError.value='';
  try{const data=await request(`/api/v1/cases/${encodeURIComponent(caseId)}/knowledge/${encodeURIComponent(source.id)}/attach`,{method:'POST',body:JSON.stringify({consent:true})});if(!valid(e))return;if(!data.evidence_id)throw Error('缺少关联回执');receipt.value=data;target.value=null;await readEvidence()}
  catch(err){if(valid(e)){attachUnknown.value=uncertain(err);attachError.value=attachUnknown.value?'关联结果未知，请前往事项核对已有依据；当前页面暂停关联，不会自动重发。':knowledgeError(err);if((err as any)?.status===404){knowledge.value=null;void loadKnowledge()}}}
  finally{if(valid(e))attaching.value=false}
}
</script>
<template><div class="page page--product knowledge-evidence">
  <AppHeader title="规则依据" :back-to="{path:'/cases/'+id}"/>
  <AppState v-if="!account.signedIn&&!id.startsWith('demo-')" title="登录后查看事项依据"><RouterLink to="/auth/login" class="button button--primary">登录</RouterLink></AppState>
  <p v-if="loading" role="status">正在读取通知依据…</p><div v-if="error" role="alert" class="notice notice--danger">{{error}}<button class="text-button" @click="load">重新读取</button></div>
  <CaseContextHeader v-if="item" :item="item" compact/>
  <section v-if="resources" class="surface-card" aria-label="当前通知依据"><h2>当前通知依据</h2><div v-if="notificationRules.length" class="notification-rules"><article v-for="rule in notificationRules" :key="rule.id"><div><strong>{{rule.label}}</strong><small>{{rule.evidence_ids?.length||0}} 条原文引用</small></div><EvidenceLink v-if="rule.evidence_ids?.length" @open="show(rule)"/></article></div><p v-else class="secondary">当前通知没有返回已确认规则，不能据此认定没有办理要求。</p></section>
  <section v-if="account.signedIn||id.startsWith('demo-')" class="surface-card" aria-label="匹配知识条款"><div class="section-heading"><h2>匹配知识条款</h2><button v-if="real" class="text-button" :disabled="knowledgeLoading||attaching" @click="loadKnowledge">刷新</button></div>
    <p v-if="!real" class="secondary">离线示例仅展示已有通知依据，不混入账户知识条款。</p>
    <p v-else-if="knowledgeLoading" role="status">正在检索知识条款…</p>
    <div v-if="knowledgeErrorText" class="notice notice--danger" role="alert">{{knowledgeErrorText}}<button class="text-button" @click="loadKnowledge">重试检索</button></div>
    <p v-if="knowledge?.status==='unavailable'" class="notice notice--warning">当前知识来源不可用：{{knowledge.reason==='knowledge_provider_not_configured'?'当前账户没有可检索索引，请先导入资料。':knowledge.reason||'服务暂不可用'}}。通知依据仍可单独核对。</p>
    <p v-else-if="knowledge?.status==='available'&&!knowledge.items?.length" class="secondary">没有匹配到相关条款。可继续核对通知原文，或导入相关资料。</p>
    <KnowledgeSource v-for="source in knowledge?.status==='available'?knowledge.items:[]" :key="source.id" :item="source"><button v-if="real&&source.match_type==='local_tfidf_bigram'" class="button button--secondary" :disabled="attaching||attachUnknown||readLoading" @click="askAttach(source)">核对并关联条款</button></KnowledgeSource>
    <RouterLink class="text-link" to="/knowledge">打开知识库</RouterLink>
  </section>
  <p v-if="attachError&&!target" role="alert" class="notice notice--danger">{{attachError}}</p>
  <section v-if="receipt" class="surface-card" aria-label="关联结果" aria-live="polite"><h2>{{receipt.already_attached?'此前已经关联':'条款关联成功'}}</h2><p>关联不代表已符合资格。请重新核对资格、日期及行动步骤。</p><p class="secondary">证据标识：{{receipt.evidence_id}}</p><p v-if="readLoading" role="status">正在回读关联证据…</p><div v-if="readError" role="alert" class="notice notice--warning">关联已收到成功回执，但证据回读失败：{{readError}}<button class="text-button" :disabled="readLoading" @click="readEvidence">重新读取证据</button></div><template v-if="linked"><h3>{{linked.source_name}}</h3><blockquote>{{linked.text}}</blockquote><p>{{linked.locator}}</p><EvidenceLink @open="active=linked;evidenceOpen=true"/></template><RouterLink class="button button--primary" :to="'/cases/'+id+'/analysis'">前往事项核对</RouterLink></section>
  <RouterLink v-else-if="attachUnknown" class="button button--secondary" :to="'/cases/'+id+'/analysis'">前往事项核对</RouterLink>
  <section v-if="savedKnowledge.length" class="surface-card" aria-label="已关联知识依据"><h2>已关联知识依据</h2><p class="secondary">已保存到事项的原文证据，独立于当前检索结果。</p><article v-for="entry in savedKnowledge" :key="entry.id" class="saved-evidence"><h3>{{entry.source_name}}</h3><blockquote>{{entry.text}}</blockquote><EvidenceLink @open="active=entry;evidenceOpen=true"/></article></section>
  <AppBottomSheet v-if="target" :open="Boolean(target)" title="确认关联知识条款" @close="closeAttach"><KnowledgeSource v-if="target" :item="target"/><p>确认后，原文将进入当前事项 Evidence。原有核对可能失效，事项需要重新评估；资格、日期及行动步骤均需重新核对。关联不代表你已经符合资格。</p><p v-if="attachError" class="notice notice--danger" role="alert">{{attachError}}</p><div class="button-row"><button class="button button--secondary" :disabled="attaching" @click="closeAttach">取消</button><button class="button button--primary" :disabled="attaching||attachUnknown" @click="attach">{{attaching?'正在关联…':'确认关联'}}</button></div></AppBottomSheet>
  <EvidenceBottomSheet v-if="evidenceOpen" :open="evidenceOpen" :evidence="active" @close="evidenceOpen=false"/>
</div></template>
<style scoped>
.knowledge-evidence{display:grid;gap:var(--space-4)}h2{font-size:var(--text-section)}h3{font-size:var(--text-card)}.secondary,small{color:var(--color-text-secondary)}.section-heading{display:flex;align-items:center;justify-content:space-between;gap:12px}.text-button{min-height:44px}.notification-rules article{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid var(--color-border)}.notification-rules article>div{min-width:0}small{display:block}blockquote{margin:12px 0;border-left:3px solid var(--color-primary);padding-left:12px;white-space:pre-wrap;line-height:1.7}.surface-card,article{min-width:0}strong,p,blockquote,h3{overflow-wrap:anywhere}.button-row{flex-wrap:wrap}.saved-evidence{padding:12px 0;border-bottom:1px solid var(--color-border)}
</style>
