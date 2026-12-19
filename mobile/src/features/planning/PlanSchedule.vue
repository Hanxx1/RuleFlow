<script setup lang="ts">
import {computed,ref,watch} from 'vue';
import {api,ApiError} from '../../core/http';
import {useCasesStore} from '../cases/store';
import {useAccountStore} from '../../stores/account';
import AppBottomSheet from '../../components/AppBottomSheet.vue';
import AppState from '../../components/AppState.vue';
import ScheduleEvidence from './ScheduleEvidence.vue';
import ClientCalendarPanel from '../../components/ClientCalendarPanel.vue';
import {loadWorkspace} from '../../services/clientWorkspace';
import {expandCourses} from '../../services/timetable';

import {androidReminders,isReminderEnabled,saveReminder,updateSegmentReminder} from '../../core/native/reminders';
const remind=ref(false),reminderReady=ref(true);
const props=defineProps<{caseId:string;tasks:any[]}>();
const account=useAccountStore();
const calendarConsent=ref(false),cases=useCasesStore();
const weekdays=['周一','周二','周三','周四','周五','周六','周日'];
const now=new Date(),weekStart=ref(startOfWeek(now)),selected=ref(key(now));
const items=ref<any[]>([]),preview=ref<any>(null),loading=ref(false),working=ref(false),error=ref(''),loadError=ref(''),message=ref('');
const draftExpired=ref(false);
const formOpen=ref(false),editingId=ref('');
const originalTaskId=ref('');
const showOriginalTask=computed(()=>!!originalTaskId.value && !props.tasks.some(task=>task.id===originalTaskId.value));
const form=ref<any>({title:'',kind:'busy',starts_at:'',ends_at:'',task_id:'',repeat_count:1});
const preferences=ref({work_start_hour:8,work_end_hour:21,buffer_minutes:0,daily_max_minutes:240});
const planning=ref({task_id:'',duration_minutes:30,splittable:false,min_chunk_minutes:30,max_chunk_minutes:60,importance:0,preference:0});
async function savePlanning(){working.value=true;resetNotice();try{const {task_id,...body}=planning.value;await api('/api/v1/tasks/'+task_id+'/planning',{method:'PUT',body:JSON.stringify(body)});clearCandidates();message.value='步骤排程设置已保存，请重新预览。'}catch(e:any){error.value=e?.message||'设置保存失败'}finally{working.value=false}}
const days=computed(()=>Array.from({length:7},(_,index)=>{const value=new Date(weekStart.value);value.setDate(value.getDate()+index);return {value,key:key(value),label:weekdays[index],day:value.getDate(),month:value.getMonth()+1,isToday:key(value)===key(now)}}));
const weekLabel=computed(()=>{const first=days.value[0],last=days.value[6];return first.month===last.month?`${first.month}月${first.day}日—${last.day}日`:`${first.month}月${first.day}日—${last.month}月${last.day}日`});
// Use the same local calendar as the week request. An end at midnight is exclusive.
function dayBounds(day:string){
  const start=new Date(day+'T00:00:00');
  const end=new Date(start);
  end.setDate(end.getDate()+1);
  return [start.getTime(),end.getTime()];
}
function itemsOnDay(day:string){
  const [start,end]=dayBounds(day);
  return items.value.filter(item=>Date.parse(item.starts_at)<end && Date.parse(item.ends_at)>start);
}
const dayCounts=computed(()=>new Map(days.value.map(day=>[day.key,itemsOnDay(day.key).length])));
const dayItems=computed(()=>itemsOnDay(selected.value));
function dayRange(item:{starts_at:string;ends_at:string}){
  const [start,end]=dayBounds(selected.value);
  const fromEarlier=Date.parse(item.starts_at)<start;
  const until=Date.parse(item.ends_at);
  const left=fromEarlier?'00:00':displayTime(item.starts_at);
  const right=until>=end?'24:00':displayTime(item.ends_at);
  return left+'—'+right+(fromEarlier||until>end?' · 跨日':'');
}
const formTitle=computed(()=>editingId.value?'编辑安排':'添加安排');
const kindLabels:Record<string,string>={course:'课程',busy:'忙碌',task:'任务'};
const reasonLabels:Record<string,string>={already_scheduled:'已有安排',blocked_by_predecessor:'等待前置任务',deadline_passed:'截止时间已过',outside_preview_window:'不在预览范围',invalid_deadline:'截止时间格式无效',no_available_slot:'没有满足截止时间的空闲时段'};

function startOfWeek(value:Date){const result=new Date(value.getFullYear(),value.getMonth(),value.getDate());result.setDate(result.getDate()-((result.getDay()+6)%7));return result}
function key(value:Date){return `${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,'0')}-${String(value.getDate()).padStart(2,'0')}`}
function inputValue(value:Date){const offset=value.getTimezoneOffset()*60000;return new Date(value.getTime()-offset).toISOString().slice(0,16)}
function displayTime(value:string){return new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value))}
function displayDateTime(value:string){return new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value))}
function selectedRange(){let start=new Date(`${selected.value}T09:00:00`);if(selected.value===key(new Date())&&new Date()>start){start=new Date();start.setSeconds(0,0);start.setMinutes(Math.ceil(start.getMinutes()/30)*30)}const end=new Date(start);end.setHours(end.getHours()+1);return [inputValue(start),inputValue(end)]}
function resetNotice(){error.value='';message.value=''}
let loadSequence=0;
async function load(){
  const sequence=++loadSequence, owner=account.user?.id;
  items.value=[];
  loadError.value='';
  if(!account.signedIn||!owner){loading.value=false;return}
  loading.value=true;
  try{
    const start=new Date(days.value[0].value),end=new Date(start);
    end.setDate(end.getDate()+7);
    const params=new URLSearchParams({from:start.toISOString(),to:end.toISOString()});
    const rows=await api('/api/v1/schedule?'+params);
    if(sequence===loadSequence&&owner===account.user?.id)items.value=rows;
  }catch{
    if(sequence===loadSequence&&owner===account.user?.id)loadError.value='日程读取失败，当前无法确认当天是否有安排。';
  }finally{
    if(sequence===loadSequence)loading.value=false;
  }
}

