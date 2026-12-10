<script setup lang="ts">
import {computed,nextTick,onMounted,onScopeDispose,ref,watch} from 'vue';
import type {LocationQuery, RouteLocationRaw} from 'vue-router';
import AppBottomSheet from '../components/AppBottomSheet.vue';
import AppHeader from '../components/AppHeader.vue';
import {useAccountStore} from '../stores/account';
import {loadWorkspace,saveWorkspace,emptyWorkspace,type Course} from '../services/clientWorkspace';
import {parseTimetableText,syntheticCourses,validateCourse,timetableOverlaps} from '../services/timetable';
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
const semesterStart=ref('2026-09-07'),semesterEnd=ref('2027-01-10'),text=ref(''),rows=ref<ImportRow[]>([]),unparsed=ref<string[]>([]),consent=ref(false),file=ref<File|null>(null);
const form=ref({title:'',weekday:1,startTime:'08:00',endTime:'10:00',startWeek:1,endWeek:18,parity:'all' as Course['parity']});
const previewRevision=ref(-1),saving=ref(false),ready=ref(false);
const selected=ref<string[]>([]);
const selectedRows=computed(()=>rows.value.filter(row=>selected.value.includes(row.source.id)));
const labels={added:'新增',changed:'调课',unchanged:'无变化',ambiguous:'同名时段待核对',missing:'此次未匹配，保留原课'};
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
const overlapIds = computed(() => timetableOverlaps(data.value.courses).courseIds);
const titles = {term:'学期设置', manual:'手工录入课程', import:'导入课表', course:'课程详情'};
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
      evidence:{id:'block:client:'+id,text:`用户填写课表：${form.value.title}，周${form.value.weekday} ${form.value.startTime}-${form.value.endTime}，${form.value.startWeek}-${form.value.endWeek}周 ${form.value.parity}`},cancelledDates:[]};
    validateCourse(course);
    await persist([...data.value.courses,course],'课程已保存在本机，排程会避开上课时间。');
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
    if(data.value.revision!==previewRevision.value)throw Error('课表已变化，请重新预览');
    await persist(applyImport(data.value.courses,selectedRows.value),'已保存确认的课表变更。');
  }catch(e:any){error.value=e.message}
}
function resolveMeeting(row:ImportRow,choice:string){
  const next=chooseMeeting(row,choice);
  rows.value=rows.value.map(item=>item===row?next:item);
  selected.value=selected.value.filter(id=>id!==row.source.id);
  if(choice)selected.value.push(row.source.id);
}
function ruleText(c:Course){
  return '周'+'一二三四五六日'[c.weekday-1]+' '+c.startTime+'–'+c.endTime+' · 第'+c.startWeek+'–'+c.endWeek+'周 · '+({all:'每周',odd:'单周',even:'双周'}[c.parity]);
}
function remove(id:string){return persist(data.value.courses.filter(c=>c.id!==id),'课程已删除。')}
function demo(){return persist([...data.value.courses,...syntheticCourses()],'合成课表已加入，明确标记为演示数据。')}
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
    if(!confirmedFile)throw Error('请选择课表文件');
    await requirePrivacyReview('',[confirmedFile],'',consent.value);
    if(!current())return;
    const body=new FormData();
    body.append('file',confirmedFile);body.append('consent','true');
    const result=await api('/api/v1/timetable/parse',{method:'POST',body,signal:controller.signal});
    if(!current())return;
    request=null;parsing.value=false;
    text.value=result.lines.map((l:any)=>l.text).join('\n');parse();
    message.value='文件已解析成文字，请核对课程候选；无法确定的行需手工补充。';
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
    <AppHeader title="本机课表" :back-to="timetableReturnTo($route.query)"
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
        <div class="heading"><h2>已确认课程</h2><span v-if="ready" class="count">{{ data.courses.length }} 门</span></div>
        <div v-if="ready" class="course-card">
          <p v-if="!data.courses.length" class="empty">当前设备还没有已确认课程。</p>
          <div v-for="group in groups" :key="group.day" class="day">
            <h3>星期{{ group.day }}</h3>
            <button v-for="c in group.courses" :key="c.id" class="course" aria-haspopup="dialog" @click="openPanel('course',$event,c)">
              <span class="clock"><b>{{ c.startTime }}</b><span>{{ c.endTime }}</span></span>
              <span class="lesson"><b>{{ c.title }}</b><span>第 {{ c.startWeek }}–{{ c.endWeek }} 周 · {{ parities[c.parity] }}</span>
                <span v-if="c.cancelledDates.length">已取消 {{ c.cancelledDates.join('、') }}</span>
              </span>
              <span v-if="overlapIds.has(c.id)" class="overlap">重叠</span>
              <img class="arrow" src="/assets/icons/status/icon_chevron.svg" alt="">
            </button>
          </div>
        </div>
      </section>
      <section>
        <div class="heading"><h2>添加课程</h2></div>
        <div class="actions">
          <button ref="manualTrigger" aria-haspopup="dialog" @click="openPanel('manual',$event)"><span class="tile"><img src="/assets/icons/actions/icon_add.svg" alt=""></span>手工录入</button>
          <button aria-haspopup="dialog" @click="openPanel('import',$event)"><span class="tile"><img src="/assets/icons/actions/icon_attach.svg" alt=""></span>导入课表</button>
        </div>
        <p class="hint">图片、PDF 和 Word 须确认后上传。</p>
      </section>
    </fieldset>
    <RouterLink class="button button--primary schedule" to="/plan?tab=schedule"><img src="/assets/icons/actions/icon_calendar.svg" alt="">按课表安排任务</RouterLink>
    <button class="sample" :disabled="saving || !ready" @click="demo">加入合成示例课表</button>

    <AppBottomSheet v-if="panel" :open="true" :title="panelTitle" @close="!saving && dismissPanel()">
      <p v-if="error" role="alert" class="notice notice--danger">{{ error }}</p>
      <p v-if="message" role="status" class="notice notice--success">{{ message }}</p>
      <fieldset class="sheet-fields" :disabled="saving || !ready">
        <template v-if="panel === 'course' && activeCourse">
          <p class="detail-rule">{{ ruleText(activeCourse) }}</p>
          <h3>课程依据</h3><blockquote>{{ activeCourse.evidence.text }}</blockquote>
          <label>取消某次课程<input type="date" @change="cancelDate(activeCourse,$event)"></label>
          <p v-if="activeCourse.cancelledDates.length">已取消 {{ activeCourse.cancelledDates.join('、') }}</p>
          <button class="button button--danger" @click="remove(activeCourse.id)">删除课程</button>
        </template>
        <template v-else-if="panel === 'term'">
          <label>学期第一周周一<input v-model="semesterStart" type="date"></label>
          <label>学期结束日期<input v-model="semesterEnd" type="date"></label>
          <button class="button button--primary" @click="dismissPanel">完成</button>
        </template>
        <form v-else-if="panel === 'manual'" class="form-card" @submit.prevent="add">
          <label>课程名称<input v-model="form.title" required maxlength="200"></label>
          <label>星期
            <select v-model.number="form.weekday" aria-label="星期">
              <option v-for="day in 7" :key="day" :value="day">周{{ '一二三四五六日'[day-1] }}</option>
            </select>
          </label>
          <label>课程开始时间<input v-model="form.startTime" type="time" required></label>
          <label>课程结束时间<input v-model="form.endTime" type="time" required></label>
          <div class="form-grid">
            <label>开始周次<input v-model.number="form.startWeek" type="number" min="1" max="30"></label>
            <label>结束周次<input v-model.number="form.endWeek" type="number" min="1" max="30"></label>
          </div>
          <label>单双周
            <select v-model="form.parity" aria-label="单双周">
              <option value="all">每周</option><option value="odd">单周</option><option value="even">双周</option>
            </select>
          </label>
          <button class="button button--primary">保存课程</button>
        </form>
        <template v-else-if="panel === 'import'">
          <div class="import-modes" role="group" aria-label="导入方式">
            <button :aria-pressed="importMode==='text'" @click="switchImport('text')">粘贴文字</button>
            <button :aria-pressed="importMode==='file'" @click="switchImport('file')">选择文件</button>
          </div>
          <template v-if="importMode==='text'">
            <label>课表文字<textarea v-model="text" rows="3" maxlength="20000" placeholder="高等数学 周一 08:00-10:00 第1-18周"></textarea></label>
            <button class="button button--secondary" @click="parse">预览课表差异</button>
          </template>
          <template v-else>
            <label>图片、PDF 或 Word
            <input type="file" accept="image/png,image/jpeg,application/pdf,.docx" @change="file=($event.target as HTMLInputElement).files?.[0]||null;consent=false">
          </label>
          <label class="consent-row"><input v-model="consent" type="checkbox">已核对课表文件隐私，同意上传解析</label>
          <button class="button button--secondary" :disabled="saving||parsing||!consent||!file" @click="upload">确认解析课表文件</button>
          </template>
          <h3 v-if="rows.length || unparsed.length">核对课程候选</h3>
          <article v-for="row in rows" :key="row.source.id">
            <h3>{{row.source.title}} · {{labels[row.kind]}}</h3>
            <blockquote>{{row.source.evidence.text}}</blockquote>
            <p v-if="row.before">本机：{{ruleText(row.before)}}</p>
            <label v-if="row.options">处理同名课次
              <select :disabled="saving" :value="row.before?.id || (row.kind==='added'?'new':'')" @change="resolveMeeting(row,($event.target as HTMLSelectElement).value)">
                <option value="">保留原课，跳过本行</option><option value="new">新增课次</option>
                <option v-for="option in row.options" :key="option.course.id" :value="option.course.id">替换 {{ruleText(option.course)}}</option>
              </select>
            </label>
            <template v-if="row.kind==='added'||row.kind==='changed'||row.kind==='unchanged'">
              <label><input v-model="selected" type="checkbox" :value="row.source.id">纳入本次确认</label>
              <p>确认后：{{ruleText(row.draft)}}</p>
              <details><summary>手工修正时段</summary>
                <label>星期<select v-model.number="row.draft.weekday"><option v-for="day in 7" :key="day" :value="day">周{{'一二三四五六日'[day-1]}}</option></select></label>
                <label>开始时间<input v-model="row.draft.startTime" type="time"></label>
                <label>结束时间<input v-model="row.draft.endTime" type="time"></label>
                <label>开始周<input v-model.number="row.draft.startWeek" type="number" min="1" max="30"></label>
                <label>结束周<input v-model.number="row.draft.endWeek" type="number" min="1" max="30"></label>
                <label>单双周<select v-model="row.draft.parity"><option value="all">每周</option><option value="odd">单周</option><option value="even">双周</option></select></label>
              </details>
            </template>
          </article>
          <p v-for="(line,i) in unparsed" :key="i">待核对：{{line}}</p>
          <button v-if="rows.length" class="button button--primary" :disabled="saving||!selectedRows.some(hasImportChange)" @click="confirmImport">确认保存变更</button>
          <button v-if="parsing||rows.length||unparsed.length" class="button button--secondary" :disabled="saving" @click="clearPreview">取消预览</button>
          <p class="hint">课程核对并保存后才参与排程。</p>
        </template>
      </fieldset>
    </AppBottomSheet>
  </div>
