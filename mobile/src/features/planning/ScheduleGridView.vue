<script setup lang="ts">
import {computed,nextTick,onMounted,onBeforeUnmount,ref,watch} from 'vue';
import {api} from '../../core/http';
import {loadWorkspace} from '../../services/clientWorkspace';
import {expandCourses} from '../../services/timetable';
import ScheduleTimeGrid from './ScheduleTimeGrid.vue';
import {addDays,weekStart,displayInstant,dayKey,gridKind,gridEvidence,minuteLabel,type Segment,type GridItem} from './scheduleGrid';
import {anchorDay,gridFixtures,exceptionalFixtures,fixtureCourses,fixtureEvidence} from './scheduleGridFixtures';
const props=defineProps<{source:'sample'|'account';ownerId?:string}>();
const sample=props.source==='sample';
function homeDay(){return sample?anchorDay:dayKey(new Date().toISOString())}
const mode=ref<'day'|'week'>('day'),selected=ref(homeDay()),exceptional=ref(false);
const days=computed(()=>mode.value==='day'?[selected.value]:Array.from({length:7},(_,i)=>addDays(weekStart(selected.value),i)));
const accountItems=ref<GridItem[]>([]);
const loading=ref(false),error=ref(''),retry=ref(0);
const firstDay=computed(()=>weekStart(selected.value));
const localItems=ref<GridItem[]>([]);
const localError=ref(''),localLoading=ref(false),localRevision=ref(0);
function workspaceChanged(event:Event){
 const owner=(event as CustomEvent).detail?.owner;
 if(!owner || owner===props.ownerId)localRevision.value++;
}
if(!sample){
 onMounted(()=>{
  window.addEventListener('zhishi-client-changed',workspaceChanged);
  window.addEventListener('focus',workspaceChanged);
 });
 onBeforeUnmount(()=>{
  window.removeEventListener('zhishi-client-changed',workspaceChanged);
  window.removeEventListener('focus',workspaceChanged);
 });
 watch([()=>props.ownerId,firstDay,localRevision,retry],async ([owner,start],_,onCleanup)=>{
  let active=true;
  onCleanup(()=>{active=false});
  localItems.value=[];
  localError.value='';
  localLoading.value=!!owner;
  if(!owner)return;
  try{
   const workspace=await loadWorkspace(owner);
   if(!active)return;
   localItems.value=expandCourses(workspace.courses,start,addDays(start,6)).map(block=>({
    id:'local:'+block.id, kind:'course', title:block.title,
    starts_at:block.starts_at, ends_at:block.ends_at, evidence_ids:block.evidence_ids,
    localEvidence:{id:block.evidence_ids[0],text:block.quote},
   }));
  }catch{
   if(active)localError.value='课程表读取失败，请重试';
  }finally{
   if(active)localLoading.value=false;
  }
 },{immediate:true});
 watch([firstDay,()=>props.ownerId,retry],async ([start,owner],_,onCleanup)=>{
  const request=new AbortController();
  onCleanup(()=>request.abort());
  accountItems.value=[];
  loading.value=!!owner;
  error.value='';
  if(!owner)return;
  try{
   const range=new URLSearchParams({from:start+'T00:00:00+08:00',to:addDays(start,7)+'T00:00:00+08:00'});
   const rows:GridItem[]=await api('/api/v1/schedule?'+range,{signal:request.signal});
   if(!request.signal.aborted)accountItems.value=rows.map(row=>({...row,localEvidence:undefined,evidence_ids:row.evidence_ids??[]}));
  }catch{
   if(!request.signal.aborted)error.value='账户日程读取失败';
  }finally{
   if(!request.signal.aborted)loading.value=false;
  }
 },{immediate:true});
}
const evidence:Record<string,string>=sample?fixtureEvidence:{};
const items=computed(()=>sample?(exceptional.value?exceptionalFixtures:gridFixtures):[...accountItems.value,...localItems.value]);
const detail=ref<GridItem|null>(null);
const group=ref<Segment[]>([]);
const dialog=ref<HTMLDialogElement|null>(null);
let trigger:HTMLElement|null=null;
async function present(element:HTMLElement){
 trigger=element;
 await nextTick();
 if(dialog.value && !dialog.value.open)dialog.value.showModal();
}
function show(item:GridItem,element:HTMLElement){
 group.value=[];
 detail.value=item;
 present(element);
}
function openGroup(segments:Segment[],element:HTMLElement){
 group.value=segments;
 detail.value=null;
 present(element);
}
async function selectMember(item:GridItem){
 detail.value=item;
 await nextTick();
 dialog.value?.querySelector<HTMLHeadingElement>('h2')?.focus();
}
async function backToGroup(){
 const id=detail.value?.id;
 detail.value=null;
 await nextTick();
 const buttons=dialog.value?.querySelectorAll<HTMLElement>('[data-overlap-item]');
 Array.from(buttons??[]).find(button=>button.dataset.overlapItem===id)?.focus();
}
function close(){
 dialog.value?.close();
 group.value=[];
 detail.value=null;
 trigger?.focus({preventScroll:true});
 trigger=null;
}
function navigate(n:number){selected.value=addDays(selected.value,n*(mode.value==='day'?1:7))}
function changeDay(day:string){selected.value=day;mode.value='day'}
function monthDay(date:string){return Number(date.slice(5,7))+'月'+Number(date.slice(8))+'日'}
const rangeTitle=computed(()=>{
 const [start]=days.value;
 if(mode.value==='day')return monthDay(start)+' · 周'+'日一二三四五六'[new Date(start+'T00:00:00Z').getUTCDay()];
 const end=days.value[6];
 return monthDay(start)+' – '+(start.slice(0,7)===end.slice(0,7)?Number(end.slice(8))+'日':monthDay(end));
});
watch(items,current=>{
 if((detail.value && !current.includes(detail.value))||group.value.some(s=>!current.includes(s.item)))close();
});
const references=computed(()=>{
 const item=detail.value;
 return item ? item.evidence_ids.map(id=>gridEvidence(item,id,evidence)).filter(Boolean) : [];
});
const incomplete=computed(()=>!!(error.value || localError.value || loading.value || localLoading.value));
</script>
<template>
 <section class="grid-demo" :aria-label="sample?'离线样例网格':'账户日程网格'">
  <div class="toolbar">
   <div class="sectionhead">
    <h2>{{sample?'离线样例网格':'账户日程网格'}}</h2>
    <div class="seg" role="group" aria-label="时间网格视图">
     <button aria-label="日视图" :aria-pressed="mode==='day'" @click="mode='day'">日</button>
     <button aria-label="周视图" :aria-pressed="mode==='week'" @click="mode='week'">周</button>
    </div>
   </div>
   <div class="range-row">
    <button class="step" :aria-label="mode==='day'?'前一天':'前一周'" @click="navigate(-1)">‹</button>
    <label class="range" :title="selected"><img src="/assets/icons/actions/icon_calendar.svg" alt=""><b aria-live="polite">{{rangeTitle}}</b>
     <input type="date" aria-label="选择日期" :value="selected" @change="($event.target as HTMLInputElement).value && (selected=($event.target as HTMLInputElement).value)">
    </label>
    <button class="step" :aria-label="mode==='day'?'后一天':'后一周'" @click="navigate(1)">›</button>
   </div>
   <div class="legend"><span><i class="course"></i>课程</span><span><i class="task"></i>任务</span><span><i class="busy"></i>忙碌</span>
    <button class="jump" :aria-label="sample?'回到样例周':'今天'" @click="selected=homeDay()">{{sample?'样例周':'今天'}}</button>
   </div>
  </div>
  <p v-if="error" class="read-error" role="alert">账户日程读取失败。{{localItems.length && !localError && !localLoading ? '仍可查看课程表。' : ''}}<button @click="retry++">重试</button></p>
  <p v-if="localError" class="read-error" role="alert">{{localError}} <button @click="localRevision++">重试</button></p>
  <p v-if="loading || localLoading" class="loading-status" role="status">正在读取日程与课程表</p>
  <ScheduleTimeGrid v-if="items.length || !incomplete" :incomplete="incomplete" :sample="sample" :items="items" :days="days" :selected="selected" :evidence="evidence" @select="show" @overlap="openGroup" @day="changeDay"/>
  <label v-if="sample" class="exception-toggle"><input v-model="exceptional" type="checkbox">查看异常样例</label>
  <dialog ref="dialog" class="grid-detail" aria-labelledby="grid-dialog-title" @cancel.prevent="close" @click="$event.target===dialog && close()">
   <header><h2 id="grid-dialog-title" tabindex="-1">{{detail?'时段详情':'重叠安排'}}</h2><button :aria-label="detail?(sample?'关闭样例详情':'关闭日程详情'):'关闭重叠安排'" @click="close">×</button></header>
   <div class="detail-body">
    <template v-if="detail">
     <h3>{{detail.title}}</h3><p class="detail-meta">{{gridKind(detail)}} · {{sample?'离线样例':detail.localEvidence?'课程表保存':'账户日程'}}</p>
     <p class="when">{{displayInstant(detail.starts_at)}} — {{displayInstant(detail.ends_at)}}</p>
     <p v-if="dayKey(detail.starts_at)!==dayKey(detail.ends_at)">跨日，按午夜分段显示。</p>
     <p v-if="sample && detail.courseId">{{fixtureCourses[detail.courseId]||'课程详情待核对'}}</p>
     <h4>依据</h4><blockquote v-for="(text,i) in references" :key="i">{{text}}</blockquote>
     <p v-if="!references.length || references.length!==detail.evidence_ids.length" class="warning">待核对：依据缺失或无效。</p>
     <button v-if="group.length" class="aux" @click="backToGroup">返回重叠安排</button>
    </template>
    <template v-else-if="group.length">
     <p class="detail-meta">{{group[0].day}} · {{group.length}} 项</p>
     <button v-for="s in group" :key="s.item.id" class="option" :data-overlap-item="s.item.id" @click="selectMember(s.item)">
      <span>{{minuteLabel(s.start)}}–{{minuteLabel(s.end)}} · {{gridKind(s.item)}}</span><b>{{s.item.title}}</b>
      <span v-if="!s.item.evidence_ids.length || s.item.evidence_ids.some(id=>!gridEvidence(s.item,id,evidence))" class="option-badge">待核对</span>
     </button>
    </template>
   </div>
  </dialog>
 </section>
