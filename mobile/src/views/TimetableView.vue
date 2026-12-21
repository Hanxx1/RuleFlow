<script setup lang="ts">
import {computed,nextTick,onMounted,onScopeDispose,ref,watch} from 'vue';
import type {LocationQuery, RouteLocationRaw} from 'vue-router';
import AppBottomSheet from '../components/AppBottomSheet.vue';
import AppHeader from '../components/AppHeader.vue';
import {useAccountStore} from '../stores/account';
import {loadWorkspace,saveWorkspace,emptyWorkspace,type Course} from '../services/clientWorkspace';
import {parseTimetableText,syntheticCourses,validateCourse} from '../services/timetable';
import {applyImport,chooseMeeting,hasImportChange,previewImport,type ImportRow} from '../services/timetableImport';
import {api} from '../core/http';
import {requirePrivacyReview} from '../services/privacyGuard';
// Keep the originating view in the timetable URL across reloads and guide visits.
defineOptions({
  beforeRouteEnter(to, from) {
    if (to.query.from) return;
    if (from.path === '/profile') {
      return {path: to.path, query: {...to.query, from: 'profile'}, hash: to.hash};
    }
    if (from.path === '/plan' && typeof from.query.case === 'string') {
      return {path: to.path, query: {...to.query, from: 'schedule', case: from.query.case}, hash: to.hash};
    }
  },
});
function timetableReturnTo({from, case: caseId}: LocationQuery): RouteLocationRaw {
  if (from === 'profile') return '/profile';
  if (from === 'schedule' && typeof caseId === 'string') {
    return {path: '/plan', query: {tab: 'schedule', case: caseId}};
  }
  return {path: '/plan', query: {tab: 'schedule'}};
}

const account=useAccountStore(),owner=computed(()=>account.user?.id||'offline'),data=ref(emptyWorkspace(owner.value)),error=ref(''),message=ref('');
type PreviewRow=ImportRow & {edited?:{weekday:boolean; parity:boolean; time:boolean; weeks:boolean}};
const semesterStart=ref('2026-09-07'),semesterEnd=ref('2027-01-10'),text=ref(''),rows=ref<PreviewRow[]>([]),unparsed=ref<string[]>([]),consent=ref(false),file=ref<File|null>(null);
const form=ref({title:'',weekday:1,startTime:'08:00',endTime:'10:00',startWeek:1,endWeek:18,parity:'all' as Course['parity']});
const previewRevision=ref(-1),saving=ref(false),ready=ref(false);
const selected=ref<string[]>([]);
const selectedRows=computed(()=>rows.value.filter(row=>selected.value.includes(row.source.id)));
const displayRows=computed(()=>rows.value.filter(row=>row.kind!=='missing'));
const labels:Record<ImportRow['kind'],string>={added:'新增',changed:'更新',unchanged:'已存在',ambiguous:'新增',missing:''};
const parsing=ref(false);
type Panel = 'term' | 'manual' | 'import' | 'course';
const panel = ref<Panel | null>(null);
const importMode = ref<'text' | 'file'>('text');
const activeCourseId = ref('');
const activeCourse = computed(() => data.value.courses.find(c => c.id === activeCourseId.value));
const days = '一二三四五六日';
const parities = {all:'每周', odd:'单周', even:'双周'};
const groups = computed(() => Array.from(days, (day, index) => ({
  day, courses: data.value.courses.filter(c => c.weekday === index + 1).sort((a,b) => a.startTime.localeCompare(b.startTime)),
})).filter(group => group.courses.length));
const titles = {term:'学期设置', manual:'手工录入课程', import:'导入课程表', course:'课程详情'};
const panelTitle = computed(() => panel.value === 'course' ? activeCourse.value?.title || titles.course : panel.value ? titles[panel.value] : '');
const manualTrigger = ref<HTMLButtonElement | null>(null);
let trigger: HTMLElement | null = null;
function openPanel(next:Panel, event:MouseEvent, course?:Course) {
  trigger = event.currentTarget as HTMLElement;
  activeCourseId.value = course?.id || '';
  error.value = ''; message.value = '';
  importMode.value = 'text';
  panel.value = next;
}
function dismissPanel() {
  if (panel.value === 'import') {
    clearPreview();
    file.value = null;
    consent.value = false;
  }
  panel.value = null;
  const target = trigger;
  trigger = null;
  nextTick(() => (target?.isConnected ? target : manualTrigger.value)?.focus({preventScroll:true}));
}
function switchImport(mode:'text'|'file') {
  if (mode === importMode.value) return;
  clearPreview();
  file.value = null;
  consent.value = false;
  message.value = ''; error.value = '';
  importMode.value = mode;
}

