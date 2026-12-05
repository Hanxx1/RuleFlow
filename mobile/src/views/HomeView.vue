<script setup lang="ts">
import {computed,onMounted,ref} from 'vue';
import {getSessionGeneration} from '../core/http';
import {useAccountStore} from '../stores/account';
import {useCasesStore} from '../features/cases/store';
import {useDashboardStore} from '../stores/dashboard';
import AppHeader from '../components/AppHeader.vue';
import AppState from '../components/AppState.vue';
import CaseCard from '../components/CaseCard.vue';
import FeatureShortcut from '../components/FeatureShortcut.vue';
import HeroCard from '../components/HeroCard.vue';
import SectionHeader from '../components/SectionHeader.vue';
import TaskTimeline from '../components/TaskTimeline.vue';
import {displayDeadline,displayScheduledTime} from './homeDates';

const account=useAccountStore(),cases=useCasesStore(),dashboard=useDashboardStore();
const shortcuts=[
  {label:'智能填表',icon:'/assets/icons/actions/icon_attach.svg',to:'/forms/import?from=home'},
  {label:'我的课程',icon:'/assets/icons/features/icon_courses.svg',to:'/courses'},
  {label:'材料库',icon:'/assets/icons/features/icon_材料库.svg',to:'/vault'},
  {label:'知识库',icon:'/assets/icons/features/icon_知识库.svg',to:'/knowledge'},
];
const recentCases=computed(()=>account.signedIn?(dashboard.data?.recent_cases||[]):cases.items.slice(0,4));
const timeZone=computed(()=>dashboard.data?.timezone||'Asia/Shanghai');
const todayTasks=computed(()=>{
  const current=dashboard.data;
  if(!current)return [];
  return current.today_tasks.map(task=>{
    const scheduled=displayScheduledTime(task.scheduled_start,timeZone.value,current.date);
    return {...task,display_time:scheduled||(task.deadline?displayDeadline(task.deadline,timeZone.value):null)};
  });
});
const taskError=ref('');
onMounted(loadHome);

async function loadHome(){
  taskError.value='';
  try{if(account.signedIn)await dashboard.load();else await cases.load()}
  catch{/* The stores expose their retry states. */}
}

async function changeTask(id:string,status:string){
  const generation=getSessionGeneration();
  taskError.value='';
  try{await dashboard.setTask(id,status)}
  catch{
    if(generation===getSessionGeneration()&&!dashboard.error)taskError.value='任务状态更新失败，请重试。';
  }
}
</script>

<template>
  <div class="page page--home">
    <AppHeader title="有绪 CampusWeave">
      <template #leading><img class="home-brand" src="/assets/brand/campusweave-logo.svg" alt=""></template>
      <template #action><RouterLink class="text-link home-guide" to="/guide?from=/home">使用指南</RouterLink></template>
    </AppHeader>

    <HeroCard title="整理通知，核对后再办理" description="按通知提取材料和行动建议。" image="/assets/illustrations/hero_notice_checklist.png">
      <RouterLink class="button button--hero" to="/imports/new">导入通知</RouterLink>
    </HeroCard>

    <section class="home-shortcuts" aria-label="常用功能">
      <FeatureShortcut v-for="shortcut in shortcuts" :key="shortcut.to" v-bind="shortcut" compact/>
    </section>

    <div v-if="account.signedIn&&dashboard.error" class="notice notice--danger dashboard-error" role="alert">
      <span>{{dashboard.error}}</span><button class="button button--small button--secondary" type="button" @click="loadHome">重试</button>
    </div>
    <AppState v-else-if="account.signedIn&&dashboard.loading&&!dashboard.data" kind="loading" title="正在读取工作台"/>

    <section v-if="account.signedIn&&dashboard.data" class="home-section">
      <SectionHeader title="今日任务">
        <template #action><RouterLink to="/plan?tab=schedule" class="text-link home-section-link">查看计划 <span aria-hidden="true">›</span></RouterLink></template>
      </SectionHeader>
      <p v-if="taskError" class="notice notice--danger" role="alert">{{taskError}}</p>
      <TaskTimeline v-if="todayTasks.length" :tasks="todayTasks" class="home-list" compact @change="changeTask"/>
      <p v-else class="home-list home-empty">今天没有待处理任务</p>
    </section>

    <section class="home-section">
      <SectionHeader :title="account.signedIn?'最近事项':'示例事项'" :description="account.signedIn?undefined:'离线样例 · 访客可体验'">
        <template #action><RouterLink to="/cases" class="text-link home-section-link">查看全部 <span aria-hidden="true">›</span></RouterLink></template>
      </SectionHeader>
      <AppState v-if="!account.signedIn&&cases.loading" kind="loading" title="正在读取离线样例"/>
      <div v-else-if="!account.signedIn&&cases.error" class="notice notice--danger" role="alert">{{cases.error}}</div>
      <div v-else-if="recentCases.length" class="home-list">
        <CaseCard v-for="item in recentCases" :key="item.id" :item="item" compact :deadline-label="displayDeadline(item.deadline,timeZone)"/>
      </div>
      <p v-else-if="!dashboard.loading&&!dashboard.error" class="home-list home-empty">还没有事项，可从导入通知开始。</p>
      <RouterLink v-if="!account.signedIn" class="text-link home-visitor-link" to="/auth/login">登录查看账户事项</RouterLink>
    </section>
  </div>
</template>

<style scoped>
.page--home { min-height: 0; }
.page--home :deep(.hero-card h2) { text-wrap: balance; }
.page--home :deep(.app-header) { margin-bottom: 12px; }
.page--home :deep(.app-header h1) { font-size: clamp(19px, 5.8vw, 26px); }
.home-brand { width: 33px; height: 33px; flex: none; border-radius: 9px; background: #e8f8f4; }
.home-guide, .home-section-link, .home-visitor-link {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  min-height: 40px;
  font-size: 12px;
  white-space: nowrap;
}
.home-shortcuts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 2px;
  padding: 3px;
  border: 1px solid var(--color-border);
  border-radius: 14px;
  background: white;
}
.home-section { margin-top: 14px; }
.home-section :deep(.section-header) { margin: 0 2px 4px; }
.home-section :deep(.section-header h2) { font-size: 18px; }
.home-list { border: 1px solid var(--color-border); border-radius: 14px; background: white; }
.home-list :deep(.case-card-new) { border: 0; }
.home-list :deep(.case-card-new:first-child) { border-radius: 14px 14px 0 0; }
.home-list :deep(.case-card-new:last-child) { border-radius: 0 0 14px 14px; }
.home-list :deep(.case-card-new:only-child) { border-radius: 14px; }
.home-list :deep(.case-card-new + .case-card-new),
.home-list :deep(.timeline-item + .timeline-item) { border-top: 1px solid var(--color-border); }
.home-empty { padding: 12px; font-size: 13px; }
.home-visitor-link { margin-left: 2px; }
</style>