async function toggleCompletion(item:{id:string;completed?:boolean}){
  const owner=account.user?.id;
  if(!owner||working.value||loading.value||typeof item.completed!=='boolean')return;
  const completed=!item.completed;
  working.value=true;
  resetNotice();
  try{
    const result=await api('/api/v1/schedule/items/'+encodeURIComponent(item.id)+'/completion',{
      method:'PUT',body:JSON.stringify({completed}),
    });
    if(owner!==account.user?.id)return;
    if(result?.id!==item.id||result.completed!==completed)throw Error('片段状态未确认，请重试');
    const current=items.value.find(row=>row.id===item.id);
    if(current)current.completed=result.completed;
    const reminder=updateSegmentReminder(owner,item.id,completed);
    // Navigation can start a list read before this write is acknowledged.
    if(loading.value)await load();
    const notice=await reminder;
    if(notice && owner===account.user?.id)message.value=notice;
  }catch(e:any){
    if(owner===account.user?.id)error.value=e?.message||'片段状态保存失败，请重试';
  }finally{working.value=false}
}
function openNew(){remind.value=false;reminderReady.value=true;resetNotice();editingId.value='';originalTaskId.value='';const [starts_at,ends_at]=selectedRange();form.value={title:'',kind:'busy',starts_at,ends_at,task_id:'',repeat_count:1};formOpen.value=true}
async function openEdit(item:any){
  remind.value=false;
  reminderReady.value=false;
  resetNotice();
  editingId.value=item.id;
  originalTaskId.value=item.task_id||'';
  form.value={
    title:item.title,kind:item.kind,task_id:originalTaskId.value,repeat_count:1,
    starts_at:inputValue(new Date(item.starts_at)),ends_at:inputValue(new Date(item.ends_at)),
  };
  formOpen.value=true;
  try {const enabled=await isReminderEnabled(account.user!.id,item.id);if(editingId.value===item.id){remind.value=enabled;reminderReady.value=true}}
  catch {error.value='无法读取本机提醒设置，请重试。'}
}
async function save(){
  const owner=account.user?.id;
  if(!owner)return;
  working.value=true;
  resetNotice();
  try{
    const series=!editingId.value && Number(form.value.repeat_count)>1;
    const taskId=form.value.kind==='task'?form.value.task_id||null:null;
    // The list spans the whole account. PATCH keeps the stored case unless a new task is chosen.
    const assignCase=!editingId.value || (taskId && taskId!==originalTaskId.value);
    const body={
      title:form.value.title.trim(),kind:form.value.kind,
      starts_at:new Date(form.value.starts_at).toISOString(),
      ends_at:new Date(form.value.ends_at).toISOString(),
      ...(assignCase?{case_id:props.caseId||null}:{}),task_id:taskId
    };
    const path=editingId.value ? '/api/v1/schedule/items/'+editingId.value :
      series ? '/api/v1/schedule/series' : '/api/v1/schedule/items';
    const result=await api(path,{
      method:editingId.value?'PATCH':'POST',
      body:JSON.stringify(series?{...body,count:Number(form.value.repeat_count),timezone:'Asia/Shanghai'}:body)
    });
    if(owner!==account.user?.id)return;
    formOpen.value=false;
    message.value=editingId.value?'安排已更新。':'安排已保存。';
    if(result.id && reminderReady.value){
      const linked=props.tasks.find(t=>t.id===result.task_id);
      message.value+=await saveReminder(owner,result,remind.value,['done','skipped'].includes(linked?.status));
    } else if(result.id && androidReminders){
      message.value+='本机提醒设置暂不可读，请重新打开安排核对。';
    }
    await load();
  }catch(e:any){error.value=e?.message||'日程保存失败'}
  finally{working.value=false}
}
async function remove(itemId=editingId.value){
  const owner=account.user?.id;
  if(!owner||!itemId||!window.confirm('删除这条安排？'))return;
  working.value=true;
  try{
    await api('/api/v1/schedule/items/'+itemId,{method:'DELETE'});
    formOpen.value=false;
    message.value='安排已删除。'+await saveReminder(owner,{id:itemId,starts_at:''},false);
    await load();
  }catch(e:any){error.value=e?.message||'删除失败'}
  finally{working.value=false}
}
const selectedIds=ref<string[]>([]);
const extraTasks=ref<any[]>([]);
const extraCase=ref('');
const preferredHour=ref(9);
const candidates=ref<any[]>([]);
const rejected=ref<any[]>([]);
const bestMetrics=computed(()=>{
  const withMetrics=candidates.value.filter(plan=>plan.metrics);
  if(!withMetrics.length)return null;
  return {
    cost:Math.min(...withMetrics.map(plan=>Number(plan.metrics.cost))),
    finishAt:Math.min(...withMetrics.map(plan=>Date.parse(plan.metrics.finish_at))),
    deviation:Math.min(...withMetrics.map(plan=>Number(plan.metrics.preference_distance_minutes))),
  };
});
interface DraftSegment {
  task_id:string; segment_index:number; starts_at:string; ends_at:string; title:string;
  segment_count:number; fixed?:boolean; evidence_ids?:string[];
}
const previousVersions=ref(new Map<string,{revision:number;segments:DraftSegment[]}>());
function segmentKey(segment:DraftSegment){return segment.task_id+'/'+segment.segment_index}
const comparison=computed(()=>{
  const plan=preview.value;
  const previous=previousVersions.value.get(plan?.draft_id);
  if(!previous)return null;
  const current:DraftSegment[]=plan.suggestions;
  const previousByKey=new Map(previous.segments.map(item=>[segmentKey(item),item]));
  const currentKeys=new Set(current.map(segmentKey));
  return {revision:previous.revision,previousByKey,removed:previous.segments.filter(item=>!currentKeys.has(segmentKey(item)))};
});
function previousTime(item:DraftSegment){
  const old=comparison.value?.previousByKey.get(segmentKey(item));
  if(!old || (Date.parse(old.starts_at)===Date.parse(item.starts_at) && Date.parse(old.ends_at)===Date.parse(item.ends_at)))return '';
  return segmentRange(old);
}
function segmentRange(item:DraftSegment){
  const sameDay=key(new Date(item.starts_at))===key(new Date(item.ends_at));
  return displayDateTime(item.starts_at)+'—'+(sameDay?displayTime(item.ends_at):displayDateTime(item.ends_at));
}
let generation=0;
const availableTasks=computed(()=>[...props.tasks,...extraTasks.value].filter(task=>
  ['todo','in_progress'].includes(task.status)));