let request:AbortController|null=null;
function cancelUpload(){
  request?.abort();
  request=null;
  parsing.value=false;
}
function clearPreview(){cancelUpload();selected.value=[];rows.value=[];unparsed.value=[];previewRevision.value=-1}
watch([text,semesterStart,semesterEnd],clearPreview,{flush:'sync'});
watch(file,()=>{consent.value=false;clearPreview()},{flush:'sync'});
watch(consent,allowed=>{if(!allowed)cancelUpload()},{flush:'sync'});
let loadVersion=0;
onScopeDispose(()=>{loadVersion++;cancelUpload()});
async function reload(){if(panel.value)dismissPanel();const version=++loadVersion,identity=owner.value;ready.value=false;clearPreview();text.value='';file.value=null;consent.value=false;message.value='';error.value='';data.value=emptyWorkspace(identity);try{const loaded=await loadWorkspace(identity);if(version===loadVersion&&identity===owner.value){data.value=loaded;ready.value=true}}catch(e:any){if(version===loadVersion)error.value=e.message}}
onMounted(reload);watch(owner,reload,{flush:'sync'});
async function persist(courses:Course[],success:string){
  if(saving.value || !ready.value)return;
  const identity=owner.value,version=loadVersion;
  const current=()=>owner.value===identity && loadVersion===version;
  saving.value=true;
  error.value='';message.value='';
  try{
    // Workspace is a JSON record. Detach nested Vue proxies before the first await.
    const snapshot=JSON.parse(JSON.stringify({...data.value,courses}));
    const saved=await saveWorkspace(snapshot,undefined,current);
    if(current()){
      data.value=saved;
      clearPreview();
      if(panel.value==='manual' || panel.value==='import' || (panel.value==='course' && !activeCourse.value)) dismissPanel();
      message.value=success;
    }
  }catch(e:any){if(current())error.value=e.message}
  finally{saving.value=false}
}
async function add(){
  try{
    const id=crypto.randomUUID();
    const course:Course={...form.value,id,semesterStart:semesterStart.value,semesterEnd:semesterEnd.value,
      evidence:{id:'block:client:'+id,text:`用户填写课程表：${form.value.title}，周${form.value.weekday} ${form.value.startTime}-${form.value.endTime}，${form.value.startWeek}-${form.value.endWeek}周 ${form.value.parity}`},cancelledDates:[]};
    validateCourse(course);
    await persist([...data.value.courses,course],'课程已保存，排程会避开上课时间。');
  }catch(e:any){error.value=e.message}
}
function parse(){
  clearPreview();error.value='';message.value='';
  if(!ready.value)return;
  const result=parseTimetableText(text.value,semesterStart.value,semesterEnd.value);
  rows.value=previewImport(data.value.courses,result.courses);
  selected.value=rows.value.filter(row=>row.kind==='changed'||row.kind==='added'||row.kind==='unchanged').map(row=>row.source.id);
  unparsed.value=result.unparsed;
  previewRevision.value=data.value.revision;
}
async function confirmImport(){
  if(saving.value || !ready.value || !selectedRows.value.some(hasImportChange))return;
  try{
    if(data.value.revision!==previewRevision.value)throw Error('课程表已变化，请重新预览');
    await persist(applyImport(data.value.courses,selectedRows.value),'');
  }catch(e:any){error.value=e.message}
}
function resolveMeeting(row:PreviewRow,choice:string){
  const next=chooseMeeting(row,choice);
  // Always read the current inputs for edited fields, even when they match a target's saved corrections.
  const baseline=row.before ? chooseMeeting(row,row.before.id).draft : row.source;
  const {weekday,startTime,endTime,startWeek,endWeek,parity}=row.draft;
  const edited={
    weekday:row.edited?.weekday || weekday!==baseline.weekday,
    parity:row.edited?.parity || parity!==baseline.parity,
    time:row.edited?.time || startTime!==baseline.startTime || endTime!==baseline.endTime,
    weeks:row.edited?.weeks || startWeek!==baseline.startWeek || endWeek!==baseline.endWeek,
  };
  if(edited.weekday)next.draft.weekday=weekday;
  if(edited.parity)next.draft.parity=parity;
  if(edited.time)Object.assign(next.draft,{startTime,endTime});
  if(edited.weeks)Object.assign(next.draft,{startWeek,endWeek});
  rows.value=rows.value.map(item=>item===row?{...next,edited}:item);
  selected.value=selected.value.filter(id=>id!==row.source.id);
  if(choice)selected.value.push(row.source.id);
}
function toggleImportRow(row:PreviewRow, checked:boolean){
  if(row.kind==='ambiguous' && row.options){
    resolveMeeting(row, checked ? 'new' : '');
    return;
  }
  const id=row.source.id;
  selected.value=checked ? [...new Set([...selected.value,id])] : selected.value.filter(item=>item!==id);
}
function ruleText(c:Course,separator=' · '){
  return [timeSlotText(c),`第${c.startWeek}–${c.endWeek}周`,parities[c.parity]].join(separator);
}
function timeSlotText(c:Course){
  return '周'+'一二三四五六日'[c.weekday-1]+' '+c.startTime+'–'+c.endTime;
}
function weekMetaText(c:Course){
  return `第 ${c.startWeek}–${c.endWeek} 周 · ${parities[c.parity]}`;
}
function remove(id:string){return persist(data.value.courses.filter(c=>c.id!==id),'课程已删除。')}
function demo(){return persist([...data.value.courses,...syntheticCourses()],'示例课程表已加入，明确标记为演示数据。')}
async function upload(){
  cancelUpload();
  const confirmedFile=file.value;
  const identity=owner.value,version=loadVersion;
  const controller=new AbortController();
  request=controller;
  parsing.value=true;error.value='';message.value='';
  const current=()=>request===controller && identity===owner.value && version===loadVersion;
  try{
    if(!account.signedIn)throw Error('文件解析需要登录，文本整理可离线进行');
    if(!confirmedFile)throw Error('请选择课程表文件');
    await requirePrivacyReview('',[confirmedFile],'',consent.value);
    if(!current())return;
    const body=new FormData();
    body.append('file',confirmedFile);body.append('consent','true');
    const result=await api('/api/v1/timetable/parse',{method:'POST',body,signal:controller.signal});
    if(!current())return;
    request=null;parsing.value=false;
    text.value=result.lines.map((l:any)=>l.text).join('\n');parse();
    message.value='文件已解析成文字，请确认待导入课程；无法识别的行可手工补充。';
  }catch(e:any){if(current())error.value=e.message}
  finally{if(current()){request=null;parsing.value=false}}
}
function cancelDate(course:Course,event:Event){
  const day=(event.target as HTMLInputElement).value;
  if(!day || course.cancelledDates.includes(day))return;
  const courses=data.value.courses.map(item=>item.id===course.id ? {...item,cancelledDates:[...item.cancelledDates,day]} : item);
  return persist(courses,'该次课程已取消；临时调课请另增对应课程。');
}
</script>
<template>
  <div class="page page--utility timetable">
    <AppHeader title="课程表" :back-to="timetableReturnTo($route.query)"
      :back-label="$route.query.from === 'profile' ? '返回个人画像' : '返回日程'">
      <template #action>
        <RouterLink class="help-link" :to="{path:'/guide',query:{topic:'timetable',from:$route.fullPath}}">
          <img src="/assets/icons/features/icon_使用指南.svg" alt="">指南
        </RouterLink>
      </template>
    </AppHeader>
    <p v-if="error && !panel" role="alert" class="notice notice--danger">{{ error }}</p>
    <p v-if="message && !panel" role="status" class="notice notice--success">{{ message }}</p>

    <fieldset class="workspace-controls" :disabled="saving || !ready">
      <button class="semester" aria-label="学期设置" aria-haspopup="dialog" @click="openPanel('term',$event)">
        <span class="calendar-icon"><img src="/assets/icons/actions/icon_calendar.svg" alt=""></span>
        <span class="semester-info"><b>学期设置</b><span>{{ semesterStart.replace(/-/g,'.') }} — {{ semesterEnd.replace(/-/g,'.') }}</span></span>
        <img class="arrow" src="/assets/icons/status/icon_chevron.svg" alt="">
      </button>
      <section>
        <div class="heading"><h2>已确认课程</h2><span v-if="ready" class="count-pill">{{ data.courses.length }} 门</span></div>
        <div v-if="ready" class="course-card">
          <p v-if="!data.courses.length" class="empty">当前还没有已确认课程。</p>
          <div v-for="group in groups" :key="group.day" class="day">
            <div class="day-head">
              <h3>星期{{ group.day }}</h3>
              <span class="day-count">{{ group.courses.length }} 门课程</span>
            </div>
            <button v-for="c in group.courses" :key="c.id" class="course" aria-haspopup="dialog" @click="openPanel('course',$event,c)">
              <span class="clock"><b>{{ c.startTime }}</b><span>{{ c.endTime }}</span></span>
              <span class="lesson"><b>{{ c.title }}</b><span>第 {{ c.startWeek }}–{{ c.endWeek }} 周 · {{ parities[c.parity] }}</span>
                <span v-if="c.cancelledDates.length" class="cancelled-note">已取消 {{ c.cancelledDates.join('、') }}</span>
              </span>
              <img class="arrow" src="/assets/icons/status/icon_chevron.svg" alt="">
            </button>
          </div>
        </div>
      </section>
      <section>
        <div class="heading"><h2>添加课程</h2></div>
        <div class="actions">
          <button ref="manualTrigger" aria-haspopup="dialog" @click="openPanel('manual',$event)">
            <span class="tile"><img src="/assets/icons/actions/icon_add.svg" alt=""></span>
            <span class="action-copy"><b>手工录入</b><small>单门快速添加</small></span>
          </button>
          <button aria-haspopup="dialog" @click="openPanel('import',$event)">
            <span class="tile"><img src="/assets/icons/actions/icon_attach.svg" alt=""></span>
            <span class="action-copy"><b>导入课程表</b><small>文字或文件导入</small></span>
          </button>
        </div>
      </section>
    </fieldset>
    <RouterLink class="button button--primary schedule" to="/plan?tab=schedule"><img src="/assets/icons/actions/icon_calendar.svg" alt="">按课程表安排任务</RouterLink>
    <button class="sample" :disabled="saving || !ready" @click="demo">加入示例课程表</button>

    <AppBottomSheet v-if="panel" :open="true" :title="panelTitle" @close="!saving && dismissPanel()">
      <p v-if="error" role="alert" class="notice notice--danger">{{ error }}</p>
      <p v-if="message" role="status" class="notice notice--success">{{ message }}</p>
      <fieldset class="sheet-fields" :disabled="saving || !ready">
        <template v-if="panel === 'course' && activeCourse">
          <p class="detail-rule">{{ ruleText(activeCourse) }}</p>
          <h3>课程依据</h3>
          <blockquote class="evidence-quote">{{ activeCourse.evidence.text }}</blockquote>
          <label>取消某次课程<input type="date" @change="cancelDate(activeCourse,$event)"></label>
          <p v-if="activeCourse.cancelledDates.length" class="cancelled-note">已取消 {{ activeCourse.cancelledDates.join('、') }}</p>
          <button class="button button--danger" @click="remove(activeCourse.id)">删除课程</button>
        </template>
        <template v-else-if="panel === 'term'">
          <label>学期第一周周一<input v-model="semesterStart" type="date"></label>
          <label>学期结束日期<input v-model="semesterEnd" type="date"></label>
          <button class="button button--primary" @click="dismissPanel">完成</button>
        </template>
        <form v-else-if="panel === 'manual'" class="form-card" @submit.prevent="add">
          <label>课程名称<input v-model="form.title" required maxlength="200"></label>
          <div class="form-grid">
            <label>星期
              <select v-model.number="form.weekday" aria-label="星期">
                <option v-for="day in 7" :key="day" :value="day">周{{ '一二三四五六日'[day-1] }}</option>
              </select>
            </label>
            <label>单双周
              <select v-model="form.parity" aria-label="单双周">
                <option value="all">每周</option><option value="odd">单周</option><option value="even">双周</option>
              </select>
            </label>
          </div>
          <div class="form-grid">
            <label>课程开始时间<input v-model="form.startTime" type="time" required></label>
            <label>课程结束时间<input v-model="form.endTime" type="time" required></label>
          </div>
          <div class="form-grid">
            <label>开始周次<input v-model.number="form.startWeek" type="number" min="1" max="30"></label>
            <label>结束周次<input v-model.number="form.endWeek" type="number" min="1" max="30"></label>
          </div>
          <button class="button button--primary">保存课程</button>
        </form>
        <template v-else-if="panel === 'import'">
          <div class="import-modes" role="group" aria-label="导入方式">
            <button type="button" :aria-pressed="importMode==='text'" @click="switchImport('text')">粘贴文字</button>
            <button type="button" :aria-pressed="importMode==='file'" @click="switchImport('file')">选择文件</button>
          </div>
          <template v-if="importMode==='text'">
            <label>课程表文字<textarea v-model="text" rows="2" maxlength="20000" placeholder="数据结构 周三 10:00-12:00 第1-18周"></textarea></label>
            <button type="button" class="button button--small btn-soft" @click="parse">预览识别结果</button>
          </template>
          <template v-else>
            <label>图片、PDF 或 Word
              <input type="file" accept="image/png,image/jpeg,application/pdf,.docx" @change="file=($event.target as HTMLInputElement).files?.[0]||null;consent=false">
            </label>
            <label class="consent-row"><input v-model="consent" type="checkbox">已核对课程表文件隐私，同意上传解析</label>
            <button type="button" class="button button--small btn-soft" :disabled="saving||parsing||!consent||!file" @click="upload">确认解析课程表文件</button>
          </template>

          <div v-if="displayRows.length || unparsed.length" class="import-review-head">
            <h3>待导入课程</h3>
            <span>已识别 {{ displayRows.length }} 门</span>
          </div>

          <div v-if="displayRows.length" class="import-card-list">
            <article v-for="row in displayRows" :key="row.source.id" class="import-card">
              <div class="import-card__top">
                <b>{{ row.source.title }}</b>
                <span class="kind-pill" :class="row.kind === 'unchanged' ? 'kind-pill--neutral' : ''">{{ labels[row.kind] }}</span>
              </div>
              <div class="import-card__meta">
                <span class="slot-text">{{ timeSlotText(row.draft) }}</span>
                <span class="week-pill">{{ weekMetaText(row.draft) }}</span>
              </div>
              <label v-if="row.options?.length" class="meeting-choice">同名课次
                <select :value="row.before?.id || 'new'" @change="resolveMeeting(row,($event.target as HTMLSelectElement).value)">
                  <option value="new">新增课次</option>
                  <option v-for="option in row.options" :key="option.course.id" :value="option.course.id">替换 {{ ruleText(option.course,' ') }}</option>
                </select>
              </label>
              <div class="import-card__foot">
                <label class="import-check">
                  <input type="checkbox" :checked="selected.includes(row.source.id)"
                    @change="toggleImportRow(row, ($event.target as HTMLInputElement).checked)">
                  纳入本次导入
                </label>
                <details class="adjust-fold">
                  <summary>调整时段</summary>
                  <div class="adjust-grid">
                    <label>星期<select v-model.number="row.draft.weekday"><option v-for="day in 7" :key="day" :value="day">周{{'一二三四五六日'[day-1]}}</option></select></label>
                    <label>单双周<select v-model="row.draft.parity"><option value="all">每周</option><option value="odd">单周</option><option value="even">双周</option></select></label>
                    <label>开始时间<input v-model="row.draft.startTime" type="time"></label>
                    <label>结束时间<input v-model="row.draft.endTime" type="time"></label>
                    <label>开始周<input v-model.number="row.draft.startWeek" type="number" min="1" max="30"></label>
                    <label>结束周<input v-model.number="row.draft.endWeek" type="number" min="1" max="30"></label>
                  </div>
                </details>
              </div>
            </article>
          </div>

          <p v-for="(line,i) in unparsed" :key="i" class="unparsed-row">待核对：{{ line }}</p>

          <div v-if="parsing||displayRows.length||unparsed.length" class="import-footer">
            <button type="button" class="button button--secondary button--small" :disabled="saving" @click="clearPreview">取消预览</button>
            <button v-if="displayRows.length" type="button" class="button button--primary button--small" :disabled="saving||!selectedRows.some(hasImportChange)" @click="confirmImport">确认保存课程</button>
          </div>
        </template>
      </fieldset>
    </AppBottomSheet>
  </div>
