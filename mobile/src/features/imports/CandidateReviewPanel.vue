<script setup lang="ts">
import {computed,ref,watch} from 'vue';
import {RouterLink} from 'vue-router';
import AppState from '../../components/AppState.vue';
import type {CandidateReviewController} from './candidateReviewState';
import type {CandidateConfirmationController} from './candidateConfirmationState';
import {sameCandidateDecision,type SavedCandidate} from './candidateSets';
const props=defineProps<{controller:CandidateReviewController;confirmation?:CandidateConfirmationController}>();
const state=props.controller.state;
const expanded=ref<Record<string,boolean>>({}),confirmingId=ref('');
const confirmationRow=computed(()=>state.data?.candidates.find(row=>row.id===confirmingId.value));
const stats=computed(()=>{
 const rows=state.data?.candidates||[];
 return {confirmed:rows.filter(row=>row.confirmation).length,saved:rows.filter(row=>!row.confirmation&&row.decision).length,pending:rows.filter(row=>!row.confirmation&&!row.decision).length};
});
watch(()=>state.data?.id,()=>{expanded.value={};confirmingId.value=''});
function actionChanged(id:string){
 const draft=state.drafts[id];
 if(draft.action==='ignore')draft.source_refs=[];
 if(draft.action!=='link_case')draft.target_case_id=null;
}
function status(row:SavedCandidate){
 if(row.confirmation)return row.confirmation.action==='ignore'?'已正式忽略':'已正式确认';
 if(state.confirmationLocks[row.id])return '确认结果待核实';
 if(state.saving===row.id)return '保存中';
 if(props.controller.isDirty(row))return '未保存修改';
 return row.decision?'草稿已保存':'待核对';
}
const actionLabel=(action:string)=>({create_case:'新建事项',link_case:'关联已有事项',ignore:'暂不办理'}[action]||'尚未选择');
function ready(row:SavedCandidate){return !!row.decision&&props.controller.canSave(row)&&sameCandidateDecision(state.drafts[row.id],row.decision)}
function openConfirmation(row:SavedCandidate){if(ready(row)){props.confirmation!.state.consent[row.id]=false;confirmingId.value=row.id;window.scrollTo({top:0})}}
function closeConfirmation(){if(!state.confirming){if(props.confirmation&&confirmingId.value)props.confirmation.state.consent[confirmingId.value]=false;confirmingId.value=''}}
function discardRetained(index:number){if(window.confirm('确定放弃这份未保存输入吗？此操作不会更改已正式处理的候选。'))props.controller.discardRetained(index)}
const sourceRoute=computed(()=>`/imports/${encodeURIComponent(state.data?.batch_id||'')}/sources`);
</script>

