<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,onMounted,ref,watch} from 'vue';
import {useRoute,useRouter} from 'vue-router';
import {useAccountStore} from '../../stores/account';
import {useCasesStore} from '../cases/store';
import AppHeader from '../../components/AppHeader.vue';
import GuideLink from '../../components/GuideLink.vue';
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
        <button ref="gridTrigger" type="button" class="text-link plan-link"
          @click="openGrid(account.user?.id ? 'account' : 'sample')">
          {{ account.user?.id ? '账户日程网格' : '时间网格样例' }}
        </button>
      </template>
    </AppHeader>
    <template v-if="gridSource">
      <button ref="gridBack" class="button button--secondary" type="button" @click="closeGrid">{{ gridReturnLabel }}</button>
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
        <button v-if="cases.selected" class="plan-case-card" type="button" aria-haspopup="dialog" @click="pickerOpen=true">
          <span class="plan-case-card__copy">
            <span class="text-label">当前查看事项</span>
            <strong>{{ cases.selected.title }}</strong>
            <span class="plan-case-card__meta">
              <StatusBadge :value="cases.selected.relevance"/>
              <span>{{ cases.selected.deadline ? '截止 ' + cases.selected.deadline : '截止时间待核对' }}</span>
            </span>
            <span v-if="!account.signedIn" class="plan-case-mode">离线样例计划 · 任务状态保存在当前浏览器</span>
          </span>
          <img src="/assets/icons/status/icon_chevron.svg" alt="" aria-hidden="true">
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
            <h2>尚未生成可执行步骤</h2>
            <p>请先在解析结果页核对并确认行动候选；没有原文动作时不会补造任务。</p>
            <RouterLink class="button button--primary" :to="`/cases/${selectedId}/analysis`">核对分析候选</RouterLink>
          </section>
          <template v-else>
            <div class="plan-progress">
              <span>总体进度 <strong>{{ cases.plan.overall_progress || 0 }}%</strong></span>
              <span>已完成 <strong>{{ cases.plan.completed_tasks || 0 }}</strong></span>
              <span>待处理 <strong>{{ cases.plan.pending_tasks || 0 }}</strong></span>
            </div>
            <div v-if="cases.plan.current_tasks?.length" class="current-task-strip">
              <span class="text-label">现在可以做</span>
              <b>{{ cases.plan.current_tasks.map((task:any)=>task.title).join('、') }}</b>
            </div>
            <div class="timeline-heading"><h2>行动步骤</h2><span class="task-count">{{ cases.plan.ordered_tasks.length }} 个步骤</span></div>
            <TaskTimeline :tasks="cases.plan.ordered_tasks" @change="changeStatus"/>
          </template>
        </template>
        <PlanSchedule v-else :case-id="selectedId" :tasks="cases.plan?.ordered_tasks || []"/>
      </template>
    </template>
    <div class="plan-help">
      <button v-if="!gridSource && account.user?.id" ref="sampleTrigger" type="button" class="text-link plan-link"
        @click="openGrid('sample')">查看时间网格样例</button>
      <GuideLink topic="plan" label="任务状态、课表避让和排程确认怎么用？"/>
    </div>
    <AppBottomSheet :open="pickerOpen" title="选择查看事项" @close="pickerOpen=false"><div class="case-sheet__list"><button v-for="item in cases.items" :key="item.id" :class="['case-sheet__item',{active:item.id===selectedId}]" type="button" @click="chooseCase(item.id)"><span><strong>{{item.title}}</strong><small>{{item.deadline?'截止 '+item.deadline:'截止时间待核对'}}</small></span><span class="case-sheet__check">{{item.id===selectedId?'✓':'›'}}</span></button></div></AppBottomSheet>
  </div>
</template>

<style scoped>
.plan-link {
  min-height: 44px;
  padding-inline: var(--space-2);
  border: 0;
  background: transparent;
  cursor: pointer;
}
.plan-case-card__meta {
  flex-flow: row wrap;
  align-items: center;
}
.plan-case-mode {
  display: block;
  margin-top: var(--space-2);
  color: var(--color-text-secondary);
  font-size: var(--text-caption);
}
.plan-progress {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-4);
  font-size: var(--text-caption);
  color: var(--color-text-secondary);
}
.plan-progress strong { color: var(--color-text-primary); }
.plan-empty {
  display: grid;
  justify-items: start;
  gap: var(--space-3);
}
.plan-empty h2 { font-size: var(--text-card); }
.plan-empty p { margin: 0; color: var(--color-text-secondary); }
.plan-help { margin-top: var(--space-4); }
</style>