function taskCaseTitle(task:{case_id?:string|null}){
  const target=task.case_id??props.caseId;
  return cases.items?.find(c=>c.id===target)?.title || (cases.selected?.id===target ? cases.selected?.title : '') || '';
}
function clearCandidates(){
  previousVersions.value.clear();resetNotice();
  generation++;preview.value=null;candidates.value=[];rejected.value=[];draftExpired.value=false;
}
function evidenceCase(item: {case_id?: string | null; task_id?: string}) {
  return item.case_id ?? availableTasks.value.find(task => task.id === item.task_id)?.case_id ?? props.caseId;
}
async function addCaseTasks(){
  const id=extraCase.value,owner=account.user?.id;
  if(!id||working.value)return;
  working.value=true;resetNotice();
  try{
    const plan=await api('/api/v1/cases/'+encodeURIComponent(id)+'/plan');
    if(owner!==account.user?.id)return;
    extraTasks.value=[...extraTasks.value.filter(task=>task.case_id!==id),
      ...plan.ordered_tasks.map((task:any)=>({...task,case_id:id}))];
  }catch(e:any){error.value=e.message}finally{working.value=false}
}
watch([selectedIds,preferences,preferredHour,calendarConsent],clearCandidates,{deep:true,flush:'sync'});
async function makePreview(){
  if(!selectedIds.value.length||working.value)return;
  clearCandidates();
  const request=generation;
  working.value=true;resetNotice();
  try{
    const selected=new Set(selectedIds.value);
    const tasks=availableTasks.value.filter(task=>selected.has(task.id));
    if(tasks.length!==selected.size)throw Error('所选任务已变化，请重新选择');
    for(const caseId of new Set(tasks.map(task=>task.case_id||props.caseId))){
      const ownerCase=cases.selected?.id===caseId ? cases.selected : cases.items.find(item=>item.id===caseId);
      if(ownerCase?.relevance==='FALSE')throw Error('本机资料与资格条件不符，请先核对');
    }
    const start=new Date(),end=new Date(start);end.setDate(end.getDate()+14);
    const workspace=await loadWorkspace(account.user!.id);
    if(request!==generation)return;
    const blocks=expandCourses(workspace.courses,key(start),key(end));
    if(blocks.length&&!calendarConsent.value)throw Error('请明确确认发送课程表占用时段');
    const result=await api('/api/v1/schedule/candidates',{method:'POST',body:JSON.stringify({
      task_ids:selectedIds.value,preferred_hour:preferredHour.value,window_end:end.toISOString(),
      timezone:'Asia/Shanghai',preferences:preferences.value,calendar_consent:calendarConsent.value,
      calendar_revision:workspace.revision,calendar_blocks:blocks.map(b=>({
        id:b.id,starts_at:b.starts_at,ends_at:b.ends_at,evidence_ids:b.evidence_ids}))
    })});
    if(request!==generation)return;
    candidates.value=result.candidates;preview.value=result.candidates[0]||null;
    rejected.value=result.unscheduled;
    if(!preview.value)message.value='本次搜索没有找到可行安排。';
  }catch(e:any){if(request===generation)error.value=e?.message||'排程预览失败'}
  finally{working.value=false}
}
const segmentEdit=ref<{draftId:string;taskId:string;index:number;start:string;fixed:boolean;wasFixed:boolean}|null>(null);
watch(()=>preview.value?.draft_id,()=>{segmentEdit.value=null},{flush:'sync'});
function openSegment(item:any){
  segmentEdit.value={draftId:preview.value.draft_id,taskId:item.task_id,index:item.segment_index,
    start:inputValue(new Date(item.starts_at)),fixed:!!item.fixed,wasFixed:!!item.fixed};
  resetNotice();
}
async function saveSegment(){
  const edit=segmentEdit.value, plan=preview.value;
  if(!edit||!edit.start||edit.draftId!==plan?.draft_id||working.value)return;
  return updateDraft('revisions',{task_id:edit.taskId,segment_index:edit.index,
    starts_at:new Date(edit.start).toISOString(),fixed:edit.fixed});
}
async function recalculate(){
  if(segmentEdit.value)return;
  return updateDraft('recalculate',{});
}
async function updateDraft(action:'revisions'|'recalculate',fields:Record<string,unknown>){
  const plan=preview.value;
  if(!plan||working.value||draftExpired.value)return;
  const epoch=generation;
  working.value=true;
  resetNotice();
  try{
    const workspace=await loadWorkspace(account.user?.id||'offline');
    if(epoch!==generation)return;
    if(plan.calendar_revision!==undefined&&plan.calendar_revision!==workspace.revision){
      draftExpired.value=true;
      throw Error('课程表已变化，请重新预览');
    }
    const next=await api('/api/v1/schedule/drafts/'+plan.draft_id+'/'+action,{method:'POST',
      body:JSON.stringify({revision:plan.revision??1,calendar_revision:workspace.revision,...fields})});
    if(epoch!==generation)return;
    previousVersions.value.delete(plan.draft_id);
    if(action==='recalculate'){
      previousVersions.value.set(next.draft_id,{revision:plan.revision??1,segments:plan.suggestions});
    }
    candidates.value=candidates.value.map(candidate=>candidate.draft_id===plan.draft_id?next:candidate);
    preview.value=next;
    const summary=next.recalculation;
    message.value=summary
      ? '已保留 '+summary.fixed_segments+' 个固定片段（'+summary.fixed_minutes+' 分钟），按当前可用时段调整了 '+summary.changed_segments+' 个片段。'
      : '草案已更新，确认整份排程后才写入日历。';
  }catch(e:any){
    if(epoch!==generation)return;
    if(e instanceof ApiError&&['DRAFT_EXPIRED','DRAFT_STALE','CALENDAR_STALE','DRAFT_VERSION_STALE','DRAFT_COMMITTED'].includes(e.code||''))draftExpired.value=true;
    error.value=e?.message||'草案更新失败';
  }finally{working.value=false}
}
async function confirmDraft(){
  const plan=preview.value, epoch=generation;
  if(working.value||segmentEdit.value||draftExpired.value||!plan?.draft_id)return;
  const omitted=plan.unscheduled?.length??0;
  const prompt=omitted ? '还有 '+omitted+' 项未排入，确认只保存已排入的片段？' : '确认将整份排程草稿保存到当前账户？';
  if(!window.confirm(prompt))return;
  working.value=true;resetNotice();
  try{
    const workspace=await loadWorkspace(account.user?.id||'offline');
    if(epoch!==generation)return;
    if(plan.calendar_revision!==undefined&&plan.calendar_revision!==workspace.revision){
      draftExpired.value=true;
      throw Error('本机资料或课程表已变化，请重新预览');
    }
    await api('/api/v1/schedule/drafts/'+plan.draft_id+'/commit',{method:'POST',
      body:JSON.stringify({consent:true,calendar_revision:workspace.revision,revision:plan.revision})});
    if(epoch!==generation)return;
    clearCandidates();message.value='整份排程已保存。';await load();
  }catch(e:any){
    if(epoch!==generation)return;
    if(e instanceof ApiError&&['DRAFT_EXPIRED','DRAFT_STALE','CALENDAR_STALE','DRAFT_VERSION_STALE','DRAFT_COMMITTED'].includes(e.code||''))draftExpired.value=true;
    error.value=e?.message||'草稿确认失败，请重新预览';
  }finally{working.value=false}
}
async function toggleLock(item:any){working.value=true;resetNotice();try{await api('/api/v1/schedule/items/'+item.id+'/lock',{method:'POST',body:JSON.stringify({locked:!item.locked})});clearCandidates();await load()}catch(e:any){error.value=e.message}finally{working.value=false}}
async function shiftWeek(offset:number){const value=new Date(weekStart.value);value.setDate(value.getDate()+offset*7);weekStart.value=value;selected.value=key(value);clearCandidates();await load()}
async function today(){weekStart.value=startOfWeek(now);selected.value=key(now);await load()}
watch([()=>props.caseId,()=>account.user?.id],()=>{selectedIds.value=[];extraTasks.value=[];extraCase.value='';clearCandidates();load()},{immediate:true});
</script>

