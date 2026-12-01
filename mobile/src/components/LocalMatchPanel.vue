<script setup lang="ts">
import {onMounted,onBeforeUnmount,watch} from 'vue';
import {useAccountStore} from '../stores/account';
import {factIssueLabels} from '../services/localMatching';
import {useLocalMatchState} from '../services/localMatchState';
import StatusBadge from './StatusBadge.vue';
import {profileLabels} from '../services/profileLabels';
const props=defineProps<{resources:any;caseId:string;compact?:boolean}>(),emit=defineEmits<{evaluated:[value:string]}>();
const account=useAccountStore();
function issueLabel(reason:keyof typeof factIssueLabels){return factIssueLabels[reason]}
const {result,relevance,loading,error,refresh}=useLocalMatchState(()=>account.user?.id||'offline',()=>props.caseId,()=>props.resources);
// Publish completion even when UNKNOWN stayed UNKNOWN while reading; a parent
// may have independently loaded a different server-side profile conclusion.
watch(()=>[relevance.value,loading.value,error.value,props.caseId] as const,
 ([value])=>emit('evaluated',value),{immediate:true,flush:'sync'});
function onWorkspaceChange(event:Event){const owner=(event as CustomEvent).detail?.owner;if(!owner||owner===(account.user?.id||'offline'))void refresh()}
function onResume(){if(!document.hidden&&!loading.value)void refresh()}
onMounted(()=>{
 void refresh();window.addEventListener('zhishi-client-changed',onWorkspaceChange);
 window.addEventListener('focus',onResume);window.addEventListener('pageshow',onResume);
 document.addEventListener('visibilitychange',onResume);
});
onBeforeUnmount(()=>{
 window.removeEventListener('zhishi-client-changed',onWorkspaceChange);
 window.removeEventListener('focus',onResume);window.removeEventListener('pageshow',onResume);
 document.removeEventListener('visibilitychange',onResume);
});
</script>
<template><section :class="['surface-card local-match',{'local-match--compact':compact}]" aria-label="本机资料关联判断" :aria-busy="loading"><h2>{{compact?'资格与资料核对':'按照本机资料判断'}}</h2><StatusBadge :value="relevance"/>
<p v-if="loading" role="status">正在读取本机资料，读取完成后再核对条件。</p>
<div v-else-if="error"><p role="alert">{{error}}</p><button type="button" class="button button--secondary" @click="refresh">重新读取本机资料</button></div>
<template v-else><p v-if="!compact">读取资料版本 {{result.revision}}；只使用已确认、未过期且适用当前事项的资料。</p><p v-if="result.conflicts.length">资料冲突：{{result.conflicts.map(k=>profileLabels[k]||k).join('、')}}，相关字段按未知处理。</p><p v-if="result.missingAttachments">关键附件未齐，不能认定分析完整。</p><p v-if="result.unsupported.length">还有 {{result.unsupported.length}} 条原文条件无法计算，请核对。</p><p v-if="!result.rows.length">通知缺少可计算的有证据条件，不能据此认定相关。</p><p v-if="compact&&result.rows.some((row:any)=>row.missing.length)">待核对资料：{{[...new Set(result.rows.flatMap((row:any)=>row.missing))].map((k:any)=>profileLabels[k]||k).join('、')}}</p><component :is="compact?'details':'div'"><summary v-if="compact">查看判断依据与资料</summary><article v-for="row in result.rows" :key="row.id"><h3>{{row.label}} · {{row.value}}</h3><p v-if="!row.grounded">通知依据缺失，请先核对来源；补充个人资料不能替代通知依据。</p><ul v-if="row.factIssues.length"><li v-for="issue in row.factIssues" :key="issue.field">{{profileLabels[issue.field]||issue.field}}：{{issueLabel(issue.reason)}}</li></ul><blockquote v-for="id in row.ruleEvidence" :key="id">通知：{{resources.evidence.find((e:any)=>e.id===id)?.text}}</blockquote><blockquote v-for="a in row.profileEvidence" :key="a.id">本机资料：{{a.quote}} · {{a.scope||'通用'}}</blockquote></article><RouterLink :to="{path:'/profile',query:{case:caseId}}" class="button button--secondary">查看修改本机资料</RouterLink></component></template></section></template>
<style scoped>.local-match--compact{padding:16px;margin:12px 0}.local-match--compact h2{display:inline;font-size:15px;margin-right:10px}.local-match--compact>p{font-size:13px;line-height:1.6;margin:6px 0}summary{cursor:pointer;padding:8px 0;font-size:14px;color:var(--color-primary,#008a79)}blockquote{margin:8px 0;overflow-wrap:anywhere}article{border-top:1px solid #ddd;padding:8px 0}</style>