</template>

<style scoped>
.workspace-controls,.sheet-fields { min-width:0; padding:0; margin:0; border:0; }
.timetable button { cursor:pointer; }
.help-link,.sample { color:var(--color-primary-strong); font-weight:650; }
.help-link,.schedule,.actions button { display:flex; align-items:center; gap:8px; }
.help-link,.schedule { justify-content:center; }
.help-link { min-height:42px; }
.help-link img { width:20px; }
.semester,.course,.actions button,.sample,.import-modes button { background:transparent; border:0; color:inherit; font:inherit; }
.semester { display:flex; align-items:center; gap:13px; width:100%; padding:13px 15px; border:1px solid #c5e8de; border-radius:var(--radius-md); background:linear-gradient(112deg,var(--color-primary-soft),var(--color-surface-secondary)); box-shadow:0 4px 14px rgba(7,133,111,.06); text-align:left; }
.calendar-icon,.tile { display:grid; place-items:center; flex:none; border-radius:var(--radius-sm); }
.calendar-icon { width:42px; height:42px; background:var(--color-surface); box-shadow:0 2px 6px rgba(16,45,54,.06); }
.calendar-icon img { width:25px; }
.semester-info,.lesson,.clock { display:grid; font-variant-numeric:tabular-nums; }
.semester-info,.lesson { flex:1; min-width:0; gap:3px; overflow-wrap:anywhere; }
.semester-info b { font-size:15px; }
.semester-info span,.lesson span,.clock span { font-size:13px; color:var(--color-text-secondary); }
.arrow { width:17px; height:17px; flex:none; }
.heading { display:flex; align-items:center; gap:9px; margin:20px 2px 10px; }
.heading h2 { font-size:19px; line-height:1.35; }
.count-pill { padding:2px 9px; border-radius:var(--radius-pill); background:var(--color-primary-soft); color:var(--color-primary-strong); font-size:12px; font-weight:700; }
.course-card,.actions { overflow:hidden; background:var(--color-surface); border:1px solid var(--color-border); border-radius:var(--radius-card); box-shadow:var(--shadow-card); }
.day { padding:12px 15px 4px; }
.day + .day,.course + .course { border-top:1px solid var(--color-border); }
.day-head { display:flex; align-items:center; justify-content:space-between; margin-bottom:2px; }
.day h3 { font-size:13px; color:var(--color-primary-strong); }
.day-count { font-size:11.5px; color:var(--color-text-tertiary); }
.course { display:flex; width:100%; align-items:center; gap:12px; min-height:66px; padding:10px 0; text-align:left; }
.clock { flex:none; width:58px; gap:2px; padding-right:8px; border-right:2px solid var(--color-primary-soft); }
.clock b,.lesson b { font-size:var(--text-card); }
.cancelled-note { color:var(--color-text-secondary); font-size:12px; }
.empty { padding:24px 16px; }
.actions { display:grid; grid-template-columns:1fr 1fr; }
.actions button { min-height:62px; padding:12px 13px; gap:10px; justify-content:flex-start; text-align:left; }
.actions button + button { border-left:1px solid var(--color-border); }
.action-copy { display:grid; min-width:0; gap:2px; }
.action-copy b { font-size:14px; font-weight:750; }
.action-copy small { font-size:11.5px; color:var(--color-text-secondary); }
.tile { width:34px; height:34px; background:var(--color-primary-soft); }
.tile img { width:20px; }
.schedule { width:100%; margin-top:20px; }
.schedule img { width:19px; filter:brightness(0) invert(1); }
.sample { display:block; min-height:44px; margin:4px auto 0; color:var(--color-primary-strong); font-weight:650; }
.sheet-fields { display:grid; gap:var(--space-3); overflow-wrap:anywhere; }
.sheet-fields .form-card { padding:0; border:0; box-shadow:none; }
.sheet-fields h3 { font-size:15px; }
.sheet-fields label { display:block; min-width:0; font-size:13.5px; font-weight:650; color:var(--color-text-primary); }
.detail-rule { padding:10px 12px; margin:0; background:var(--color-surface-secondary); border-radius:var(--radius-sm); font-weight:650; }
.evidence-quote { padding:10px 12px; margin:0; border-left:3px solid var(--color-primary); border-radius:0 var(--radius-sm) var(--radius-sm) 0; background:#f2f9f7; color:var(--color-text-secondary); font-size:13px; line-height:1.55; }
.import-modes { display:flex; gap:4px; padding:3px; background:var(--color-surface-secondary); border-radius:var(--radius-md); }
.import-modes button { flex:1; min-height:38px; font-weight:650; border-radius:var(--radius-sm); color:var(--color-text-secondary); }
.import-modes [aria-pressed="true"] { background:var(--color-surface); color:var(--color-primary-strong); box-shadow:var(--shadow-card); }
.btn-soft { width:100%; background:var(--color-primary-soft); border-color:#bfeadd; color:var(--color-primary-strong); }
.import-review-head { display:flex; align-items:center; justify-content:space-between; margin-top:4px; }
.import-review-head h3 { margin:0; font-size:15px; font-weight:800; }
.import-review-head span { font-size:12px; color:var(--color-text-secondary); }
.import-card-list { display:grid; gap:10px; }
.import-card { display:grid; gap:8px; padding:12px; border:1px solid #d5e6e1; border-left:3.5px solid var(--color-primary); border-radius:14px; background:var(--color-surface); box-shadow:0 4px 14px rgba(20,75,65,.05); }
.import-card__top { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.import-card__top b { font-size:15px; }
.kind-pill { padding:2px 8px; border-radius:var(--radius-pill); background:var(--color-primary-soft); color:var(--color-primary-strong); font-size:11px; font-weight:750; white-space:nowrap; }
.kind-pill--neutral { background:#edf3f2; color:var(--color-text-secondary); }
.import-card__meta { display:flex; flex-wrap:wrap; align-items:center; gap:6px; font-variant-numeric:tabular-nums; }
.slot-text { font-size:13px; font-weight:700; color:var(--color-text-primary); }
.week-pill { padding:2px 8px; border-radius:var(--radius-pill); background:#edf4f2; color:var(--color-text-secondary); font-size:11.5px; font-weight:600; }
.meeting-choice select { font-size:13px; padding:9px 8px; }
.import-card__foot { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; padding-top:8px; border-top:1px solid #edf3f1; }
.import-check { display:inline-flex !important; align-items:center; gap:7px; font-size:12.5px !important; font-weight:700 !important; cursor:pointer; }
.adjust-fold { flex:none; max-width:100%; }
.adjust-fold[open] { width:100%; }
.adjust-fold summary { list-style:none; display:inline-flex; align-items:center; justify-content:center; min-height:32px; padding:4px 11px; border:1px solid var(--color-border); border-radius:var(--radius-sm); background:var(--color-surface); color:var(--color-text-primary); font-size:12px; font-weight:700; cursor:pointer; }
.adjust-fold summary::-webkit-details-marker { display:none; }
.adjust-grid { display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:10px; padding:10px; border-radius:var(--radius-sm); background:#f6fbfa; border:1px solid #dfede9; }
.adjust-grid label { font-size:12px !important; }
.unparsed-row { padding:8px 10px; margin:0; border-radius:var(--radius-sm); background:var(--color-warning-soft); color:#845312; font-size:12px; }
.import-footer { display:grid; grid-template-columns:0.9fr 1.4fr; gap:8px; margin-top:4px; }
.import-footer .button { width:100%; }
</style>