<template>
  <section class="plan-schedule" aria-label="日程安排">
    <div v-if="error" class="notice notice--danger" role="alert">{{error}}<button v-if="draftExpired" class="button button--secondary button--small" type="button" :disabled="working" @click="makePreview">重新预览排程</button></div><div v-if="message" class="notice notice--success">{{message}}</div>
    <template v-if="!account.signedIn">
      <ClientCalendarPanel :tasks="tasks"/>
      <AppState title="登录后管理日程" description="课程、忙碌时间和任务安排会按账户保存。">
        <RouterLink class="button button--primary" to="/auth/login">登录</RouterLink>
      </AppState>
    </template>
    <template v-else>
      <section class="schedule-day-panel" aria-label="本周与当天安排">
        <header class="schedule-toolbar"><button type="button" aria-label="上一周" @click="shiftWeek(-1)">‹</button><div><h2>{{weekLabel}}</h2><p>选择日期查看并编辑当天安排</p></div><div class="schedule-toolbar__actions"><button type="button" @click="today">今天</button><button type="button" aria-label="下一周" @click="shiftWeek(1)">›</button></div></header>
        <div class="schedule-week" role="tablist" aria-label="选择日期"><button v-for="day in days" :key="day.key" :class="{active:selected===day.key,today:day.isToday}" type="button" role="tab" :aria-selected="selected===day.key" @click="selected=day.key"><span>{{day.label.replace('周','')}}</span><b>{{day.day}}</b><small>{{dayCounts.get(day.key)||''}}</small></button></div>
        <div class="schedule-legend"><span><i class="schedule-swatch schedule-swatch--course"></i>课程</span><span><i class="schedule-swatch schedule-swatch--busy"></i>忙碌</span><span><i class="schedule-swatch schedule-swatch--task"></i>任务</span></div>
        <AppState v-if="loading" kind="loading" title="正在读取日程"/>
        <div v-else-if="loadError" class="notice notice--danger schedule-load-error" role="alert">
          <p>{{loadError}}</p>
          <button class="button button--secondary button--small" type="button" :disabled="working" @click="load">重试</button>
        </div>
        <div v-else-if="dayItems.length" class="schedule-day-list">
          <article v-for="item in dayItems" :key="item.id" class="schedule-event" :class="'schedule-event--'+item.kind">
            <button class="event-detail" type="button" @click="openEdit(item)">
              <span>{{dayRange(item)}}</span>
              <b>{{item.title}}</b>
              <small>{{kindLabels[item.kind]}} · {{item.locked?'已锁定':'点击编辑'}} · {{item.completed===true?'已完成':item.completed===false?'未完成':'待核对'}}</small>
            </button>
            <div class="event-actions">
              <button type="button" class="button button--secondary button--small" :disabled="working||typeof item.completed!=='boolean'"
                @click="toggleCompletion(item)">{{item.completed?'撤销完成':'完成此片段'}}</button>
              <button type="button" class="button button--secondary button--small" :disabled="working" @click="toggleLock(item)">{{item.locked?'解锁安排':'锁定安排'}}</button>
            </div>
          </article>
        </div>
        <div v-else class="schedule-empty-day">
          <h3>当天没有安排</h3>
          <p>可以添加课程、忙碌时间，或预览任务排程。</p>
        </div>
        <button class="button button--secondary schedule-add" type="button" @click="openNew">添加安排</button>
      </section>

      <section class="schedule-setup" aria-label="任务排程">
        <h2>任务排程</h2>

        <div class="ps-card">
          <fieldset class="ps-fieldset" :disabled="working">
            <legend class="visually-hidden">选择排程任务</legend>
            <div class="ps-card__head">
              <h3>选择排程任务</h3>
              <span class="ps-pill">已选 {{ selectedIds.length }} 项</span>
            </div>

            <div class="ps-extra-row">
              <label class="ps-field-label">添加其他事项的任务
                <select v-model="extraCase">
                  <option value="">选择事项</option>
                  <option v-for="c in (cases.items||[]).filter(c=>c.id!==caseId && c.relevance!=='FALSE')" :key="c.id" :value="c.id">{{c.title}}</option>
                </select>
              </label>
              <button type="button" class="button button--secondary button--small ps-load-btn" :disabled="!extraCase" @click="addCaseTasks">载入任务</button>
            </div>

            <div class="task-pick-list">
              <div v-for="task in availableTasks" :key="task.id" class="schedule-task-option" :class="{checked: selectedIds.includes(task.id)}">
                <label class="task-pick-main">
                  <input type="checkbox" v-model="selectedIds" :value="task.id">
                  <span class="task-pick-title">{{task.title}}</span>
                  <span v-if="taskCaseTitle(task)" class="task-case-chip">{{taskCaseTitle(task)}}</span>
                </label>
                <ScheduleEvidence :ids="task.evidence_ids" :case-id="task.case_id ?? caseId"/>
              </div>
            </div>

            <div class="pref-inline">
              <label class="pref-inline__label" for="pref-start-hour">偏好开始时间</label>
              <select id="pref-start-hour" v-model.number="preferredHour" class="pref-hour-select">
                <option v-for="h in 24" :key="h-1" :value="h-1">{{ String(h-1).padStart(2, '0') }}:00</option>
              </select>
            </div>
          </fieldset>
        </div>

        <details class="schedule-fold">
          <summary>填写步骤耗时与拆分方式</summary>
          <form class="fold-body" @submit.prevent="savePlanning">
            <label class="ps-field-label">排程步骤
              <select v-model="planning.task_id" required aria-label="排程步骤">
                <option value="">请选择步骤</option>
                <option v-for="task in tasks" :key="task.id" :value="task.id">{{task.title}}</option>
              </select>
            </label>
            <div class="ps-grid-2">
              <label class="ps-field-label">估计耗时分钟<input v-model.number="planning.duration_minutes" type="number" min="1" max="1440" required></label>
              <div class="ps-field-label">
                <span>分段策略</span>
                <label class="ps-toggle-row">
                  <span>允许分段安排</span>
                  <input v-model="planning.splittable" type="checkbox">
                </label>
              </div>
            </div>
            <div class="ps-grid-2">
              <label class="ps-field-label">最小片段分钟<input v-model.number="planning.min_chunk_minutes" type="number" min="30" max="240" step="30"></label>
              <label class="ps-field-label">最大片段分钟<input v-model.number="planning.max_chunk_minutes" type="number" min="30" max="240" step="30"></label>
            </div>
            <div class="ps-grid-2">
              <label class="ps-field-label">重要性（0至1）<input v-model.number="planning.importance" type="number" min="0" max="1" step="0.1"></label>
              <label class="ps-field-label">执行偏好（0至1）<input v-model.number="planning.preference" type="number" min="0" max="1" step="0.1"></label>
            </div>
            <button class="button button--secondary button--small button--block" :disabled="working||!planning.task_id">保存步骤排程设置</button>
          </form>
        </details>

        <details class="schedule-fold">
          <summary>排程偏好（仅用于本次草稿）</summary>
          <div class="fold-body">
            <div class="ps-grid-2">
              <label class="ps-field-label">每天开始时间
                <select v-model.number="preferences.work_start_hour">
                  <option v-for="h in 23" :key="h-1" :value="h-1">{{ String(h-1).padStart(2, '0') }}:00</option>
                </select>
              </label>
              <label class="ps-field-label">每天结束时间
                <select v-model.number="preferences.work_end_hour">
                  <option v-for="h in 23" :key="h" :value="h">{{ String(h).padStart(2, '0') }}:00</option>
                </select>
              </label>
            </div>
            <div class="ps-grid-2">
              <label class="ps-field-label">安排间缓冲分钟<input v-model.number="preferences.buffer_minutes" type="number" min="0" max="120"></label>
              <label class="ps-field-label">每日任务分钟上限<input v-model.number="preferences.daily_max_minutes" type="number" min="30" max="1380"></label>
            </div>
          </div>
        </details>

        <details class="schedule-fold">
          <summary>查看课程表占用</summary>
          <ClientCalendarPanel :tasks="tasks"/>
        </details>

        <div class="schedule-consent">
          <label class="consent-row">
            <input v-model="calendarConsent" type="checkbox">
            同意使用课程表占用生成账户排程草稿
          </label>
          <details class="consent-detail">
            <summary>查看发送字段与保存说明</summary>
            <p>预览时会向排程服务发送未来 14 天的课程表占用起止时间、时段与依据标识及课程表版本，用于生成并保存在当前账户的排程草稿；课程名称与原文件不随请求发送。</p>
          </details>
        </div>

        <div class="schedule-actions">
          <button class="button button--primary button--block" type="button" :disabled="working||!selectedIds.length" @click="makePreview">{{working?'处理中…':'预览任务排程'}}</button>
        </div>
      </section>

      <section v-if="candidates.length" class="ps-card candidate-panel" aria-label="比较候选方案">
        <fieldset class="ps-fieldset" :disabled="working">
          <legend class="visually-hidden">比较候选方案</legend>
          <div class="ps-card__head">
            <h3>比较候选方案</h3>
            <span class="ps-pill">共 {{candidates.length}} 个方案</span>
          </div>

          <div class="cand-list">
            <label v-for="(plan,index) in candidates" :key="plan.draft_id" class="cand-card"
              :class="{selected: preview?.draft_id===plan.draft_id}">
              <div class="cand-card__top">
                <span class="cand-card__title">
                  <input type="radio" name="schedule-candidate" :checked="preview?.draft_id===plan.draft_id"
                    @change="preview=plan;if (!draftExpired) resetNotice()">
                  <b>方案 {{index+1}}</b>
                  <span v-if="preview?.draft_id===plan.draft_id" class="ps-pill ps-pill--solid">当前已选</span>
                  <span v-else-if="plan.metrics && bestMetrics && Number(plan.metrics.cost)===bestMetrics.cost" class="ps-pill">推荐</span>
                </span>
                <span v-if="plan.metrics" class="cand-cost-pill">成本 {{plan.metrics.cost}}</span>
                <span v-else class="ps-pill ps-pill--info">已编辑 · 第 {{plan.revision}} 版</span>
              </div>
              <div v-if="plan.metrics" class="cand-metrics">
                <div class="cand-metric">
                  <span>覆盖</span>
                  <strong>{{plan.metrics.scheduled_tasks}}/{{selectedIds.length}} 项</strong>
                </div>
                <div class="cand-metric" :class="{'cand-metric--diff': bestMetrics && Date.parse(plan.metrics.finish_at) > bestMetrics.finishAt}">
                  <span>完成时间</span>
                  <strong>{{displayDateTime(plan.metrics.finish_at)}}</strong>
                </div>
                <div class="cand-metric">
                  <span>单日峰值</span>
                  <strong>{{plan.metrics.peak_minutes}} 分钟</strong>
                </div>
                <div class="cand-metric" :class="{'cand-metric--diff': bestMetrics && Number(plan.metrics.preference_distance_minutes) > bestMetrics.deviation}">
                  <span>平均偏离</span>
                  <strong>{{plan.metrics.preference_distance_minutes}} 分钟</strong>
                </div>
              </div>
            </label>
          </div>

          <button type="button" class="button button--secondary button--small button--block" @click="clearCandidates">取消本次预览</button>
        </fieldset>
      </section>

      <div v-if="rejected.length" class="ps-card rejected-panel">
        <div v-for="item in rejected" :key="item.task_id" class="rejected-row">
          <b>{{item.title}}</b>
          <p>{{item.detail}}</p>
          <ScheduleEvidence :ids="item.evidence_ids" :case-id="evidenceCase(item)"/>
        </div>
      </div>

      <section v-if="preview" class="ps-card preview-panel" aria-label="排程建议">
        <header class="preview-head">
          <div>
            <span class="text-label">排程建议</span>
            <h3>{{preview.suggestions.length}} 个安排片段</h3>
          </div>
          <span v-if="comparison" class="ps-pill ps-pill--info">第 {{comparison.revision}} 版 → 第 {{preview.revision}} 版</span>
        </header>

        <div class="preview-actions">
          <button type="button" class="button button--secondary button--small" :disabled="working||draftExpired||!!segmentEdit" @click="recalculate">保留固定片段并重算</button>
          <button type="button" class="button button--primary button--small" :disabled="working||draftExpired||!!segmentEdit||!preview.suggestions.length" @click="confirmDraft">{{draftExpired?'草案已过时':'确认整份排程'}}</button>
        </div>

        <div class="seg-list">
          <article v-for="item in preview.suggestions" :key="item.task_id+item.starts_at" class="seg-card"
            :class="{'seg-card--fixed': item.fixed, 'seg-card--changed': !item.fixed && !!previousTime(item)}">
            <div class="seg-card__top">
              <div class="seg-card__name">
                <b>{{item.title}}</b>
                <span v-if="item.segment_count>1" class="seg-part-tag">第{{item.segment_index}}/{{item.segment_count}}段</span>
              </div>
              <span v-if="item.fixed" class="ps-pill">已固定</span>
              <span v-else-if="comparison && previousTime(item)" class="ps-pill ps-pill--info">时间已调整</span>
              <span v-else-if="comparison && !comparison.previousByKey.has(segmentKey(item))" class="ps-pill">本次新增</span>
            </div>

            <div v-if="comparison && previousTime(item)" class="seg-diff-strip">
              <span class="seg-diff-old">重算前 {{previousTime(item)}}</span>
              <span class="seg-diff-new">当前 {{segmentRange(item)}} · {{item.scheduled_minutes}} 分钟</span>
            </div>
            <div v-else class="seg-time-line">
              <span>{{comparison ? '当前 ' : ''}}{{segmentRange(item)}}</span>
              <span class="seg-time-dur">{{item.scheduled_minutes}} 分钟</span>
            </div>

            <div class="seg-card__foot">
              <ScheduleEvidence :ids="item.evidence_ids" :case-id="evidenceCase(item)"/>
              <button type="button" class="button button--secondary button--small" :disabled="working||draftExpired" @click="openSegment(item)">编辑片段</button>
            </div>

            <fieldset v-if="segmentEdit && segmentEdit.taskId===item.task_id && segmentEdit.index===item.segment_index"
              class="seg-inline-editor" :disabled="working||draftExpired">
              <legend class="visually-hidden">调整第 {{item.segment_index}} 段</legend>
              <strong class="seg-editor-title">调整第 {{item.segment_index}} 段</strong>
              <label class="ps-field-label">开始时间<input v-model="segmentEdit.start" type="datetime-local" :disabled="segmentEdit.wasFixed"></label>
              <label class="seg-fix-check"><input v-model="segmentEdit.fixed" type="checkbox">固定片段时间</label>
              <div class="seg-editor-btns">
                <button type="button" class="button button--secondary button--small" @click="segmentEdit=null">取消编辑</button>
                <button type="button" class="button button--primary button--small" :disabled="!segmentEdit.start" @click="saveSegment">保存草案新版</button>
              </div>
            </fieldset>
          </article>

          <article v-for="item in comparison?.removed" :key="'removed/'+segmentKey(item)" class="seg-card seg-card--removed">
            <div class="seg-card__top">
              <b>{{item.title}} · 第 {{item.segment_index}} 段</b>
              <span class="ps-pill ps-pill--neutral">本版已移除</span>
            </div>
            <div class="seg-diff-old">原时段 {{segmentRange(item)}}</div>
            <ScheduleEvidence :ids="item.evidence_ids" :case-id="evidenceCase(item)"/>
          </article>
        </div>

        <div v-if="preview.unscheduled.length" class="schedule-unscheduled-box">
          <b>未排入本版（{{preview.unscheduled.length}} 项）</b>
          <div v-for="item in preview.unscheduled" :key="item.task_id" class="unscheduled-row">
            <span>{{item.title}}：{{reasonLabels[item.reason]||item.detail}}</span>
            <ScheduleEvidence :ids="item.evidence_ids" :case-id="evidenceCase(item)"/>
          </div>
        </div>
      </section>
    </template>

    <AppBottomSheet :open="formOpen" :title="formTitle" @close="formOpen=false">
      <form class="form-card schedule-form" @submit.prevent="save">
        <label>标题<input v-model="form.title" required maxlength="200"></label>
        <label>类型<select v-model="form.kind"><option value="busy">忙碌时间</option><option value="course">课程</option><option value="task">事项步骤</option></select></label>
        <label v-if="form.kind==='task'">关联步骤
          <select v-model="form.task_id" required>
            <option value="">请选择步骤</option>
            <option v-if="showOriginalTask" :value="originalTaskId">保留原关联步骤（详情待核对）</option>
            <option v-for="task in tasks" :key="task.id" :value="task.id">{{task.title}}</option>
          </select>
        </label>
        <label v-if="!editingId&&form.kind!=='task'">连续每周次数<input v-model.number="form.repeat_count" type="number" min="1" max="13"></label>
        <div class="schedule-times">
          <label>开始时间<input v-model="form.starts_at" type="datetime-local" required></label>
          <label>结束时间<input v-model="form.ends_at" type="datetime-local" required></label>
        </div>
        <label v-if="androidReminders && form.repeat_count===1"><input type="checkbox" v-model="remind" :disabled="!reminderReady">在开始时通过本机通知提醒</label>
        <div class="button-row"><button v-if="editingId" class="button button--danger" type="button" :disabled="working" @click="remove()">删除</button><button class="button button--primary" :disabled="working">{{working?'保存中…':'保存'}}</button></div>
      </form>
    </AppBottomSheet>
  </section>
