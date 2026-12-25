<script setup lang="ts">
import {computed,nextTick,onScopeDispose,ref,watch} from 'vue';
import ReviewSummaryCard from '../features/cases/ReviewSummaryCard.vue';
import {loadReview,submitReview,prepareLegacyReview,type AnalysisReview,type ReviewSelection} from '../services/review';
import {useAccountStore} from '../stores/account';
import {ApiError,getSessionGeneration} from '../core/http';
import {operationKey,operationLocked,lockOperation,unlockOperation,operationContext} from '../features/cases/c04Operations';
const account=useAccountStore();
const props=defineProps<{caseId:string;revisionKey?:string;refreshKey?:number}>();
const emit=defineEmits<{confirmed:[];state:[value:string]}>();
const review=ref<AnalysisReview|null>(null),loading=ref(false),saving=ref(false),error=ref(''),message=ref(''),unverified=ref(false);
const actionIds=ref<string[]>([]),deadlineId=ref(''),manualDeadline=ref(''),mode=ref(''),consent=ref(false);
const taskDates=ref<Record<string,string>>({}),taskManual=ref<Record<string,string>>({});
const errorAnchor=ref<HTMLElement|null>(null),attempted=ref(false);
let requestVersion=0,refreshPending=false;
watch(error,async value=>{if(!value||!attempted.value)return;const version=requestVersion;await nextTick();if(version!==requestVersion||!error.value||!attempted.value)return;errorAnchor.value?.focus({preventScroll:true});errorAnchor.value?.scrollIntoView({block:'center'});},{flush:'post'});