</template>

<style scoped>
.workspace-controls,.sheet-fields { min-width:0; padding:0; margin:0; border:0; }
.timetable button { cursor:pointer; }
.help-link,.sample { color:var(--color-primary-strong); font-weight:650; }
.help-link,.schedule,.actions button { display:flex; align-items:center; justify-content:center; gap:8px; }
.help-link { min-height:42px; }
.help-link img { width:20px; }
.semester,.course,.actions button,.sample,.import-modes button { background:transparent; border:0; color:inherit; font:inherit; }
.semester { display:flex; align-items:center; gap:13px; width:100%; padding:13px 15px; border:1px solid var(--color-border); border-radius:var(--radius-md); background:linear-gradient(112deg,var(--color-primary-soft),var(--color-surface-secondary)); text-align:left; }
.calendar-icon,.tile { display:grid; place-items:center; flex:none; border-radius:var(--radius-sm); }
.calendar-icon { width:42px; height:42px; background:var(--color-surface); }
.calendar-icon img { width:27px; }
.semester-info,.lesson,.clock { display:grid; font-variant-numeric:tabular-nums; }
.semester-info,.lesson { flex:1; min-width:0; gap:3px; overflow-wrap:anywhere; }
.semester-info b { font-size:15px; }
.semester-info span,.count,.lesson span,.clock span,.hint { font-size:13px; color:var(--color-text-secondary); }
.arrow { width:17px; height:17px; flex:none; }
.heading { display:flex; align-items:center; gap:9px; margin:21px 2px 10px; }
.heading h2 { font-size:19px; line-height:1.35; }
.course-card,.actions { overflow:hidden; background:var(--color-surface); border:1px solid var(--color-border); border-radius:var(--radius-card); box-shadow:var(--shadow-card); }
.day { padding:12px 15px 4px; }
.day + .day,.course + .course { border-top:1px solid var(--color-border); }
.day h3 { font-size:13px; color:var(--color-primary-strong); }
.course { display:flex; width:100%; align-items:center; gap:12px; min-height:68px; padding:10px 0; text-align:left; }
.clock { flex:none; width:59px; gap:2px; border-right:2px solid var(--color-primary-soft); }
.clock b,.lesson b,.sheet-fields h3 { font-size:var(--text-card); }
.overlap { flex:none; padding:2px 6px; border-radius:var(--radius-sm); background:var(--color-warning-soft); color:#805917; font-size:var(--text-caption); }
.empty { padding:24px 16px; }
.actions { display:grid; grid-template-columns:1fr 1fr; }
.actions button { min-height:62px; gap:10px; font-weight:700; }
.actions button + button { border-left:1px solid var(--color-border); }
.tile { width:32px; height:32px; background:var(--color-primary-soft); }
.tile img { width:21px; }
.hint { margin:9px 3px 0; }
.schedule { width:100%; margin-top:21px; }
.schedule img { width:19px; filter:brightness(0) invert(1); }
.sample { display:block; min-height:44px; margin:3px auto 0; color:var(--color-primary-strong); font-weight:600; }
.sheet-fields,.sheet-fields article { display:grid; gap:var(--space-3); overflow-wrap:anywhere; }
.sheet-fields .form-card { padding:0; }
.sheet-fields article { padding-top:12px; border-top:1px solid var(--color-border); }
.sheet-fields label { display:block; min-width:0; font-size:14px; font-weight:650; }
.sheet-fields details label { margin:8px 0; }
.detail-rule,.sheet-fields blockquote { padding:10px 12px; margin:0; background:var(--color-surface-secondary); border-radius:var(--radius-sm); }
.import-modes { display:flex; gap:4px; padding:3px; background:var(--color-surface-secondary); border-radius:var(--radius-md); }
.import-modes button { flex:1; min-height:40px; font-weight:650; border-radius:var(--radius-sm); }
.import-modes [aria-pressed="true"] { background:var(--color-surface); color:var(--color-primary-strong); box-shadow:var(--shadow-card); }
</style>