</template>
<style scoped>
.grid-demo { min-width:0; margin-top:10px; padding-bottom:14px; }
.grid-demo button { border:0; background:transparent; color:inherit; font:inherit; cursor:pointer; }
.grid-demo button:focus-visible,.range:focus-within { outline:3px solid var(--color-primary); outline-offset:-3px; }
.toolbar { padding:12px 14px 6px; border:1px solid var(--color-border); border-radius:var(--radius-card); background:var(--color-surface); box-shadow:var(--shadow-card); }
.sectionhead,.range-row,.legend,.grid-detail header { display:flex; align-items:center; justify-content:space-between; }
.sectionhead h2,.grid-detail h2 { margin:0; font-size:18px; font-weight:800; }
.seg { display:flex; padding:3px; gap:2px; background:var(--color-surface-secondary); border-radius:11px; }
.seg button { min-width:38px; min-height:32px; padding:3px 10px; font-size:13px; font-weight:650; border-radius:8px; color:var(--color-text-secondary); }
.seg button[aria-pressed=true] { background:var(--color-surface); color:var(--color-primary-strong); box-shadow:0 2px 8px rgba(20,75,65,.09); }
.range-row { margin:6px 0 2px; gap:4px; }
.range { position:relative; min-width:0; min-height:42px; display:flex; align-items:center; gap:7px; justify-content:center; }
.range b { font-size:15.5px; font-variant-numeric:tabular-nums; }
.range img { width:18px; }
.range input { position:absolute; inset:0; opacity:0; width:100%; height:100%; cursor:pointer; }
.range input::-webkit-calendar-picker-indicator { position:absolute; inset:0; width:auto; height:auto; cursor:pointer; }
button.step { font-size:24px; line-height:1; min-height:42px; min-width:42px; color:var(--color-primary-strong); }
.legend { justify-content:flex-start; gap:13px; border-top:1px solid #edf3f1; padding-top:4px; }
.legend span { display:flex; align-items:center; gap:5px; color:var(--color-text-secondary); font-size:12.5px; }
.legend i { width:8px; height:8px; border-radius:3px; }
.course { background:#4b92e3; }.task { background:#1ea88d; }.busy { background:#8674db; }
button.jump,button.aux { min-height:36px; color:var(--color-primary-strong); font-size:13px; font-weight:700; }
.jump { margin-left:auto; }
.loading-status { margin:10px 2px 0; font-size:12.5px; color:var(--color-text-secondary); }
.exception-toggle { min-height:38px; display:flex; align-items:center; gap:8px; margin-top:8px; font-size:13px; }
.exception-toggle input { accent-color:var(--color-primary); }
.read-error,.warning { padding:10px 12px; border-radius:var(--radius-md); background:var(--color-warning-soft); color:#845312; font-size:12.5px; overflow-wrap:anywhere; }
.read-error { margin-top:10px; }.read-error button { text-decoration:underline; min-height:36px; font-weight:700; }
.grid-detail { position:fixed; inset:auto 0 0; margin:0 auto; width:min(420px,100%); max-width:100%; max-height:78dvh; padding:0; overflow:auto; border:0; border-radius:20px 20px 0 0; color:var(--color-text-primary); background:var(--color-surface); box-shadow:var(--shadow-floating); }
.grid-detail::backdrop { background:#102d365e; }
.grid-detail header { padding:8px 14px; border-bottom:1px solid var(--color-border); }
.grid-detail header button { height:42px; width:42px; font-size:24px; color:var(--color-text-secondary); }
.detail-body { display:grid; gap:10px; padding:14px 16px calc(16px + env(safe-area-inset-bottom)); }
.detail-body h3,.detail-body h4,.detail-body p,.detail-body blockquote { margin:0; overflow-wrap:anywhere; }
.detail-body h3 { font-size:17px; }.detail-body h4 { font-size:13.5px; }
.detail-meta { font-size:12.5px; color:var(--color-text-secondary); }
.when { padding:10px 12px; border-radius:10px; background:var(--color-surface-secondary); font-weight:650; font-variant-numeric:tabular-nums; }
.detail-body blockquote { padding:10px 12px; border-left:3px solid var(--color-primary); border-radius:0 10px 10px 0; background:#f2f9f7; color:#355057; font-size:12.5px; line-height:1.55; }
.detail-body .option { display:grid; gap:3px; text-align:left; width:100%; min-height:48px; padding:10px 0; border-top:1px solid var(--color-border); overflow-wrap:anywhere; }
.option span { font-size:12.5px; color:var(--color-text-secondary); }
.option-badge { width:fit-content; padding:2px 7px; border-radius:999px; background:var(--color-warning-soft); color:#8c550c !important; font-size:11px !important; font-weight:700; }
</style>
