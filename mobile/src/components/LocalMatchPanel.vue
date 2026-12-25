<script setup lang="ts">
import {computed,ref,onMounted,onBeforeUnmount,watch} from 'vue';
import {useAccountStore} from '../stores/account';
import {factIssueLabels} from '../services/localMatching';
import {useLocalMatchState} from '../services/localMatchState';

import {profileLabels} from '../services/profileLabels';
const props=defineProps<{resources:any;caseId:string;compact?:boolean}>(),emit=defineEmits<{evaluated:[value:string]}>();
const account=useAccountStore();
const expanded=ref<Record<string,boolean>>({});
const labels:Record<string,string>={TRUE:'已识别条件均符合',FALSE:'存在明确不符合项',UNKNOWN:'暂时无法判断'};
const rowLabels:Record<string,string>={TRUE:'符合',FALSE:'不符合',UNKNOWN:'待核对'};
const counts=computed(()=>Object.fromEntries(['TRUE','FALSE','UNKNOWN'].map(value=>[value,result.value.rows.filter((row:any)=>row.value===value).length])));
watch(()=>[props.caseId,account.user?.id],()=>{expanded.value={}},{flush:'sync'});


function issueLabel(reason:keyof typeof factIssueLabels){return factIssueLabels[reason]}
const {result,relevance,loading,error,refresh,resume}=useLocalMatchState(()=>account.user?.id||'offline',()=>props.caseId,()=>props.resources);
// Publish completion even when UNKNOWN stayed UNKNOWN while reading; a parent
// may have independently loaded a different server-side profile conclusion.
watch(()=>[relevance.value,loading.value,error.value,props.caseId] as const,
 ([value])=>emit('evaluated',value),{immediate:true,flush:'sync'});
function onWorkspaceChange(event:Event){const owner=(event as CustomEvent).detail?.owner;if(!owner||owner===(account.user?.id||'offline'))void refresh()}
function onResume(){if(!document.hidden)resume()}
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
function displayFact(field:string,value:unknown){
 if(field==='rank_percent'&&typeof value==='number')return value+'%';
 return typeof value==='string'?value:JSON.stringify(value);
}
function evidenceText(id:string){
 return props.resources.evidence?.find((e:any)=>e.id===id)?.text||'暂无可显示的原文';
}
</script>
<template>
  <section :class="['surface-card local-match',{'local-match--compact':compact}]" aria-label="本机资料关联判断" :aria-busy="loading">
    <header>
      <h2>{{compact?'资格与资料核对':'按照本机资料判断'}}</h2>
      <strong v-if="!loading&&!error" role="status" class="verdict" :data-value="relevance">{{labels[relevance]}}</strong>
    </header>
    <p v-if="loading" role="status">正在读取本机资料，读取完成后再核对条件。</p>
    <div v-else-if="error">
      <p role="alert">{{error}}</p>
      <button type="button" class="button button--secondary" @click="refresh">重新读取本机资料</button>
    </div>
    <template v-else>
      <p v-if="result.rows.length>1" class="totals">{{result.rows.length}} 项资格条件 · {{counts.TRUE}} 项符合 · {{counts.FALSE}} 项不符合 · {{counts.UNKNOWN}} 项待核对</p>
      <p v-if="!compact">兴趣偏好与资格条件分别核对。读取资料版本 {{result.revision}}，只使用已确认、未过期且适用当前事项的资料。</p>
      <p v-if="result.conflicts.length">资料冲突：{{result.conflicts.map(k=>profileLabels[k]||k).join('、')}}，相关字段按未知处理。</p>
      <p v-if="result.missingAttachments">关键附件未齐，不能认定分析完整。</p>
      <p v-if="!result.rows.length">通知缺少可计算的有证据条件，暂时无法判断资格。</p>
      <p v-if="compact&&result.rows.some((row:any)=>row.missing.length)" class="needed">待核对资料：{{[...new Set(result.rows.flatMap((row:any)=>row.missing))].map((k:any)=>profileLabels[k]||k).join('、')}}</p>
      <details v-for="row in result.rows" :key="row.id" class="rule" :open="expanded[row.id]??row.value!=='TRUE'">
        <summary @click.prevent="expanded[row.id]=!(expanded[row.id]??row.value!=='TRUE')">
          <span>{{row.label}}</span><strong class="verdict" :data-value="row.value">{{rowLabels[row.value]}}</strong>
        </summary>
        <p v-if="!row.grounded">通知依据缺失，请先核对来源。补充个人资料不能替代通知依据。</p>
        <template v-for="field in row.required" :key="field">
          <p v-if="result.facts[field]!==undefined" class="fact">已确认资料 · {{profileLabels[field]||field}}：<b>{{displayFact(field,result.facts[field])}}</b></p>
        </template>
        <p v-for="issue in row.factIssues" :key="issue.field" class="fact">{{profileLabels[issue.field]||issue.field}}：{{issueLabel(issue.reason)}}</p>
        <template v-for="id in row.ruleEvidence" :key="id">
          <details v-if="evidenceText(id).length>90" class="source-fold">
            <summary>查看通知原文</summary><blockquote>{{evidenceText(id)}}</blockquote>
          </details>
          <blockquote v-else>通知：{{evidenceText(id)}}</blockquote>
        </template>
        <details v-if="row.profileEvidence.length" class="source-fold">
          <summary>查看本机资料依据</summary>
          <blockquote v-for="a in row.profileEvidence" :key="a.id">
            {{a.scope?'仅本事项':'通用资料'}} · {{a.quote}}
          </blockquote>
        </details>
      </details>
      <p v-if="result.unsupported.length" class="unresolved">还有 {{result.unsupported.length}} 条原文条件无法计算，请核对。</p>
      <RouterLink :to="{path:'/profile',query:{case:caseId}}" class="button button--secondary">查看或修改本机资料</RouterLink>
    </template>
  </section>