const selectedActions=computed(()=>review.value?.candidate.actions.filter(a=>actionIds.value.includes(a.id))||[]);
const missingDependencies=computed(()=>review.value?.candidate.dependencies?.filter(e=>actionIds.value.includes(e.after_action_id)&&!actionIds.value.includes(e.before_action_id))||[]);
const cancelledPrevious=computed(()=>review.value?.candidate.actions.filter(a=>a.origin==='previous'&&!actionIds.value.includes(a.id))||[]);
const invalid=computed(()=>!mode.value||mode.value==='manual'&&!manualDeadline.value||mode.value==='candidate'&&!deadlineId.value||missingDependencies.value.length>0||selectedActions.value.some(a=>taskDates.value[a.id]==='manual'&&!taskManual.value[a.id]));
const key=()=>operationKey(`${getSessionGeneration()}:${account.user?.id||'offline'}`,props.caseId,'confirm');
function selection(){return {actionIds:[...actionIds.value],deadlineId:mode.value==='candidate'?deadlineId.value:'',manualDeadline:mode.value==='manual'?manualDeadline.value:'',noDeadline:mode.value==='none',consent:consent.value,taskDeadlines:Object.fromEntries(actionIds.value.filter(id=>taskDates.value[id]&&taskDates.value[id]!=='inherit').map(id=>[id,taskDates.value[id]==='none'?{no_deadline:true}:taskDates.value[id]==='manual'?{manual_deadline:taskManual.value[id]}:{deadline_id:taskDates.value[id]}]))}}
function canonical(value:any):string{return JSON.stringify(value&&typeof value==='object'?(Array.isArray(value)?value.map(v=>JSON.parse(canonical(v))):Object.fromEntries(Object.keys(value).sort().map(k=>[k,JSON.parse(canonical(value[k]))]))):value)}
function decision(value:ReviewSelection){return {action_ids:[...value.actionIds].sort(),deadline_id:value.deadlineId||null,manual_deadline:value.manualDeadline||null,no_deadline:value.noDeadline,...(Object.keys(value.taskDeadlines||{}).length?{task_deadlines:value.taskDeadlines}:{})}}
type ConfirmationForm={mode:string;deadlineId:string;manualDeadline:string;actionIds:string[];taskDates:Record<string,string>;taskManual:Record<string,string>};
type PendingConfirmation={review:AnalysisReview;selection:ReviewSelection;form?:ConfirmationForm};
const pending=ref<PendingConfirmation|null>(null);
function initialize(value:AnalysisReview|null){
 actionIds.value=value?.candidate.actions.map(item=>item.id)||[];
 deadlineId.value='';manualDeadline.value='';mode.value='';
 taskDates.value=Object.fromEntries((value?.candidate.actions||[]).map(action=>[action.id,'inherit']));taskManual.value={};
}
function restore(chosen:ReviewSelection){
 const form=pending.value?.form;
 if(form){actionIds.value=[...form.actionIds];mode.value=form.mode;deadlineId.value=form.deadlineId;manualDeadline.value=form.manualDeadline;taskDates.value={...form.taskDates};taskManual.value={...form.taskManual};return}
 actionIds.value=[...chosen.actionIds];deadlineId.value=chosen.deadlineId;manualDeadline.value=chosen.manualDeadline;
 mode.value=chosen.noDeadline?'none':chosen.deadlineId?'candidate':chosen.manualDeadline?'manual':'';
 taskDates.value=Object.fromEntries((pending.value?.review.candidate.actions||[]).map(action=>[action.id,'inherit']));taskManual.value={};
 for(const [id,date] of Object.entries(chosen.taskDeadlines||{})){
  taskDates.value[id]=date.no_deadline?'none':date.manual_deadline?'manual':date.deadline_id||'inherit';
  if(date.manual_deadline)taskManual.value[id]=date.manual_deadline;
 }
}
function accept(value:AnalysisReview|null,prior:AnalysisReview|null){
 const recovery=pending.value;
 if(recovery&&value?.revision===recovery.review.revision){
  restore(recovery.selection);review.value=value;consent.value=false;message.value='';
  unlockOperation(key());unverified.value=false;pending.value=null;
  if(value.status==='confirmed'){
   message.value=canonical(value.decision)===canonical(decision(recovery.selection))?'已回读同版本、相同决策的确认结果。':'此版本已由其他选择确认，请核对正式结果；没有代替你再次提交。';
   emit('state',value.status);emit('confirmed');
  }else{error.value='已回读：同版本仍待确认。原输入已保留，请重新授权后人工重试。';emit('state',value.status)}
  return;
 }
 const changed=!!recovery&&value?.revision!==recovery.review.revision;
 review.value=value;
 if(!prior||prior.revision!==value?.revision||prior.status!=='needs_confirmation')initialize(value);
 if(recovery||value?.status==='confirmed'){unlockOperation(key());unverified.value=false;pending.value=null}
 consent.value=false;emit('state',value?.status||'absent');
 if(changed){message.value='';attempted.value=true;error.value='核对版本已变化，已重新读取，请重新核对；原选择尚未应用。'}
}
async function reconcile(old:AnalysisReview,chosen:ReviewSelection,version:number,target:string){
 try{const fresh=await loadReview(target);if(version!==requestVersion)return;accept(fresh,old)}
 catch{if(version===requestVersion)error.value='确认结果仍未核实，读取也失败；暂不能再次提交。'}
}
watch(()=>[actionIds.value,mode.value,deadlineId.value,manualDeadline.value,taskDates.value,taskManual.value],()=>{consent.value=false},{deep:true,flush:'sync'});
async function load(){
 if(saving.value){refreshPending=true;return}
 refreshPending=false;attempted.value=false;const version=++requestVersion,prior=review.value,target=props.caseId;
 consent.value=false;error.value='';if(!pending.value)message.value='';loading.value=true;emit('state','loading');
 try{const value=await loadReview(target);if(version!==requestVersion)return;accept(value,prior)}
 catch{if(version===requestVersion){error.value=unverified.value?'确认结果仍未核实，读取也失败；原选择已保留，暂不能再次提交。':'核对信息读取失败，请重试。';emit('state','error')}}
 finally{if(version===requestVersion)loading.value=false}
}
async function confirm(){
 if(!review.value||saving.value||loading.value||invalid.value||!consent.value||unverified.value)return;
 const version=requestVersion,target=props.caseId,old=review.value,chosen=selection(),operation=key();
 attempted.value=true;saving.value=true;error.value='';message.value='';
 pending.value=JSON.parse(JSON.stringify({review:old,selection:chosen,form:{mode:mode.value,deadlineId:deadlineId.value,manualDeadline:manualDeadline.value,actionIds:actionIds.value,taskDates:taskDates.value,taskManual:taskManual.value}}));lockOperation(operation,pending.value);unverified.value=true;
 try{const value=await submitReview(target,old,chosen);if(version!==requestVersion)return;
  review.value=value;unlockOperation(operation);unverified.value=false;pending.value=null;
  message.value='确认已保存，正在回读事项与任务。';emit('state',value.status);emit('confirmed');
 }catch(e){if(version!==requestVersion)return;
  if(e instanceof ApiError&&e.status&&e.status<500){
   error.value=e.message;
   if(e.code==='REVIEW_ALREADY_CONFIRMED'||e.code==='REVIEW_STALE')await reconcile(old,chosen,version,target);
   else{unlockOperation(operation);unverified.value=false;pending.value=null}
  }else await reconcile(old,chosen,version,target);
 }finally{if(version===requestVersion){saving.value=false;consent.value=false;if(refreshPending)void load()}}
}
async function prepare(){if(saving.value)return;const version=requestVersion,target=props.caseId;saving.value=true;error.value='';try{await prepareLegacyReview(target);if(version===requestVersion){saving.value=false;await load()}}catch{if(version===requestVersion)error.value='已有步骤核对信息载入失败，请重新读取。'}finally{if(version===requestVersion)saving.value=false}}
watch(()=>[props.caseId,account.user?.id],()=>{
 saving.value=false;refreshPending=false;review.value=null;message.value='';pending.value=operationContext<PendingConfirmation>(key())||null;
 unverified.value=operationLocked(key());
 if(pending.value){review.value=pending.value.review;restore(pending.value.selection)}else initialize(null);
 if(unverified.value)message.value='先前确认结果尚未核实，请重新读取状态，不能再次提交。';
 void load();
},{immediate:true,flush:'sync'});
watch(()=>[props.revisionKey,props.refreshKey],()=>{void load()});
onScopeDispose(()=>{++requestVersion});
</script>
<template>
  <section id="analysis-review" class="surface-card review-panel" aria-label="核对分析候选" tabindex="-1">
    <h2>核对日期与行动</h2>
    <p v-if="message" role="status">{{message}}</p><p v-if="loading" role="status">正在读取待核对信息…</p>
    <div v-if="error" ref="errorAnchor" tabindex="-1" class="notice notice--danger" role="alert">{{error}} <button type="button" class="text-button" :disabled="saving" @click="load">重新读取</button></div>
    <div v-if="!loading&&!error&&review?.status==='confirmed'">
      <p role="status">日期与行动步骤已确认。资格判断仍以画像和原文条件为准。</p>
      <details class="saved-review">
        <summary>查看确认记录</summary>
        <ReviewSummaryCard :review="review" :choice="review.decision" confirmed/>
      </details>
    </div>
    <div v-else-if="!review&&!loading&&!error"><p>当前事项没有确认记录。可以载入已有步骤和证据进行核对，原任务ID和完成记录会保留。</p><button class="button button--secondary" type="button" :disabled="saving" @click="prepare">载入已有步骤核对</button></div>
    <form v-else-if="review&&review.status!=='confirmed'" @submit.prevent="confirm">
      <p>核对后再生成行动步骤；资格未知时仍需补充资料。</p>
      <fieldset :disabled="saving||loading||unverified">
        <legend>重要日期</legend>
        <article v-for="item in review.candidate.dates" :key="item.id" class="review-date">
          <strong>{{item.raw}}</strong>
          <small>{{({publication:'发布信息',event:'活动时间',deadline:'截止候选',unknown:'语义待核对'} as Record<string,string>)[item.role]}}</small>
          <details class="review-evidence"><summary>查看日期原文</summary><blockquote>{{item.quote}}</blockquote></details>
          <p v-if="item.review_reasons.length">{{item.review_reasons.map(reason=>({missing_year:'年份缺失，请核对后填写',invalid_date:'日期无效',invalid_time:'时刻无效',unknown_date_role:'用途待核对',multiple_deadlines:'存在多个截止日期，请选择对应环节',time_requires_review:'具体时刻缺少完整年份或明确时区，请人工核对'} as Record<string,string>)[reason]||reason).join('；')}}</p>
          <label v-if="item.role==='deadline'&&item.value&&item.evidence_ids?.length" class="review-choice">
            <input :checked="mode==='candidate'&&deadlineId===item.id" type="radio" :value="item.id" name="deadline-mode" @change="deadlineId=item.id;mode='candidate'">
            <span class="review-choice__copy">采用此日期</span>
          </label>
        </article>
        <label class="review-choice">
          <input v-model="mode" type="radio" value="manual" name="deadline-mode">
          <span class="review-choice__copy">核对后填写截止日期</span>
        </label>
        <label v-if="mode==='manual'" class="review-field">
          <span>人工确认截止日期</span>
          <input v-model="manualDeadline" type="date" required aria-label="人工确认截止日期">
        </label>
        <label class="review-choice">
          <input v-model="mode" type="radio" value="none" name="deadline-mode">
          <span class="review-choice__copy">暂不设置截止日期（不会承诺截止前完成）</span>
        </label>
      </fieldset>
      <fieldset :disabled="saving||loading||unverified">
        <legend>行动候选</legend>
        <article v-for="action in review.candidate.actions" :key="action.id" class="review-action">
          <label class="review-choice">
            <input v-model="actionIds" type="checkbox" :value="action.id">
            <span class="review-choice__copy">
              <strong>{{action.title}}</strong>
              <small v-if="action.origin==='document'">原文步骤，可核对调整</small><small v-if="action.origin==='suggestion'">建议步骤，可取消</small>
              <small v-if="action.origin==='previous'">历史步骤，请核对是否保留</small>
            </span>
          </label>
          <details class="review-evidence"><summary>查看行动依据</summary><blockquote v-for="(quote,id) in action.evidence_quotes" :key="id">{{quote}}</blockquote></details>
          <label v-if="actionIds.includes(action.id)" class="review-field">
            <span>此步骤的截止日期</span>
            <select v-model="taskDates[action.id]" :aria-label="action.title+'截止日期'">
              <option value="inherit">沿用事项日期</option>
              <option value="none">暂不设置</option>
              <option v-for="date in review.candidate.dates.filter(d=>d.role==='deadline'&&d.value&&d.evidence_ids?.length)" :key="date.id" :value="date.id">{{date.raw}}</option>
              <option value="manual">人工确认日期</option>
            </select>
          </label>
          <label v-if="actionIds.includes(action.id)&&taskDates[action.id]==='manual'" class="review-field">
            <span>人工确认步骤截止日期</span>
            <input v-model="taskManual[action.id]" type="date" required :aria-label="action.title+'人工截止日期'">
          </label>
        </article>
        <p v-if="!review.candidate.actions.length">未识别到有依据的行动步骤，不会自动补造提交任务。</p>
      </fieldset>
      <fieldset v-if="review.candidate.dependencies?.length"><legend>原文前后依赖</legend><article v-for="edge in review.candidate.dependencies" :key="edge.before_action_id+edge.after_action_id"><p>{{review.candidate.actions.find(item=>item.id===edge.before_action_id)?.title}} → {{review.candidate.actions.find(item=>item.id===edge.after_action_id)?.title}}</p><blockquote>{{edge.quote}}</blockquote></article><p>选择后续步骤时须同时选择其前置步骤。</p></fieldset>
      <ReviewSummaryCard :review="review" :choice="decision(selection())">
        <div v-if="cancelledPrevious.length" class="notice notice--warning">
          将取消 {{cancelledPrevious.length}} 项历史行动。符合条件的未完成任务可能被跳过，已完成记录保留。已有日程冲突可能导致保存失败，请在完整执行流程核对。
        </div>
        <div v-if="missingDependencies.length" class="notice notice--warning" role="alert">
          缺少 {{missingDependencies.length}} 项前置依赖，请补选前置步骤或取消后续步骤。
          <ul><li v-for="edge in missingDependencies" :key="edge.before_action_id+edge.after_action_id">
            {{review.candidate.actions.find(a=>a.id===edge.after_action_id)?.title}} 需要先保留：{{review.candidate.actions.find(a=>a.id===edge.before_action_id)?.title}}
          </li></ul>
        </div>
        <p v-else-if="review.candidate.dependencies?.length" class="dependency-note">已选齐列出的前置步骤，保存时会再次校验。</p>
        <p v-if="!mode" role="alert">请主动选择一种截止日期处理方式。</p>
      </ReviewSummaryCard>
      <label class="consent-row review-choice"><input v-model="consent" type="checkbox" :disabled="saving||loading||unverified"><span class="review-choice__copy">我已核对所选日期与步骤及原文依赖，同意保存；资格待核对时仍需补充资料。</span></label>
      <button class="button button--primary button--block" type="submit" :disabled="saving||loading||!consent||invalid||unverified">{{saving?'正在保存…':'确认并生成行动步骤'}}</button>
    </form>
  </section>
