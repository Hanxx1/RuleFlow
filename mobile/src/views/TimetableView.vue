<script setup lang="ts">
import {computed,onMounted,onScopeDispose,ref,watch} from 'vue';
import AppHeader from '../components/AppHeader.vue';
import GuideLink from '../components/GuideLink.vue';
import {useAccountStore} from '../stores/account';
import {loadWorkspace,saveWorkspace,emptyWorkspace,type Course} from '../services/clientWorkspace';
import {parseTimetableText,syntheticCourses,validateCourse,courseConflicts} from '../services/timetable';
import {applyImport,chooseMeeting,hasImportChange,previewImport,type ImportRow} from '../services/timetableImport';
import {api} from '../core/http';
import {requirePrivacyReview} from '../services/privacyGuard';
const account=useAccountStore(),owner=computed(()=>account.user?.id||'offline'),data=ref(emptyWorkspace(owner.value)),error=ref(''),message=ref('');
const semesterStart=ref('2026-09-07'),semesterEnd=ref('2027-01-10'),text=ref(''),rows=ref<ImportRow[]>([]),unparsed=ref<string[]>([]),consent=ref(false),file=ref<File|null>(null);
const form=ref({title:'',weekday:1,startTime:'08:00',endTime:'10:00',startWeek:1,endWeek:18,parity:'all' as Course['parity']});
const previewRevision=ref(-1),saving=ref(false),ready=ref(false);
const selected=ref<string[]>([]);
const selectedRows=computed(()=>rows.value.filter(row=>selected.value.includes(row.source.id)));
const labels={added:'新增',changed:'调课',unchanged:'无变化',ambiguous:'同名时段待核对',missing:'此次未匹配，保留原课'};
const parsing=ref(false);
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
async function reload(){const version=++loadVersion,identity=owner.value;ready.value=false;clearPreview();text.value='';file.value=null;consent.value=false;message.value='';error.value='';data.value=emptyWorkspace(identity);try{const loaded=await loadWorkspace(identity);if(version===loadVersion&&identity===owner.value){data.value=loaded;ready.value=true}}catch(e:any){if(version===loadVersion)error.value=e.message}}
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
    if(current()){data.value=saved;clearPreview();message.value=success}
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
<template><div class="page page--utility"><AppHeader title="本机课表"/><GuideLink topic="timetable" label="学期、单双周和课程候选确认说明"/><p v-if="error" role="alert" class="notice notice--danger">{{error}}</p><p v-if="message" role="status" class="notice notice--success">{{message}}</p><p class="notice">课表保存在当前设备，图片/PDF解析须明确确认上传；课程候选核对后才参与排程。</p>
<fieldset class="workspace-controls" :disabled="saving||!ready"><section class="surface-card form-card"><label>学期第一周周一<input v-model="semesterStart" type="date"></label><label>学期结束日期<input v-model="semesterEnd" type="date"></label></section>
<form class="surface-card form-card" @submit.prevent="add"><h2>手工录入课程</h2><label>课程名称<input v-model="form.title" required maxlength="200"></label><label>星期<select v-model.number="form.weekday" aria-label="星期"><option v-for="day in 7" :key="day" :value="day">周{{'一二三四五六日'[day-1]}}</option></select></label><label>课程开始时间<input v-model="form.startTime" type="time" required></label><label>课程结束时间<input v-model="form.endTime" type="time" required></label><div class="form-grid"><label>开始周次<input v-model.number="form.startWeek" type="number" min="1" max="30"></label><label>结束周次<input v-model.number="form.endWeek" type="number" min="1" max="30"></label></div><label>单双周<select v-model="form.parity" aria-label="单双周"><option value="all">每周</option><option value="odd">单周</option><option value="even">双周</option></select></label><button class="button button--primary">保存课程</button></form>
<section class="surface-card form-card"><h2>从文字或文件整理</h2><label>课表文字<textarea v-model="text" rows="5" maxlength="20000" placeholder="高等数学 周一 08:00-10:00 第1-18周"></textarea></label><button class="button button--secondary" @click="parse" :disabled="!ready||saving">预览课表差异</button><label>图片/PDF/Word课表<input type="file" accept="image/png,image/jpeg,application/pdf,.docx" @change="file=($event.target as HTMLInputElement).files?.[0]||null;consent=false"></label><label class="consent-row"><input v-model="consent" type="checkbox">已核对课表文件隐私，同意上传解析</label><button class="button button--secondary" :disabled="saving||parsing||!consent||!file" @click="upload">确认解析课表文件</button>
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
<button v-if="parsing||rows.length||unparsed.length" class="button button--secondary" :disabled="saving" @click="clearPreview">取消预览</button></section>
<section class="surface-card"><h2>已确认课程</h2><p v-if="courseConflicts(data.courses).length" class="notice notice--warning">课表有重叠，请核对；排程仍避开全部占用时段。</p><article v-for="c in data.courses" :key="c.id"><h3>{{c.title}}</h3><p>周{{c.weekday}} {{c.startTime}}–{{c.endTime}} · {{c.startWeek}}–{{c.endWeek}}周 · {{c.parity==='all'?'每周':c.parity==='odd'?'单周':'双周'}}</p><blockquote>{{c.evidence.text}}</blockquote><label>取消某次课程<input type="date" @change="cancelDate(c,$event)"></label><p v-if="c.cancelledDates.length">已取消：{{c.cancelledDates.join('、')}}</p><button class="button button--secondary" @click="remove(c.id)">删除课程</button></article><button class="button button--secondary" @click="demo">加入合成示例课表</button></section></fieldset><RouterLink class="button button--primary" to="/plan?tab=schedule">按课表安排任务</RouterLink></div></template>
<style scoped>.workspace-controls{border:0;margin:0;padding:0;min-width:0;display:grid;gap:inherit}textarea{width:100%;box-sizing:border-box}article{border-top:1px solid #ddd;padding:12px 0}blockquote{margin:8px 0;overflow-wrap:anywhere}label{display:block;margin:8px 0}</style>