<template>
 <section class="candidate-review" aria-label="已保存候选核对">
  <section v-if="confirmationRow&&confirmation" class="surface-card confirmation-page" aria-label="正式确认核对">
   <button type="button" class="text-button" :disabled="!!state.confirming" @click="closeConfirmation">← 返回候选核对</button>
   <h2>正式确认此项</h2>
   <h3>{{confirmationRow.decision?.title}}</h3>
   <p>处理方式：{{actionLabel(confirmationRow.decision?.action||'')}}</p>
   <p v-if="confirmationRow.decision?.target_case_id">关联目标：{{state.targets.find(target=>target.id===confirmationRow?.decision?.target_case_id)?.title||'目标名称暂不可读取'}}<br>事项标识：{{confirmationRow.decision.target_case_id}}</p>
   <h3>本次选用的原文依据</h3>
   <div v-for="sourceRef in confirmationRow.decision?.source_refs" :key="sourceRef" class="candidate-evidence">
    <p>来源引用：{{sourceRef}}</p>
    <blockquote v-for="(quote,index) in confirmationRow.candidate.references.filter(item=>item.source_ref===sourceRef)" :key="index">{{quote.quote}}<small>来源标识：{{quote.source_id}}</small></blockquote>
   </div>
   <p v-if="confirmationRow.decision?.action==='ignore'">正式忽略将锁定此候选，不创建事项。</p>
   <p v-else>将{{confirmationRow.decision?.action==='link_case'?'关联已有事项':'新建事项'}}并锁定此候选。之后仍需打开事项核对日期与行动；此操作不会直接创建 Task。</p>
   <p v-if="!ready(confirmationRow)&&!confirmationRow.confirmation" class="notice notice--warning">草稿尚未核实或当前不可确认，请返回核对。未知请求请查询原回执。</p>
   <template v-if="!confirmationRow.confirmation">
    <label class="consent-row"><input v-model="confirmation.state.consent[confirmationRow.id]" type="checkbox" :disabled="!ready(confirmationRow)" />我已核对标题、来源和处理方式，同意正式执行此项</label>
    <button type="button" class="button button--primary" :disabled="!confirmation.canConfirm(confirmationRow)" @click="confirmation.confirm(confirmationRow.id)">{{state.confirming===confirmationRow.id?'正在提交并核实…':confirmationRow.decision?.action==='ignore'?'正式忽略此项':'确认此项'}}</button>
   </template>
   <p v-else class="notice notice--success" role="status">{{status(confirmationRow)}}，核对草稿已锁定。</p>
   <RouterLink v-if="confirmationRow.confirmation?.case_id" class="button button--secondary" :to="`/cases/${encodeURIComponent(confirmationRow.confirmation.case_id)}/analysis`">打开事项，继续核对日期与行动</RouterLink>
  </section>
  <template v-else>
   <section class="batch-context" aria-label="批次与版本">
    <p v-if="state.data" class="version-label">分析版本 {{state.data.analysis_version}} · 来源批次修订 {{state.data.batch_revision}}</p>
    <p v-if="state.data" class="batch-id">批次标识：{{state.data.batch_id}}</p>
    <p v-if="state.data">{{state.data.candidates.length}} 项候选 · 待核对 {{stats.pending}} · 已保存 {{stats.saved}} · 已确认 {{stats.confirmed}}</p>
    <div v-if="state.knownSets.length>1" class="button-row" aria-label="已读取版本"><button v-for="version in state.knownSets.filter(item=>item.id!==state.data?.id)" :key="version.id" class="text-button" type="button" :disabled="state.loading||!!state.saving||!!state.confirming" @click="controller.load(version.id)">查看已读取版本 {{version.version}}</button></div>
    <p class="supporting">核对已保存的候选及原句。保存选择不会创建事项或任务。</p>
    <div class="button-row">
     <button type="button" class="button button--secondary" :disabled="state.loading||!!state.saving||!!state.confirming" @click="controller.reloadCurrent()">{{state.loading?'正在读取…':'重新读取并核对'}}</button>
     <button v-if="state.data" type="button" class="text-button" :disabled="state.loading||!!state.saving||!!state.confirming" @click="controller.load()">手动读取最新版本</button>
    </div>
   </section>
   <AppState v-if="state.loading&&!state.data" kind="loading" title="正在读取已保存候选" />
   <AppState v-else-if="!state.error&&!state.data" title="此批次尚未保存候选" description="读取不会触发生成，也不会用临时预览或旧单事项结果代替。">
    <RouterLink class="button button--secondary" :to="`/imports/${encodeURIComponent(controller.batchId())}/sources`">返回来源批次</RouterLink>
   </AppState>
   <template v-if="state.data">
    <p v-if="state.data.review_required" class="notice notice--warning">来源或分析版本已变化，以下候选暂不能保存或发起新确认。</p>
    <p v-if="state.data.review_reasons.includes('CANDIDATE_SET_SUPERSEDED')" class="notice notice--warning">历史版本：已被新候选版本替代。可手动读取最新版本，旧决策不会自动继承。</p>
    <p v-if="state.data.review_reasons.includes('CANDIDATE_SOURCE_STALE')" class="notice notice--warning">服务端标记来源已变化或无法核实，请返回来源批次核对。</p>
    <p v-if="!state.data.candidates.length">最新分析没有可办理候选，不回退显示旧版本。</p>
    <article v-for="(row,index) in state.data.candidates" :key="row.id" class="surface-card candidate-card">
     <div class="candidate-heading"><span class="candidate-number">候选 {{index+1}}</span><span class="review-status" role="status">{{status(row)}}</span></div>
     <h2>{{row.confirmation?(row.decision?.title||row.candidate.title):(state.drafts[row.id]?.title||row.candidate.title)}}</h2>
     <p class="candidate-summary">{{row.candidate.summary||'暂无候选内容摘要，请核对原文依据。'}}</p>
     <p class="evidence-summary">原文依据：{{row.candidate.references[0]?.quote||'缺少可核对的原文引用'}}</p>
     <button type="button" class="text-button expand-button" :aria-expanded="!!expanded[row.id]" :aria-controls="`candidate-${row.id}`" @click="expanded[row.id]=!expanded[row.id]">{{expanded[row.id]?'收起详情':'展开核对详情'}}</button>
     <div v-show="expanded[row.id]" :id="`candidate-${row.id}`" class="candidate-details">
      <section><h3>候选内容 · 只读</h3><p class="full-content">{{row.candidate.summary||'暂无候选内容，请核对原文。'}}</p><p class="supporting">原始标题：{{row.candidate.title}} · 资格：待核对</p></section>
      <section><h3>原文依据 · 只读</h3>
       <p v-if="!row.candidate.references.length" class="notice notice--warning">缺少可核对的原文引用，来源读取情况尚未核实。</p>
       <div v-for="sourceId in [...new Set(row.candidate.references.map(item=>item.source_id))]" :key="sourceId" class="candidate-evidence">
        <p class="source-name">来源标识：{{sourceId}}</p>
        <blockquote v-for="(quote,quoteIndex) in row.candidate.references.filter(item=>item.source_id===sourceId)" :key="quoteIndex">{{quote.quote}}<small>引用：{{quote.source_ref}} · {{quote.document_id?'文档原句':'文字原句'}}{{quote.line_id?' · 含原文行标识':''}}</small></blockquote>
       </div>
       <p class="supporting">以上为候选保存的引用；当前接口未提供原文件可读取状态。</p>
      </section>
      <template v-if="row.confirmation"><p class="notice notice--success">{{status(row)}}，核对草稿不可再修改。</p><RouterLink v-if="row.confirmation.case_id" class="button button--secondary" :to="`/cases/${encodeURIComponent(row.confirmation.case_id)}/analysis`">打开事项</RouterLink></template>
      <fieldset :disabled="!!row.confirmation||state.data.review_required||state.loading||!!state.saving||state.blocked||!!state.confirming||!!state.confirmationLocks[row.id]">
       <legend>核对选择</legend>
       <label>事项标题<input v-model="state.drafts[row.id].title" maxlength="300" /></label>
       <div class="action-options" role="radiogroup" :aria-label="`候选 ${index+1} 处理方式`">
        <label v-if="row.candidate.kind==='case'" class="action-option"><input v-model="state.drafts[row.id].action" type="radio" :name="`action-${row.id}`" value="create_case" @change="actionChanged(row.id)" /><span>新建事项<small>保存草稿后，再正式确认</small></span></label>
        <label v-if="row.candidate.kind==='case'" class="action-option"><input v-model="state.drafts[row.id].action" type="radio" :name="`action-${row.id}`" value="link_case" @change="actionChanged(row.id)" /><span>关联已有事项<small>由你选择一个可访问的目标</small></span></label>
        <label class="action-option"><input v-model="state.drafts[row.id].action" type="radio" :name="`action-${row.id}`" value="ignore" @change="actionChanged(row.id)" /><span>暂不办理<small>正式忽略需另行确认</small></span></label>
       </div>
       <section v-if="state.drafts[row.id].action==='link_case'" class="target-selector">
        <label>搜索已有事项<input v-model="state.targetQuery" type="search" maxlength="200" @keydown.enter.prevent="controller.searchTargets()" /></label>
        <button class="button button--secondary" type="button" :disabled="state.targetLoading" @click="controller.searchTargets()">{{state.targetLoading?'正在搜索…':'搜索已有事项'}}</button>
        <p v-if="state.targetError" role="alert" class="notice notice--warning">{{state.targetError}}</p>
        <label>关联到哪一事项<select v-model="state.drafts[row.id].target_case_id"><option :value="null">请选择当前账户的已有事项</option><option v-if="state.drafts[row.id].target_case_id&&!state.targets.some(target=>target.id===state.drafts[row.id].target_case_id)" :value="state.drafts[row.id].target_case_id" disabled>原目标当前不可选，请重新核对</option><option v-for="target in state.targets" :key="target.id" :value="target.id">{{target.title}}</option></select></label>
        <p class="supporting">最多显示100项，可搜索名称；已完成或归档的事项不可选。</p>
       </section>
       <p v-if="state.drafts[row.id].action==='ignore'" class="notice">保存“暂不办理”只记录草稿；正式忽略后才锁定候选。</p>
       <section v-else-if="state.drafts[row.id].action"><h3>本次选用来源</h3><label v-for="sourceRef in row.candidate.source_refs" :key="sourceRef" class="source-choice"><input v-model="state.drafts[row.id].source_refs" type="checkbox" :value="sourceRef" />{{sourceRef}}</label></section>
       <div class="button-row"><button type="button" class="button button--primary" :disabled="!controller.canSave(row)" @click="controller.save(row.id)">{{state.saving===row.id?'正在保存…':'保存核对草稿'}}</button><button type="button" class="button button--secondary" :disabled="!controller.isDirty(row)" @click="controller.discard(row.id)">撤销未保存修改</button></div>
      </fieldset>
      <section v-if="confirmation&&!row.confirmation" class="confirmation-actions"><p>先保存核对草稿，再逐项确认。新建或关联事项后，还需核对日期与行动；行动确认后才会生成任务。</p><button type="button" class="button button--primary" :disabled="!ready(row)" @click="openConfirmation(row)">前往正式确认</button></section>
     </div>
    </article>
    <RouterLink class="text-link" :to="sourceRoute">返回来源批次</RouterLink>
   </template>
  </template>
  <p v-if="state.error" role="alert" class="notice notice--danger">{{state.error}}</p>
  <p v-if="state.notice" role="status" class="notice">{{state.notice}}</p>
  <section v-if="confirmation" aria-label="正式确认结果" class="confirmation-results">
   <p v-if="confirmation.state.error" role="alert" class="notice notice--danger">{{confirmation.state.error}}</p>
   <p v-if="confirmation.state.notice" role="status" class="notice notice--success">{{confirmation.state.notice}}</p>
   <p v-for="receipt in confirmation.state.receipts" :key="receipt.operation_key">{{receipt.action==='ignore'?'已正式忽略':'已取得成功回执'}} · 分析版本 {{receipt.analysis_version}} <RouterLink v-if="receipt.case_id&&!confirmationRow" class="text-link" :to="`/cases/${encodeURIComponent(receipt.case_id)}/analysis`">继续核对事项行动</RouterLink></p>
   <article v-for="pending in confirmation.state.pending" :key="pending.request.operation_key" class="surface-card pending-request"><h2>待核实的确认请求</h2><p v-if="pending.retry_blocked" class="notice notice--warning">原操作键与请求内容冲突，已停止重试；可查询原回执并交由维护人员核实。</p><p>{{actionLabel(pending.request.action)}} · 分析版本 {{pending.request.expected_analysis_version}}</p><p>已保留原请求。未查到回执不代表执行失败；请查询原回执，必要时按原键重试。</p><div class="button-row"><button type="button" class="button button--secondary" :disabled="!!confirmation.state.busy||state.loading||!!state.saving" @click="confirmation.recover(pending.request.operation_key)">查询原回执</button><button type="button" class="button button--secondary" :disabled="!!confirmation.state.busy||state.loading||!!state.saving||confirmation.state.conflicts.includes(pending.request.operation_key)" @click="confirmation.recover(pending.request.operation_key,true)">按原键重试确认</button></div></article>
  </section>
  <section v-if="state.retained.length" class="surface-card retained-inputs" aria-label="保留的未保存输入">
   <h2>保留的未保存输入</h2><p>以下内容未执行，也未套用到正式结果。请人工对照；离开前仍会提示未保存修改。</p>
   <article v-for="(draft,index) in state.retained" :key="index" class="retained-input">
    <h3>{{draft.title}}</h3><p>{{draft.reason==='remote_confirmation'?'候选已在其他位置正式处理':'候选版本已切换'}} · {{actionLabel(draft.action)}}</p>
    <p class="supporting">集合：{{draft.set_id||'上下文缺失'}} · 候选：{{draft.candidate_id}}<template v-if="draft.analysis_version!==null"> · 分析版本 {{draft.analysis_version}}</template></p>
    <p v-if="draft.target_case_id">未执行的关联目标标识：{{draft.target_case_id}}</p>
    <p>未执行的来源选择：{{draft.source_refs.join('、')||'未选用来源'}}</p>
    <button type="button" class="button button--secondary" :disabled="state.loading||!!state.saving||!!state.confirming" @click="discardRetained(index)">放弃这份未保存输入</button>
   </article>
  </section>
 </section>