</template>
<style scoped>
.review-panel{margin-block:16px;min-width:0;overflow-wrap:anywhere}
.review-panel h2{font-size:18px;margin:0 0 8px}.review-panel{padding:18px}.review-panel>form>p{font-size:13px;color:var(--color-text-secondary);margin:8px 0}.review-evidence summary{font-size:12px;color:var(--color-primary,#008a79);cursor:pointer;padding:6px 0}.review-date>p{font-size:13px;color:#855b17;margin:6px 0}.review-date>strong{font-size:17px}.review-panel fieldset{background:#fbfdfc}.review-panel legend{font-size:15px}
.review-panel form{min-width:0}
.review-panel fieldset{min-width:0;margin:16px 0;padding:12px;border:1px solid var(--color-border);border-radius:12px}
.review-panel legend{max-width:100%;padding:0 4px;font-weight:650}
.review-choice{display:flex;min-width:0;align-items:flex-start;gap:10px;margin:12px 0;line-height:1.6;cursor:pointer}
.review-choice input[type=checkbox],.review-choice input[type=radio]{margin-top:3px}
.review-choice__copy{min-width:0;flex:1;overflow-wrap:anywhere}
.review-choice__copy strong{display:block;font-weight:650}
.review-choice__copy small,.review-date>small{display:block;margin-top:3px;color:var(--color-text-secondary);font-size:12px;line-height:1.5}
.review-field{display:grid;min-width:0;gap:6px;margin:12px 0;line-height:1.5}
.review-field>input,.review-field>select{width:100%;min-width:0;max-width:100%;margin-top:0}
.review-panel blockquote{margin:8px 0;padding:8px 12px;border-left:3px solid var(--color-border);border-radius:0 8px 8px 0;background:#f4f6f8;overflow-wrap:anywhere;white-space:pre-wrap;line-height:1.65}
.review-date{padding-block:8px;border-bottom:1px solid var(--color-border)}
.review-action+.review-action{margin-top:16px;padding-top:12px;border-top:1px solid var(--color-border)}
.review-panel button{max-width:100%;white-space:normal;overflow-wrap:anywhere}
@media(max-width:390px){.review-panel{padding:14px}.review-panel fieldset{padding:10px}}
.saved-review>summary{min-height:44px;padding:12px 0;color:var(--color-primary-strong);font-weight:600;font-size:14px}
.saved-review[open]>summary{border-bottom:1px solid var(--color-border)}
.dependency-note{color:var(--color-primary-strong);font-size:13px}
.review-panel .consent-row{padding-top:12px;border-top:1px solid var(--color-border)}
.review-panel .consent-row span{font-size:14px}
</style>
