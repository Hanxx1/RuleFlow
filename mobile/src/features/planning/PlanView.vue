<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,onMounted,ref,watch} from 'vue';
import {useRoute,useRouter} from 'vue-router';
import {useAccountStore} from '../../stores/account';
import {useCasesStore} from '../cases/store';
import AppHeader from '../../components/AppHeader.vue';
import AppState from '../../components/AppState.vue';
import StatusBadge from '../../components/StatusBadge.vue';
import TaskTimeline from '../../components/TaskTimeline.vue';
import AppBottomSheet from '../../components/AppBottomSheet.vue';
import PlanSchedule from './PlanSchedule.vue';
import ScheduleGridView from './ScheduleGridView.vue';
const gridSource=ref<'sample'|'account'|null>(null);

const route=useRoute(),router=useRouter(),account=useAccountStore(),cases=useCasesStore();
const selectedId=ref(''),pageError=ref(''),pickerOpen=ref(false);
const readState = ref<'loading-list' | 'list-error' | 'loading-plan' | 'plan-error' | 'ready'>('loading-list');
let readVersion = 0;
const activeTab=computed<'steps'|'schedule'>(()=>route.query.tab==='schedule'?'schedule':'steps');
const gridTrigger = ref<HTMLButtonElement | null>(null);
const sampleTrigger = ref<HTMLButtonElement | null>(null);
const gridBack = ref<HTMLButtonElement | null>(null);
const gridReturnLabel = computed(() => {
  if (!cases.items.length) return '返回执行计划';
  return activeTab.value === 'schedule' ? '返回日程安排' : '返回行动步骤';
});

async function openGrid(source: 'account' | 'sample') {
  gridSource.value = source;
  await nextTick();
  gridBack.value?.focus();
  window.scrollTo(0, 0);
}

async function closeGrid() {
  const fromSecondaryEntry = gridSource.value === 'sample' && account.user?.id;
  gridSource.value = null;
  await nextTick();
  (fromSecondaryEntry ? sampleTrigger.value : gridTrigger.value)?.focus();
}

async function loadCases() {
  const version = ++readVersion;
  readState.value = 'loading-list';
  pageError.value = '';
  await cases.load();
  if (version !== readVersion) return;
  if (cases.error) {
    readState.value = 'list-error';
    return;
  }
  const requested = String(route.query.case || '');
  const first = cases.items.find(item => item.id === requested) ?? cases.items[0];
  if (first) await selectCase(first.id);
  else readState.value = 'ready';
}

async function selectCase(id: string) {
  const version = ++readVersion;
  selectedId.value = id;
  readState.value = 'loading-plan';
  pageError.value = '';
  try {
    await cases.loadOne(id);
    if (version !== readVersion) return;
    await cases.loadResources(id);
    if (version !== readVersion) return;
    const plan = await cases.loadPlan(id);
    if (version === readVersion) {
      readState.value = Array.isArray(plan?.ordered_tasks) ? 'ready' : 'plan-error';
    }
  } catch {
    if (version === readVersion) readState.value = 'plan-error';
  }
}

onMounted(loadCases);
onBeforeUnmount(() => { ++readVersion; });
watch(() => account.user?.id, loadCases);
watch(() => route.query.case, value => {
  const id = String(value || '');
  if (id && id !== selectedId.value && cases.items.some(item => item.id === id)) void selectCase(id);
});

async function chooseCase(id: string) {
  pickerOpen.value = false;
  await router.replace({path: '/plan', query: {...route.query, case: id}});
}
async function switchTab(tab:'steps'|'schedule'){await router.replace({path:'/plan',query:{...route.query,tab,...(selectedId.value?{case:selectedId.value}:{})}})}
async function changeStatus(id:string,status:string){try{await cases.setTask(id,status)}catch(e:any){pageError.value=e?.message||'状态更新失败'}}
</script>

