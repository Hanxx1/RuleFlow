<script setup lang="ts">
import {onMounted,ref,computed} from 'vue';
import {useAccountStore} from '../stores/account';
import {useCasesStore} from '../features/cases/store';
import {loadWorkspace,emptyWorkspace} from '../services/clientWorkspace';
import {expandCourses,localSchedule} from '../services/timetable';
const props=defineProps<{tasks:any[]}>(),account=useAccountStore(),cases=useCasesStore(),data=ref(emptyWorkspace(account.user?.id||'offline')),from=ref(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date())),duration=ref<Record<string,number>>({}),preview=ref<any>(null),error=ref('');
const to=computed(()=>{const day=new Date(from.value+'T00:00:00Z');day.setUTCDate(day.getUTCDate()+13);return day.toISOString().slice(0,10)});
const courses=computed(()=>{try{return expandCourses(data.value.courses,from.value,to.value)}catch{return []}});
onMounted(async()=>{data.value=await loadWorkspace(account.user?.id||'offline')});
async function run(){try{data.value=await loadWorkspace(account.user?.id||'offline');preview.value=localSchedule(props.tasks.map(t=>({...t,duration_minutes:duration.value[t.id]||t.duration_minutes})),data.value.courses,from.value,to.value,[],cases.plan?.edges||[])}catch(e:any){error.value=e.message}}
</script>
<template>
  <section class="surface-card calendar-panel" aria-label="课程表与离线预览">
    <div class="calendar-panel__head">
      <h2>课程表占用与离线演示</h2>
      <RouterLink to="/timetable" class="text-link">查看修改课程表</RouterLink>
    </div>
    <label class="calendar-field">预览起始日期<input v-model="from" type="date" @change="preview=null"></label>
    <p class="calendar-summary">{{courses.length}} 个课程时段</p>
    <article v-for="c in courses" :key="c.id" class="calendar-row">
      <b>{{c.title}}</b>
      <p>{{c.starts_at.slice(0,16)}}–{{c.ends_at.slice(11,16)}}</p>
      <small>{{c.quote}}</small>
    </article>
    <details v-if="!account.signedIn" class="offline-demo">
      <summary>离线课程表避让演示（不保存到账户）</summary>
      <label v-for="task in tasks.filter(t=>!['done','skipped'].includes(t.status))" :key="task.id" class="calendar-field">{{task.title}}耗时分钟<input v-model.number="duration[task.id]" type="number" min="1" max="1440"></label>
      <button type="button" class="button button--secondary button--small" @click="run">按课程表预览离线任务</button>
      <p v-if="error" role="alert" class="notice notice--danger">{{error}}</p>
      <template v-if="preview">
        <p class="calendar-summary">可安排 {{preview.suggestions.length}} 项，待补充/未安排 {{preview.unscheduled.length}} 项。</p>
        <article v-for="b in preview.suggestions" :key="b.task_id" class="calendar-row"><b>{{b.title}}</b><p>{{b.starts_at}}—{{b.ends_at}}</p></article>
        <p v-for="u in preview.unscheduled" :key="u.task_id" class="calendar-summary">{{u.title}}：{{({missing_evidence:'缺少任务证据',duration_required:'请填写预计耗时',dependency_blocked:'前置步骤未安排或未完成',no_available_slot:'截止前没有足够空闲时段'} as Record<string,string>)[u.reason]||'待核对'}}</p>
      </template>
    </details>
  </section>
</template>
<style scoped>
.calendar-panel { display:grid; gap:10px; }
.calendar-panel__head { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.calendar-panel__head h2 { margin:0; font-size:16px; }
.calendar-field { display:block; font-size:12.5px; font-weight:650; color:var(--color-text-secondary); }
.calendar-field input { max-width:100%; }
.calendar-summary { margin:0; font-size:12px; color:var(--color-text-secondary); }
.calendar-row { border-top:1px solid var(--color-border); padding-top:8px; display:grid; gap:2px; }
.calendar-row b { font-size:13.5px; }
.calendar-row p,.calendar-row small { margin:0; font-size:12px; color:var(--color-text-secondary); overflow-wrap:anywhere; }
.offline-demo { border-top:1px solid var(--color-border); padding-top:8px; }
.offline-demo summary { font-size:13px; font-weight:700; color:var(--color-primary-strong); cursor:pointer; }
</style>