</template>

<style scoped>
.plan-schedule { padding-bottom: 16px; }
.schedule-event { display: block; cursor: default; }
.event-detail { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 3px 10px; align-items: center; width: 100%; min-height: 44px; text-align: left; border: 0; background: transparent; padding: 0; color: inherit; cursor: pointer; }
.event-detail span { grid-row: span 2; font-size: .8rem; font-variant-numeric: tabular-nums; }
.event-detail b { overflow-wrap: anywhere; }
.event-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }

.schedule-day-panel, .schedule-setup, .schedule-times {
  display: grid;
  min-width: 0;
  gap: var(--space-3);
}
.schedule-day-panel {
  padding: var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  background: var(--color-surface);
  box-shadow: var(--shadow-card);
}
.schedule-day-panel .schedule-toolbar,
.schedule-day-panel .schedule-week,
.schedule-day-panel .schedule-legend { margin: 0; }
.schedule-day-panel .schedule-week { padding: 0; box-shadow: none; }
.schedule-load-error {
  display: grid;
  justify-items: start;
  gap: var(--space-2);
  margin: 0;
}
.schedule-load-error p { margin: 0; }
.schedule-empty-day { padding-top: var(--space-3); border-top: 1px solid var(--color-border); }
.schedule-empty-day h3, .schedule-empty-day p { margin: 0 0 var(--space-1); }
.schedule-add { justify-self: start; }

