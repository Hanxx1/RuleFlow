<script setup lang="ts">
import {RouterLink} from 'vue-router';
import type {CandidateReviewController} from './candidateReviewState';
const props=defineProps<{controller:CandidateReviewController}>();
const state=props.controller.state;
function actionChanged(id:string){const draft=state.drafts[id];if(draft.action==='ignore')draft.source_refs=[];if(draft.action!=='link_case')draft.target_case_id=null}
</script>

<template>
 <section class="candidate-review">
  <p>核对已保存的候选及原句。保存选择不会创建事项或任务；联网生成暂不开放。</p>
  <button type="button" class="button button--secondary" :disabled="state.loading||!!state.saving" @click="controller.load()">{{state.loading?'正在读取…':'重新读取并核对'}}</button>
  <p v-if="state.error" role="alert" class="notice notice--danger">{{state.error}}</p>
  <p v-if="state.notice" role="status" class="notice">{{state.notice}}</p>
  <p v-if="state.targetError" class="notice notice--warning">{{state.targetError}}</p>
  <p v-if="!state.loading&&!state.error&&!state.data">此批次尚未保存候选。读取不会触发生成，也不会用旧单事项结果代替。</p>
  <template v-if="state.data">
   <p>分析版本 {{state.data.analysis_version}} · {{state.data.candidates.length}} 项候选</p>
   <p v-if="state.data.review_required" class="notice notice--warning">来源或分析版本已变化，以下为历史候选，仅供核对，暂不能保存草稿。</p>
   <p v-if="!state.data.candidates.length">最新分析没有可办理候选，不回退显示旧版本。</p>
   <details v-if="state.data.candidates.length"><summary>查找要关联的已有事项</summary><label>事项名称<input v-model="state.targetQuery" maxlength="200" /></label><button class="button button--secondary" type="button" :disabled="state.loading||state.targetLoading||!!state.saving" @click="controller.searchTargets()">{{state.targetLoading?'正在搜索…':'搜索已有事项'}}</button><p>每次显示最多100项，可输入名称缩小范围；已完成或归档的事项不可选。</p></details>
   <article v-for="row in state.data.candidates" :key="row.id" class="surface-card candidate-card">
    <h2>{{row.candidate.title}}</h2><p v-if="row.candidate.summary">{{row.candidate.summary}}</p>
    <p>资格：待核对</p>
    <template v-if="row.confirmation">
     <p>{{row.confirmation.action==='ignore'?'已正式忽略此候选':'此候选已正式确认'}}，核对草稿不可再修改。</p>
     <RouterLink v-if="row.confirmation.case_id" class="button button--secondary" :to="`/cases/${encodeURIComponent(row.confirmation.case_id)}/analysis`">打开事项</RouterLink>
    </template>
    <fieldset :disabled="!!row.confirmation||state.data.review_required||state.loading||!!state.saving||state.blocked">
     <legend>核对选择</legend>
     <label>事项标题<input v-model="state.drafts[row.id].title" maxlength="300" /></label>
     <label>处理方式<select v-model="state.drafts[row.id].action" @change="actionChanged(row.id)">
      <option v-if="row.candidate.kind==='case'" value="create_case">新建事项草稿</option>
      <option v-if="row.candidate.kind==='case'" value="link_case">关联已有事项</option>
      <option value="ignore">暂不办理（草稿）</option>
     </select></label>
     <label v-if="state.drafts[row.id].action==='link_case'">关联到哪一事项<select v-model="state.drafts[row.id].target_case_id">
      <option :value="null">请选择当前账户的已有事项</option>
      <option v-if="state.drafts[row.id].target_case_id&&!state.targets.some(target=>target.id===state.drafts[row.id].target_case_id)" :value="state.drafts[row.id].target_case_id" disabled>原目标当前不可选，请重新核对</option>
      <option v-for="target in state.targets" :key="target.id" :value="target.id">{{target.title}}</option>
     </select></label>
     <div v-for="ref in row.candidate.source_refs" :key="ref" class="candidate-evidence">
      <label v-if="state.drafts[row.id].action!=='ignore'"><input v-model="state.drafts[row.id].source_refs" type="checkbox" :value="ref" />选用此来源</label>
      <blockquote v-for="(quote,index) in row.candidate.references.filter(item=>item.source_ref===ref)" :key="index">
       {{quote.quote}}<small>{{quote.document_id?'已保存文档原句':'已保存文字原句'}}{{quote.line_id?' · 可定位原文行':''}}</small>
      </blockquote>
     </div>
     <button type="button" class="button button--primary" :disabled="!controller.canSave(row)" @click="controller.save(row.id)">{{state.saving===row.id?'正在保存…':'保存核对草稿'}}</button>
     <button type="button" class="button button--secondary" @click="controller.discard(row.id)">撤销未保存修改</button>
    </fieldset>
    <p v-if="!row.confirmation">此处只保存草稿；正式事项确认入口尚未接通。行动确认后才会生成任务。</p>
   </article>
  </template>
  <section v-if="state.retained.length" class="surface-card"><h2>旧版本保留的输入</h2><p>这些输入未自动套用到新候选，请人工对照。</p><p v-for="(draft,index) in state.retained" :key="index">{{draft.title}} · {{draft.action==='ignore'?'暂不办理':draft.action==='link_case'?'关联事项':'新建事项'}}</p></section>
 </section>
</template>

<style scoped>
.candidate-review{display:grid;gap:12px;min-width:0}.candidate-card{min-width:0;overflow-wrap:anywhere}
fieldset{display:grid;gap:12px;border:0;padding:0;min-width:0}label{display:grid;gap:6px}input:not([type=checkbox]),select{width:100%;max-width:100%;box-sizing:border-box;padding:10px;border:1px solid #cbd5e1;border-radius:8px;background:var(--surface,#fff);color:inherit}
.candidate-evidence label{display:flex;align-items:center}blockquote{margin:8px 0;padding:8px 12px;border-left:3px solid #94a3b8;white-space:pre-wrap;overflow-wrap:anywhere}small{display:block;margin-top:6px}
</style>
