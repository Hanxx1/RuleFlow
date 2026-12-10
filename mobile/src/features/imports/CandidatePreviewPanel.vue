<script setup lang="ts">
import {computed,onScopeDispose,ref,watch} from 'vue';
import {createCandidatePreviewState} from './candidatePreview';

const emit=defineEmits<{busy:[value:boolean]}>();
const props=defineProps<{locked?:boolean;batchId:string;revision:number;ownerId:string;sources:{id:string;name:string;status:string}[]}>();
const selected=ref<string[]>([]),consent=ref(false);
const {state,run,reset}=createCandidatePreviewState();
watch(()=>state.busy,value=>emit('busy',value),{flush:'sync'});
const uncertain=ref(false);
const available=computed(()=>props.sources.filter(source=>source.status==='ready'||source.status==='completed'));
watch(()=>JSON.stringify([props.ownerId,props.batchId,props.revision,props.sources]),()=>{
  reset();selected.value=[];consent.value=false;uncertain.value=false;
},{immediate:true,flush:'sync'});
watch(selected,()=>{reset();consent.value=false},{deep:true,flush:'sync'});
onScopeDispose(reset);
function cancel(){reset();consent.value=false}
async function preview(){
  if(props.locked||state.busy||uncertain.value)return;
  if(!props.ownerId){state.error='请先登录，再预览当前账户的通知。';return}
  const approved=consent.value;
  consent.value=false;
  await run(props.batchId,props.revision,selected.value,approved);
  uncertain.value=state.error.includes('超时')||state.error.includes('核对网络');
}
function name(id:string){return props.sources.find(source=>source.id===id)?.name||'来源待核对'}
</script>

<template>
  <section class="surface-card candidate-preview" aria-label="多事项预览">
    <h2>预览多个事项</h2>
    <p>有绪 CampusWeave 可将选中的通知整理为多项建议。结果仅供核对，本次不会创建事项或任务，也不会保存候选；离开页面后需重新分析。</p>
    <fieldset :disabled="state.busy||locked||!ownerId">
      <legend>选择本次交给模型处理的来源（最多20个）</legend>
      <label v-for="source in available" :key="source.id" class="preview-choice">
        <input v-model="selected" type="checkbox" :value="source.id">{{source.name}}
      </label>
      <p v-if="!available.length">没有可分析的来源，请先补充或重新解析。</p>
      <label class="preview-choice"><input v-model="consent" type="checkbox">
        我已核对所选来源的隐私范围，同意本次模型处理。每次主动重试都可能再次产生模型费用。
      </label>
    </fieldset>
    <p class="notice notice--warning">每次主动请求或重试都可能产生模型费用；不会自动重试。</p>
    <div class="button-row">
      <button type="button" class="button button--secondary" :disabled="state.busy||locked||uncertain||!ownerId||!consent||!selected.length||selected.length>20" @click="preview">{{state.busy?'正在识别多个事项…':'开始多事项预览'}}</button>
      <button v-if="state.busy||state.result||state.error" type="button" class="button button--secondary" @click="cancel">取消并清空预览</button>
    </div>
    <p v-if="state.busy" role="status">正在处理所选来源。取消只会丢弃本页结果，已发出的模型请求与费用可能继续。</p>
    <p v-if="uncertain" class="notice notice--warning">请求结果未知，当前接口没有预览状态查询能力。本页不再发起请求，请由联调负责人核实；清空不代表服务端取消。</p>
    <p v-if="state.error" :class="['notice',state.error.includes('暂未开放')?'notice--warning':'notice--danger']" role="alert">{{state.error}}</p>
    <div v-if="state.result" aria-live="polite">
      <p v-if="!state.result.candidates.length">本次未识别出可办理事项，请核对原文。未创建任何事项或任务。</p>
      <p v-else>共 {{state.result.candidates.length}} 项建议，资格均待核对。正式确认办理尚待接入。</p>
      <article v-for="item in state.result.candidates" :key="item.preview_id" class="preview-item">
        <h3>{{item.title}}</h3><p>{{item.analysis.summary}}</p>
        <p><strong>资格：待核对</strong></p>
        <details><summary>查看本项来源与原句</summary>
          <figure v-for="(source,index) in item.source_refs" :key="index">
            <figcaption>{{name(source.source_id)}}{{source.line_id?' · 已定位原文行':''}}</figcaption>
            <blockquote>{{source.quote}}</blockquote>
          </figure>
        </details>
        <h4 v-if="item.analysis.materials.length">材料建议（待核对）</h4>
        <ul><li v-for="(entry,index) in item.analysis.materials" :key="index">{{entry.title}}</li></ul>
        <h4 v-if="item.analysis.tasks.length">办理步骤建议（待核对）</h4>
        <ul><li v-for="(entry,index) in item.analysis.tasks" :key="index">{{entry.title}}</li></ul>
        <h4 v-if="item.dates.length">日期原句（待核对）</h4>
        <ul><li v-for="(entry,index) in item.dates" :key="index">{{entry.quote}}</li></ul>
        <ul><li v-for="(question,index) in item.analysis.questions" :key="index">待核对：{{question}}</li></ul>
      </article>
    </div>
  </section>
</template>

<style scoped>
.candidate-preview{overflow-wrap:anywhere;min-width:0}.preview-choice{display:flex;align-items:flex-start;gap:.6rem;margin:.8rem 0}.preview-choice input{flex:none;width:auto;margin-top:.2rem}fieldset{min-width:0;border:1px solid var(--color-border);border-radius:.6rem;padding:.8rem}figure{margin:1rem 0}blockquote{white-space:pre-wrap;margin:.5rem 0;padding-left:.8rem;border-left:3px solid var(--color-border)}.preview-item{border-top:1px solid var(--color-border);padding-top:1rem;margin-top:1rem}
</style>