</template>

<style scoped>
.candidate-review,.candidate-details,.confirmation-page,.confirmation-results,.target-selector{display:grid;gap:var(--space-4);min-width:0}
.candidate-review :is(h2,h3,p,blockquote,small,span){overflow-wrap:anywhere;min-width:0}
.candidate-review h2{font-size:var(--text-section)}.candidate-review h3{font-size:var(--text-card)}
.candidate-review p{margin:0}.supporting,.batch-id,small{color:var(--color-text-secondary);font-size:var(--text-caption)}
.batch-context{display:grid;gap:var(--space-2)}.version-label{font-weight:700;color:var(--color-primary-strong)}
.candidate-card{min-width:0;display:grid;gap:var(--space-3);box-shadow:none}.candidate-heading{display:flex;flex-wrap:wrap;justify-content:space-between;gap:var(--space-2);align-items:center}
.candidate-number{font-size:var(--text-caption);color:var(--color-text-secondary)}.review-status{font-size:var(--text-caption);border-radius:var(--radius-pill);background:var(--color-primary-soft);color:var(--color-primary-strong);padding:4px 8px}
.candidate-summary,.evidence-summary{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.evidence-summary{font-size:var(--text-caption);color:var(--color-text-secondary)}
.expand-button{justify-self:start;min-height:42px}.candidate-details{border-top:1px solid var(--color-border);padding-top:var(--space-4)}
.candidate-details>section{display:grid;gap:var(--space-2)}.full-content,blockquote{white-space:pre-wrap}
fieldset{display:grid;gap:var(--space-4);border:0;padding:0;min-width:0;margin:0}legend{font-size:var(--text-card);font-weight:700;margin-bottom:var(--space-3)}
label{display:grid;gap:var(--space-2);min-width:0}input:not([type=checkbox],[type=radio]),select{width:100%;max-width:100%;min-width:0;box-sizing:border-box}
.action-options{display:grid;gap:var(--space-2)}.action-option{display:flex;align-items:flex-start;border:1px solid var(--color-border);border-radius:var(--radius-md);padding:var(--space-3);background:var(--color-surface)}
.action-option:has(input:checked){border-color:var(--color-primary);background:var(--color-primary-soft)}.action-option input{flex:none;margin-top:2px}.source-choice,.consent-row{display:flex;align-items:flex-start;gap:var(--space-2)}
.source-choice input,.consent-row input{flex:none}.source-choice{padding:var(--space-2) 0}.candidate-evidence{border-left:3px solid var(--color-primary);padding-left:var(--space-3)}blockquote{margin:var(--space-2) 0;line-height:1.65}small{display:block;margin-top:var(--space-1)}
.button-row{display:flex;flex-wrap:wrap}.button-row .button{max-width:100%;white-space:normal}.confirmation-actions{border-top:1px solid var(--color-border);padding-top:var(--space-3)}
.retained-inputs,.retained-input{display:grid;gap:var(--space-3);min-width:0}.retained-input{border-top:1px solid var(--color-border);padding-top:var(--space-3)}
.pending-request{display:grid;gap:var(--space-3)}.confirmation-page .text-button{justify-self:start;min-height:42px}
@media(max-width:360px){.button-row{flex-direction:column;align-items:stretch}.candidate-card{padding:var(--space-3)}}
</style>