.schedule-setup { margin-top: var(--space-5); }
.schedule-setup > h2 { font-size: var(--text-section); }

.ps-card {
  min-width: 0;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  padding: 14px;
  box-shadow: var(--shadow-card);
  display: grid;
  gap: 12px;
}
.candidate-panel, .rejected-panel, .preview-panel { margin-top: 14px; }
.ps-fieldset {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  display: grid;
  gap: 12px;
}
.ps-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ps-card__head h3 { margin: 0; font-size: 16px; font-weight: 800; }

.ps-pill {
  display: inline-flex;
  align-items: center;
  padding: 3px 9px;
  border-radius: var(--radius-pill);
  background: var(--color-primary-soft);
  color: var(--color-primary-strong);
  font-size: 11px;
  font-weight: 750;
  white-space: nowrap;
}
.ps-pill--solid { background: var(--color-primary-strong); color: #fff; }
.ps-pill--info { background: var(--color-info-soft); color: #1962a8; }
.ps-pill--neutral { background: #eef3f2; color: var(--color-text-secondary); }

.ps-field-label {
  display: block;
  min-width: 0;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--color-text-secondary);
}
.ps-extra-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  align-items: end;
}
.ps-load-btn { min-height: 41px; }

.task-pick-list { display: grid; gap: 8px; }
.schedule-task-option {
  display: grid;
  gap: 7px;
  padding: 10px 11px;
  border: 1px solid var(--color-border);
  border-radius: 13px;
  background: #fcfefe;
  transition: background .15s ease, border-color .15s ease;
}
.schedule-task-option.checked {
  background: #f1fbf8;
  border-color: #88d5c2;
}
.task-pick-main {
  display: flex;
  align-items: center;
  gap: 9px;
  cursor: pointer;
}
.task-pick-title {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  font-weight: 750;
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}
.task-case-chip {
  flex: none;
  max-width: 44%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: #e4f2ef;
  color: #216659;
  font-size: 11px;
  font-weight: 650;
}

.pref-inline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  background: #f4faf8;
  border: 1px solid #dfede9;
}
.pref-inline__label {
  font-size: 13px;
  font-weight: 700;
  color: var(--color-text-primary);
}
.pref-hour-select {
  width: 96px;
  flex: none;
  margin-top: 0;
  padding: 7px 10px;
  font-size: 14px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  background: var(--color-surface);
}

