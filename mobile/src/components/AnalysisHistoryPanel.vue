<script setup lang="ts">
import {computed,onScopeDispose,ref,watch} from 'vue';
import {api,ApiError,getSessionGeneration} from '../core/http';
import {useAccountStore} from '../stores/account';
import {operationKey,operationLocked,lockOperation,unlockOperation,operationContext} from '../features/cases/c04Operations';
const props=defineProps<{caseId:string}>(),emit=defineEmits<{changed:[]}>(),account=useAccountStore();
const versions=ref<any[]>([]),inputs=ref<any[]>([]),historyLoading=ref(false),sourcesLoading=ref(false),historyError=ref(''),sourcesError=ref(''),busy=ref(false),consent=ref(false),source=ref(''),message=ref(''),error=ref(''),locked=ref(false);
const progressSource=ref(''),progressLoading=ref(false);
let generation=0,historyRead=0,sourcesRead=0;
const ordered=computed(()=>[...versions.value].sort((a,b)=>b.revision-a.revision));
const key=()=>operationKey(`${getSessionGeneration()}:${account.user?.id||'offline'}`,props.caseId,'source-analysis');
async function loadHistory(){const context=generation,request=++historyRead,target=props.caseId;historyLoading.value=true;historyError.value='';try{const value=await api(`/api/v1/cases/${target}/analysis-history`);if(context===generation&&request===historyRead)versions.value=Array.isArray(value)?value:[]}catch{if(context===generation&&request===historyRead)historyError.value='分析历史读取失败，请重新读取。'}finally{if(context===generation&&request===historyRead)historyLoading.value=false}}
async function loadSources(){const context=generation,request=++sourcesRead,target=props.caseId;sourcesLoading.value=true;sourcesError.value='';try{const value=await api(`/api/v1/cases/${target}/analysis-inputs`);if(context===generation&&request===sourcesRead){inputs.value=Array.isArray(value)?value:[];if(!inputs.value.some(i=>i.import_id===source.value))source.value=''}}catch{if(context===generation&&request===sourcesRead)sourcesError.value='可重用来源读取失败，请重新读取。'}finally{if(context===generation&&request===sourcesRead)sourcesLoading.value=false}}
async function latest(importId:string,context:number){
 progressLoading.value=true;
 try{const value=await api(`/api/v1/imports/${encodeURIComponent(importId)}/progress`);if(context===generation){if(value.state==='completed')emit('changed');message.value=`本次提交结果未核实。来源最新状态：${({completed:'已完成',cancelled:'已取消',failed:'失败',processing:'处理中',queued:'排队中'} as Record<string,string>)[value.state]||'待核对'}；最新进度不是本次操作回执，暂不能重新提交。`}}
 catch{if(context===generation)message.value='本次提交结果未核实，最新进度也读取失败；暂不能重新提交。'}
 finally{if(context===generation)progressLoading.value=false}
}
async function queryProgress(){if(busy.value||progressLoading.value||!progressSource.value)return;await latest(progressSource.value,generation)}
async function retry(){if(busy.value||locked.value||!consent.value||!source.value||!inputs.value.some(i=>i.import_id===source.value))return;
 const context=generation,importId=source.value,operation=key();busy.value=true;consent.value=false;error.value='';message.value='';progressSource.value=importId;lockOperation(operation,{importId});locked.value=true;
 try{const result=await api(`/api/v1/imports/${encodeURIComponent(importId)}/retry`,{method:'POST',body:JSON.stringify({consent:true})});if(context!==generation)return;
 if(result.state==='completed'){unlockOperation(operation);locked.value=false;message.value='已完成重新分析，请重新核对日期与行动。';emit('changed');await Promise.all([loadHistory(),loadSources()]);if(context===generation&&(historyError.value||sourcesError.value))message.value+=' 分析已完成，但部分信息刷新失败，请重新读取。'}
 else if(result.state==='cancelled'){unlockOperation(operation);locked.value=false;message.value='重新分析已取消。';}
 else if(result.state==='failed'){unlockOperation(operation);locked.value=false;error.value='重新分析失败，请重新选择来源并核对授权。';}
 else await latest(importId,context);
 }catch(e){if(context!==generation)return;if(e instanceof ApiError&&e.code==='RETRY_BUSY'){error.value='提交时该来源已有分析在执行，请读取进度核对。';await latest(importId,context)}else if(e instanceof ApiError&&e.status&&e.status<500||e instanceof ApiError&&e.code==='ANALYSIS_FAILED'){unlockOperation(operation);locked.value=false;error.value=e instanceof ApiError&&e.code==='RETRY_SOURCE_MISSING'?'来源已失效，请重新导入。':'重新分析被拒绝或失败，请重新核对来源。'}else await latest(importId,context)}
 finally{if(context===generation){busy.value=false;consent.value=false;source.value=''}}
}
watch(source,()=>{consent.value=false},{flush:'sync'});
watch(()=>[props.caseId,account.user?.id],()=>{++generation;versions.value=[];inputs.value=[];source.value='';consent.value=false;busy.value=false;message.value='';error.value='';locked.value=operationLocked(key());progressLoading.value=false;progressSource.value=operationContext<{importId:string}>(key())?.importId||'';if(locked.value)message.value='先前提交结果仍未核实，不能重新提交。';void loadHistory();void loadSources()},{immediate:true,flush:'sync'});
onScopeDispose(()=>{++generation});
</script>
<template><section class="surface-card" aria-label="分析版本与重试">
<h2>分析历史</h2><p>历史快照仅用于追溯，最新记录不代表当前已确认结果。</p>
<p v-if="historyLoading" role="status">正在读取分析历史…</p><p v-if="historyError" role="alert">{{historyError}} <button type="button" @click="loadHistory">重新读取历史</button></p>
<p v-if="!historyLoading&&!historyError&&!versions.length">尚无分析历史。</p>
<details v-for="(version,index) in ordered" :key="version.revision"><summary>版本 {{version.revision}} · {{version.created_at}} · {{version.candidate?.analysis_mode||'模式未记录'}} <small v-if="index===0">最新记录</small></summary><p>快照版本：{{version.candidate?.schema_version||'未记录'}}</p><p v-for="action in version.candidate?.actions||[]" :key="action.id">{{action.title}}</p><blockquote v-for="date in version.candidate?.dates||[]" :key="date.id">{{date.quote||date.raw}}</blockquote></details>
<h3>按来源重新分析</h3><p>仅使用所选来源已保存证据；保留原证据和已有步骤，旧规则不会自动删除。结果仍需重新确认，不合并多个来源。</p>
<p v-if="sourcesLoading" role="status">正在读取可重用来源…</p><p v-if="sourcesError" role="alert">{{sourcesError}} <button type="button" @click="loadSources">重新读取来源</button></p><p v-if="!sourcesLoading&&!sourcesError&&!inputs.length">没有可重用的授权来源；这不代表没有原文。</p>
<fieldset v-if="inputs.length" :disabled="busy||locked||sourcesLoading||!!sourcesError"><legend>选择一个来源（不预选）</legend><label v-for="input in inputs" :key="input.import_id"><input v-model="source" type="radio" name="analysis-source" :value="input.import_id">{{input.name||'未命名来源'}} · {{input.kind}}</label></fieldset>
<label v-if="inputs.length" class="consent-row"><input v-model="consent" type="checkbox" :disabled="busy||locked||!source||!!sourcesError">我已核对所选来源，同意使用已保存证据重新分析，并重新核对结果。</label>
<button v-if="inputs.length" class="button button--primary" type="button" :disabled="busy||locked||!source||!consent||sourcesLoading||!!sourcesError" @click="retry">{{busy?'分析中…':'重新分析所选来源'}}</button>
<button v-if="locked&&progressSource" class="button button--secondary" type="button" :disabled="busy||progressLoading" @click="queryProgress">{{progressLoading?'正在查询进度…':'再次查询进度'}}</button>
<p v-if="error" class="notice notice--danger" role="alert">{{error}}</p><p v-if="message" role="status">{{message}}</p>
</section></template>
<style scoped>section{margin-block:16px;min-width:0;overflow-wrap:anywhere}details{margin-block:12px}summary{cursor:pointer;line-height:1.65}blockquote{margin:8px 0;padding:8px;background:var(--color-surface-secondary);white-space:pre-wrap}button{margin-block:6px;max-width:100%;white-space:normal}fieldset{min-width:0;border:1px solid var(--color-border);border-radius:12px}label{display:flex;gap:10px;align-items:flex-start;margin:12px 0;line-height:1.6}input{flex-shrink:0}</style>