<template>
  <div class="page page--plan">
    <AppHeader title="执行计划">
      <template v-if="!gridSource" #action>
        <button ref="gridTrigger" type="button" class="plan-grid-trigger"
          @click="openGrid(account.user?.id ? 'account' : 'sample')">
          <img src="/assets/icons/actions/icon_calendar.svg" alt="" aria-hidden="true">
          <span>{{ account.user?.id ? '账户日程网格' : '时间网格样例' }}</span>
        </button>
      </template>
    </AppHeader>
    <template v-if="gridSource">
      <button ref="gridBack" class="button button--secondary plan-grid-back" type="button" @click="closeGrid">‹ {{ gridReturnLabel }}</button>
      <ScheduleGridView v-if="gridSource === 'sample' || account.user?.id"
        :key="gridSource === 'sample' ? 'sample' : account.user?.id" :source="gridSource" :owner-id="account.user?.id"/>
    </template>
    <template v-else>
      <AppState v-if="readState === 'loading-list'" kind="loading" title="正在生成计划视图"/>
      <div v-else-if="readState === 'list-error'" class="notice notice--danger" role="alert">
        事项列表读取失败。<button type="button" class="text-link plan-link" @click="loadCases">重试</button>
      </div>
      <AppState v-else-if="!cases.items.length" title="还没有可执行事项" description="完成一次通知导入后，证据充分的步骤会出现在这里。">
        <RouterLink class="button button--primary" to="/imports/new">导入通知</RouterLink>
      </AppState>
      <template v-else>
        <button v-if="cases.selected" class="plan-case-card plan-case-card--polished" type="button" aria-haspopup="dialog" @click="pickerOpen=true">
          <span class="plan-case-card__copy">
            <span class="plan-case-card__head">
              <span class="text-label">当前查看事项</span>
              <span class="plan-case-switch">切换事项 <img src="/assets/icons/status/icon_chevron.svg" alt="" aria-hidden="true"></span>
            </span>
            <strong>{{ cases.selected.title }}</strong>
            <span class="plan-case-card__meta">
              <StatusBadge :value="cases.selected.relevance"/>
              <span>{{ cases.selected.deadline ? '截止 ' + cases.selected.deadline : '截止时间待核对' }}</span>
            </span>
            <span v-if="!account.signedIn" class="plan-case-mode">离线样例计划 · 任务状态保存在当前浏览器</span>
          </span>
        </button>
        <div class="plan-primary-tabs" role="tablist" aria-label="执行计划视图">
          <button :class="{active:activeTab==='steps'}" type="button" role="tab" :aria-selected="activeTab==='steps'" @click="switchTab('steps')">行动步骤</button>
          <button :class="{active:activeTab==='schedule'}" type="button" role="tab" :aria-selected="activeTab==='schedule'" @click="switchTab('schedule')">日程安排</button>
        </div>
        <div v-if="pageError" class="notice notice--danger" role="alert">{{ pageError }}</div>
        <AppState v-if="readState === 'loading-plan'" kind="loading" title="正在整理执行顺序"/>
        <div v-else-if="readState === 'plan-error'" class="notice notice--danger" role="alert">
          执行计划读取失败。<button type="button" class="text-link plan-link" @click="selectCase(selectedId)">重试</button>
        </div>
        <template v-else-if="activeTab==='steps'">
          <section v-if="!cases.plan?.ordered_tasks?.length" class="surface-card plan-empty">
            <span class="plan-empty__badge">待核对行动</span>
            <h2>尚未生成可执行步骤</h2>
            <p>请先在解析结果页核对并确认行动候选；没有原文动作时不会补造任务。</p>
            <RouterLink class="button button--primary plan-empty__cta" :to="`/cases/${selectedId}/analysis`">核对分析候选</RouterLink>
          </section>
          <template v-else>
            <section class="plan-overview" aria-label="执行进度概览">
              <div class="plan-progress">
                <span class="plan-progress__pct">总体进度 <strong>{{ cases.plan.overall_progress || 0 }}%</strong></span>
                <span class="plan-progress__counts">
                  <span>已完成 <strong>{{ cases.plan.completed_tasks || 0 }}</strong></span>
                  <span>待处理 <strong>{{ cases.plan.pending_tasks || 0 }}</strong></span>
                </span>
              </div>
              <div class="plan-progress-bar" aria-hidden="true">
                <span :style="{ width: `${Math.min(100, Math.max(0, cases.plan.overall_progress || 0))}%` }"></span>
              </div>
              <div v-if="cases.plan.current_tasks?.length" class="plan-next-action">
                <span class="plan-next-action__label"><i aria-hidden="true"></i>现在可以做</span>
                <b>{{ cases.plan.current_tasks.map((task:any)=>task.title).join('、') }}</b>
              </div>
            </section>
            <div class="timeline-heading plan-steps-heading"><h2>行动步骤</h2><span class="task-count">{{ cases.plan.ordered_tasks.length }} 个步骤</span></div>
            <TaskTimeline :tasks="cases.plan.ordered_tasks" @change="changeStatus"/>
          </template>
        </template>
        <PlanSchedule v-else :case-id="selectedId" :tasks="cases.plan?.ordered_tasks || []"/>
      </template>
    </template>
    <div v-if="!gridSource && account.user?.id" class="plan-help">
      <button ref="sampleTrigger" type="button" class="text-link plan-link"
        @click="openGrid('sample')">查看时间网格样例</button>
    </div>
    <AppBottomSheet :open="pickerOpen" title="选择查看事项" @close="pickerOpen=false"><div class="case-sheet__list plan-case-list"><button v-for="item in cases.items" :key="item.id" :class="['case-sheet__item','plan-case-option',{active:item.id===selectedId}]" type="button" @click="chooseCase(item.id)"><span><strong>{{item.title}}</strong><small>{{item.deadline?'截止 '+item.deadline:'截止时间待核对'}}</small></span><span class="case-sheet__check">{{item.id===selectedId?'✓':'›'}}</span></button></div></AppBottomSheet>
  </div>