.schedule-fold {
  min-width: 0;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 16px;
  box-shadow: var(--shadow-card);
  overflow: hidden;
}
.schedule-fold > summary {
  list-style: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 46px;
  padding: 12px 14px;
  background: #f9fdfc;
  color: var(--color-primary-strong);
  font-size: 14px;
  font-weight: 750;
  cursor: pointer;
}
.schedule-fold > summary::-webkit-details-marker { display: none; }
.schedule-fold > summary::after { content: '⌄'; font-size: 14px; color: var(--color-text-secondary); }
.schedule-fold[open] > summary { border-bottom: 1px solid #e9f2f0; }
.schedule-fold[open] > summary::after { content: '⌃'; }
.fold-body {
  display: grid;
  gap: 10px;
  padding: 12px 14px 14px;
}
.schedule-fold > .surface-card {
  margin: 0;
  padding: 12px 14px 14px;
  border: 0;
  border-radius: 0;
  box-shadow: none;
}
.schedule-fold :deep(.calendar-panel__head > h2) { display: none; }
.ps-grid-2 {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 10px;
}
.ps-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 43px;
  margin-top: 6px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid #d7e5e1;
  background: #fbfdfd;
  color: var(--color-text-primary);
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;
}

.schedule-consent {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--color-primary-soft);
}
.schedule-consent .consent-row { margin: 0; }
.consent-detail summary {
  min-height: 36px;
  display: inline-flex;
  align-items: center;
  color: var(--color-primary-strong);
  font-size: var(--text-caption);
  font-weight: 650;
  cursor: pointer;
}
.consent-detail p {
  margin: var(--space-1) 0 0;
  color: var(--color-text-secondary);
  font-size: var(--text-caption);
  line-height: 1.55;
}
.schedule-setup .schedule-actions { display: block; margin: 0; }