</template>
<style scoped>
.local-match{min-width:0;overflow-wrap:anywhere}
.local-match--compact{padding:16px;margin:12px 0}
header,.rule>summary{display:flex;align-items:center;gap:8px}
header{justify-content:space-between;flex-wrap:wrap}
header h2{margin:0;font-size:16px;line-height:1.5}
.verdict{flex:none;padding:4px 9px;line-height:1.45;font-weight:600;font-size:12px;border-radius:20px;color:#85520c;background:#fff1d6}
.verdict[data-value=TRUE]{color:#00685d;background:#dcf4ed}
.verdict[data-value=FALSE]{color:#a63732;background:#ffebe9}
.local-match p,blockquote{font-size:14px;line-height:1.6;margin:8px 0}
.local-match .totals,.local-match .unresolved{font-size:13px;color:var(--color-text-secondary)}
.rule{margin:12px 0;background:#f4f9f8;border:1px solid #dfebe9;border-radius:12px;padding:0 12px}
summary{cursor:pointer;color:var(--color-primary-strong);font-size:14px;line-height:1.55}
.rule>summary{padding:12px 0;list-style:none;min-height:48px}
.rule>summary::-webkit-details-marker{display:none}
.rule>summary span{flex:1;min-width:0;font-weight:600}
.rule>summary::after{content:'';width:7px;height:7px;flex:none;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);margin:0 2px 3px}
.rule[open]>summary::after{transform:rotate(225deg);margin:4px 2px 0}
.rule .fact{margin:0 0 8px}
.source-fold summary{padding:10px 0;border-top:1px solid var(--color-border);min-height:44px}
blockquote{border-left:2px solid #92c8be;padding-left:10px;white-space:pre-wrap;color:var(--color-text-secondary)}
.local-match .button{font-size:14px;margin-top:4px;min-height:44px}
</style>