</template>

<style scoped>
.plan-grid-trigger {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid #cce3dd;
  border-radius: var(--radius-pill);
  background: #fff;
  color: var(--color-primary-strong);
  font-size: 12.5px;
  font-weight: 700;
  white-space: nowrap;
  box-shadow: 0 2px 8px rgba(20, 75, 65, .06);
  cursor: pointer;
}
.plan-grid-trigger img {
  width: 14px;
  height: 14px;
  flex: none;
}
.plan-grid-back {
  min-height: 38px;
  padding: 0 14px;
  font-size: 13.5px;
}
.plan-link {
  min-height: 44px;
  padding-inline: var(--space-2);
  border: 0;
  background: transparent;
  cursor: pointer;
}
.plan-case-card--polished {
  border: 1px solid #c6ebe0;
  background: linear-gradient(135deg, #dcf8ef 0%, #eafaf6 100%);
  padding: 14px 15px;
}
.plan-case-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.plan-case-switch {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, .72);
  color: var(--color-primary-strong);
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}
.plan-case-switch img {
  width: 11px;
  height: 11px;
}
.plan-case-card__meta {
  flex-flow: row wrap;
  align-items: center;
  gap: 6px 10px;
}
.plan-case-mode {
  display: block;
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid rgba(7, 133, 111, .12);
  color: var(--color-text-secondary);
  font-size: 11px;
  line-height: 1.45;
}
.plan-overview {
  padding: 13px 14px;
  border: 1px solid var(--color-border);
  border-radius: 16px;
  background: var(--color-surface);
  box-shadow: var(--shadow-card);
}
.plan-progress {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 12px;
  font-size: 12px;
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
}
.plan-progress__pct strong {
  margin-left: 3px;
  font-size: 17px;
  font-weight: 800;
  color: var(--color-primary-strong);
}
.plan-progress__counts {
  display: inline-flex;
  align-items: center;
  gap: 12px;
}
.plan-progress__counts strong {
  margin-left: 2px;
  color: var(--color-text-primary);
  font-weight: 750;
}
.plan-progress-bar {
  height: 6px;
  margin-top: 9px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: #e8f2ef;
}
.plan-progress-bar span {
  display: block;
  height: 100%;
  min-width: 0;
  border-radius: inherit;
  background: linear-gradient(90deg, #12a488, #4ecbb2);
  transition: width .22s ease;
}
.plan-next-action {
  margin-top: 11px;
  padding: 9px 11px;
  border-radius: 11px;
  background: #eef9f6;
}
.plan-next-action__label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--color-primary-strong);
  font-size: 11px;
  font-weight: 750;
}
.plan-next-action__label i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-primary);
}
.plan-next-action b {
  display: block;
  margin-top: 4px;
  color: var(--color-text-primary);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.plan-steps-heading {
  margin-top: 16px;
}
.plan-empty {
  display: grid;
  justify-items: start;
  gap: 10px;
  padding: 18px 16px;
}
.plan-empty__badge {
  display: inline-flex;
  align-items: center;
  padding: 3px 9px;
  border-radius: var(--radius-pill);
  background: var(--color-warning-soft);
  color: #8f5a10;
  font-size: 11px;
  font-weight: 750;
}
.plan-empty h2 { font-size: 17px; }
.plan-empty p { margin: 0; color: var(--color-text-secondary); font-size: 13px; line-height: 1.55; }
.plan-empty__cta { margin-top: 4px; width: 100%; }
.plan-help {
  margin-top: 10px;
  text-align: center;
}
.plan-case-list {
  gap: 4px;
  padding-right: 4px;
  scrollbar-width: thin;
}
.plan-case-option {
  padding: 11px 10px;
  border-radius: 12px;
  border-bottom: 1px solid #edf3f1;
}
.plan-case-option.active {
  background: #eef9f6;
  border-bottom-color: transparent;
}
</style>