/* 候选方案对比卡片 */
.cand-list { display: grid; gap: 9px; }
.cand-card {
  display: grid;
  gap: 9px;
  padding: 11px 12px;
  border: 1.5px solid var(--color-border);
  border-radius: 14px;
  background: var(--color-surface);
  cursor: pointer;
  transition: border-color .15s ease, box-shadow .15s ease, background .15s ease;
}
.cand-card.selected {
  border-color: var(--color-primary);
  background: linear-gradient(155deg, #effbf7 0%, #ffffff 100%);
  box-shadow: 0 6px 16px rgba(7, 133, 111, 0.11);
}
.cand-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.cand-card__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.cand-card__title b { font-size: 14.5px; }
.cand-cost-pill {
  flex: none;
  padding: 3px 9px;
  border-radius: var(--radius-pill);
  background: #edf5f3;
  color: var(--color-text-primary);
  font-size: 12px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.cand-card.selected .cand-cost-pill {
  background: var(--color-primary-strong);
  color: #fff;
}
.cand-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.cand-metric {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 9px;
  border-radius: 9px;
  background: rgba(238, 247, 245, 0.78);
}
.cand-card.selected .cand-metric { background: rgba(220, 246, 239, 0.58); }
.cand-metric span { font-size: 11px; color: var(--color-text-secondary); white-space: nowrap; }
.cand-metric strong { font-size: 12px; font-weight: 750; font-variant-numeric: tabular-nums; white-space: nowrap; }
.cand-metric--diff { background: rgba(255, 241, 218, 0.75) !important; }
.cand-metric--diff strong { color: #9c5308; }

/* 排程建议与固定重算卡片 */
.preview-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.preview-head h3 { margin: 2px 0 0; font-size: 17px; font-weight: 800; }
.preview-actions {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 8px;
}
.preview-actions .button { width: 100%; }

.seg-list { display: grid; gap: 9px; }
.seg-card {
  display: grid;
  gap: 7px;
  padding: 11px 12px;
  border: 1px solid var(--color-border);
  border-left: 3.5px solid #91beb2;
  border-radius: 13px;
  background: var(--color-surface);
}
.seg-card--fixed {
  border-color: #bfe8dc;
  border-left-color: var(--color-primary);
  background: #f4fcf9;
}
.seg-card--changed {
  border-color: #c8e0f8;
  border-left-color: var(--color-info);
  background: #f6faff;
}
.seg-card--removed {
  border-left-color: var(--color-text-tertiary);
  background: #f7f9f9;
}
.seg-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.seg-card__name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.seg-card__top b { font-size: 14.5px; overflow-wrap: anywhere; }
.seg-part-tag {
  padding: 1px 6px;
  border-radius: 6px;
  background: #eef4f2;
  color: var(--color-text-secondary);
  font-size: 11px;
  font-weight: 650;
}
.seg-time-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-primary);
}
.seg-time-dur {
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  background: #edf4f2;
  color: var(--color-text-secondary);
  font-size: 11.5px;
  font-weight: 600;
}
.seg-diff-strip {
  display: grid;
  gap: 4px;
  padding: 7px 9px;
  border-radius: 9px;
  background: #edf5ff;
  border: 1px solid #d1e6fc;
  font-variant-numeric: tabular-nums;
}
.seg-diff-old {
  font-size: 11.5px;
  color: var(--color-text-secondary);
  text-decoration: line-through;
}
.seg-diff-new {
  font-size: 12.5px;
  font-weight: 750;
  color: #096958;
}
.seg-card__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px solid rgba(226, 236, 233, 0.8);
}

.seg-inline-editor {
  min-width: 0;
  margin: 4px 0 0;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid #cfe2dc;
  background: var(--color-surface);
  display: grid;
  gap: 8px;
}
.seg-editor-title { font-size: 12.5px; }
.seg-fix-check {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
}
.seg-editor-btns {
  display: grid;
  grid-template-columns: 1fr 1.2fr;
  gap: 7px;
}
.seg-editor-btns .button { width: 100%; }

.rejected-row, .unscheduled-row {
  display: grid;
  gap: 4px;
  font-size: 12.5px;
}
.rejected-row p { margin: 0; font-size: 12px; }
.schedule-unscheduled-box {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--color-warning-soft);
  color: #7d4e0d;
  font-size: 12.5px;
}

.schedule-times input { max-width: 100%; }

@media (max-width: 360px) {
  .ps-grid-2, .cand-metrics, .preview-actions { grid-template-columns: 1fr; }
}
</style>
