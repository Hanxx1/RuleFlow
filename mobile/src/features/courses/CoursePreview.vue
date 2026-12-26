<script setup lang="ts">
import {computed,nextTick,onMounted,onBeforeUnmount,ref,watch} from 'vue';
import {RouterLink,onBeforeRouteLeave} from 'vue-router';
import CourseIcon from './CourseIcon.vue';
import {byPriority,courseSymbol,courseTone,requirementSummary} from './coursePresentation';
import AppHeader from '../../components/AppHeader.vue';
import SectionHeader from '../../components/SectionHeader.vue';
import SettingsDisclosure from '../../components/SettingsDisclosure.vue';
import AppState from '../../components/AppState.vue';
import UnavailableFeatureCard from '../../components/UnavailableFeatureCard.vue';
import {useCourseDraftGuard} from './courseDraftGuard';
import {commonRequirements,createCourse,requirementStates,updateCourseProfile,updateRequirement,type CourseProfile,type RequirementState,type CoursePreview} from './courseModel';
import {createSamples} from './demoModel';
import CourseRestorePreview from './CourseRestorePreview.vue';
import CourseDeletePreview from './CourseDeletePreview.vue';
import CourseMaterialsPanel from './CourseMaterialsPanel.vue';
import {createSampleCourseMaterialClient, type CourseMaterialClient} from './courseMaterialClient';
import type {CourseMaterialReader} from './courseMaterialReadState';
import {useAccountStore} from '../../stores/account';
import {emptyWorkspace,loadWorkspace,saveWorkspace,indexedWorkspace,type Workspace} from '../../services/clientWorkspace';
const props=withDefaults(defineProps<{integrated?:boolean;materialReader?:CourseMaterialReader;materialClient?:CourseMaterialClient}>(),{integrated:false});
const sampleMaterialOwner='course-material-sample';
const sampleMaterialClient=props.integrated?undefined:createSampleCourseMaterialClient(sampleMaterialOwner);
const account=props.integrated?useAccountStore():null;
const owner=computed(()=>account?.user?.id||'offline');
const workspace=ref<Workspace|null>(null),loading=ref(props.integrated),saving=ref(false),changedElsewhere=ref(false);
let generation=0,alive=true,originalTitle='';
const courses=ref(props.integrated?[]:createSamples()),selected=ref(''),term=ref('全部学期'),tab=ref('总览'),error=ref(''),message=ref('');
const pageRoot=ref<HTMLElement|null>(null);
type CourseErrorKind='validation'|'read'|'conflict'|'save';
const errorKind=ref<CourseErrorKind>('validation');
class CourseOperationError extends Error{constructor(message:string,public kind:CourseErrorKind){super(message)}}
function showError(value:unknown,fallback:CourseErrorKind){errorKind.value=value instanceof CourseOperationError?value.kind:fallback;error.value=value instanceof Error?value.message:'操作失败，请重试。'}
const errorAdvice=computed(()=>({validation:'请修改对应字段后保存，本次输入仍保留。',read:'请重试读取本机记录，本次输入仍保留。',conflict:'请读取最新记录并核对冲突后保存，本次输入仍保留。',save:'本机保存失败，请检查可用存储后重试，本次输入仍保留。'})[errorKind.value]);
const course=computed(()=>courses.value.find(item=>item.id===selected.value));
const terms=computed(()=>[...new Set(courses.value.map(item=>item.term))]);
const visible=computed(()=>courses.value.filter(item=>term.value==='全部学期'||item.term===term.value));
const restoreCurrent=computed(()=>props.integrated?workspace.value:{...emptyWorkspace('offline'),courseProfiles:courses.value});
const creating=ref(false),editing=ref(false),editingRequirement=ref('');
const profile=ref({name:'',term:'',teacher:'',location:'',group:''});
const requirement=ref({state:'未记录' as RequirementState,value:'',source:''}),custom=ref('');
const profileExtra=ref(false);
const orderedRequirements=computed(()=>[...(course.value?.requirements||[])].sort(byPriority));
const cards=computed(()=>visible.value.map(item=>({item,summary:requirementSummary(item.requirements)})));
const summary=computed(()=>requirementSummary(course.value?.requirements||[]));
const needsRefresh=computed(()=>changedElsewhere.value||!workspace.value||!!error.value);
const customOpen=ref(false);
const customInput=ref<HTMLInputElement|null>(null);
async function toggleCustom(){
  customOpen.value=!customOpen.value;
  if(customOpen.value){await nextTick();customInput.value?.focus()}
}
const pendingCount=computed(()=>summary.value.pending+summary.value.missing);
const confirmedCount=computed(()=>course.value?.requirements.filter(r=>r.state==='已确认').length??0);
const waivedCount=computed(()=>course.value?.requirements.filter(r=>r.state==='明确无要求').length??0);
type RequirementInput={state:RequirementState;value:string;source:string};
type Conflict={key:keyof CourseProfile|'requirement';label:string;original:string;latest:string;readonly draft:string;latestValue:string|RequirementInput;choice:''|'latest'|'draft'};
const originalProfile=ref<CourseProfile|null>(null),originalRequirement=ref<RequirementInput|null>(null);
const conflicts=ref<Conflict[]>([]),missingDraftTarget=ref(false);
const unresolved=computed(()=>missingDraftTarget.value||conflicts.value.some(item=>!item.choice));
const saveBlocked=computed(()=>unresolved.value||changedElsewhere.value||loading.value||saving.value||(props.integrated&&!workspace.value));
const copy=<T,>(value:T):T=>JSON.parse(JSON.stringify(value));
const profileFields={name:'课程名称',term:'学期',teacher:'教师',location:'上课地点',group:'小组成员与分工'};
const requirementValue=(value:RequirementInput):RequirementInput=>({state:value.state,value:value.value,source:value.source});
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const describeRequirement=(value:RequirementInput)=>`${value.state}\n${value.value||'无内容'}\n依据：${value.source||'未记录'}`;
function reconcileDraft(latest:CoursePreview[]){
  const previous=conflicts.value;conflicts.value=[];missingDraftTarget.value=false;
  if(creating.value||(!editing.value&&!editingRequirement.value))return;
  const current=latest.find(item=>item.id===selected.value);
  if(!current){missingDraftTarget.value=true;return}
  if(editing.value&&originalProfile.value){
    for(const key of Object.keys(profileFields) as (keyof CourseProfile)[]){
      const before=originalProfile.value[key],local=profile.value[key],saved=current[key];
      if(local===before||local===saved)profile.value[key]=saved;
      else {
        const pending=previous.find(item=>item.key===key&&!item.choice);
        if(saved!==before||pending)conflicts.value.push({key,label:profileFields[key],original:pending?.original??before,latest:saved,get draft(){return profile.value[key]},latestValue:saved,choice:''});
      }
    }
    originalProfile.value=copy(current);if(profile.value.teacher||profile.value.location||profile.value.group)profileExtra.value=true;
  }
  if(editingRequirement.value&&originalRequirement.value){
    const row=current.requirements.find(item=>item.id===editingRequirement.value);
    if(!row){missingDraftTarget.value=true;return}
    const before=originalRequirement.value,local=requirementValue(requirement.value),saved=requirementValue(row);
    if(same(local,before)||same(local,saved))requirement.value=copy(saved);
    else {
      const pending=previous.find(item=>item.key==='requirement'&&!item.choice);
      if(!same(saved,before)||pending)conflicts.value.push({key:'requirement',label:'课程要求（状态、内容与依据）',original:pending?.original??describeRequirement(before),latest:describeRequirement(saved),get draft(){return describeRequirement(requirement.value)},latestValue:saved,choice:''});
    }
    originalRequirement.value=copy(saved);
  }
}
function chooseConflict(item:Conflict,choice:'latest'|'draft'){
  if(choice==='latest'){
    if(item.key==='requirement')requirement.value=copy(item.latestValue as RequirementInput);
    else profile.value[item.key]=item.latestValue as string;
  }
  item.choice=choice;
}
const requirementMode=ref<'quick'|'full'>('quick');
const draftInput=()=>({
  profile:editing.value?profile.value:null,
  requirement:editingRequirement.value?requirement.value:null,
  custom:custom.value,
});
const draftGuard=useCourseDraftGuard(draftInput,saving,()=>window.confirm('本次输入尚未保存，确定放弃并继续？'));
watch([profile,requirement,custom],()=>{error.value='';message.value=''}, {deep:true,flush:'sync'});
async function checkUnchangedRevision(){
  if(!props.integrated)return;
  const request=generation,identity=owner.value,revision=workspace.value?.revision;
  let current:Workspace;try{current=await loadWorkspace(identity)}catch(e){throw new CourseOperationError((e as Error).message,'read')}
  if(!alive||request!==generation||identity!==owner.value)throw Error('身份已变化，请重新读取课程');
  if(current.revision!==revision){changedElsewhere.value=true;throw new CourseOperationError('本机资料已被其他页面修改，请重新读取后保存','conflict')}
}
function clearEditors(){
  customOpen.value=false;
  editing.value=false;creating.value=false;editingRequirement.value='';custom.value='';conflicts.value=[];missingDraftTarget.value=false;originalProfile.value=null;originalRequirement.value=null;
  profile.value={name:'',term:'',teacher:'',location:'',group:''};
  requirement.value={state:'未记录',value:'',source:''};
  draftGuard.checkpoint();
}
function cancelEditing(){if(!draftGuard.canDiscard())return;const missing=missingDraftTarget.value;clearEditors();if(missing)selected.value='';error.value='';message.value=''}
function changeTab(value:string){if(value===tab.value||!draftGuard.canDiscard())return;clearEditors();tab.value=value;error.value='';message.value=''}
if(props.integrated)onBeforeRouteLeave(()=>draftGuard.canDiscard());
async function reload(preserveDraft=false){
  if(!props.integrated)return;
  const request=++generation,identity=owner.value;loading.value=true;error.value='';
  if(!preserveDraft){courses.value=[];workspace.value=null;clearEditors();message.value=''}
  try{const loaded=await loadWorkspace(identity);if(!alive||request!==generation||identity!==owner.value)return;if(preserveDraft)reconcileDraft(loaded.courseProfiles);workspace.value=loaded;courses.value=loaded.courseProfiles;changedElsewhere.value=false;if(preserveDraft)message.value='已读取最新记录，本次输入仍保留；请核对后再保存。'}
  catch(e){if(request===generation){workspace.value=null;showError(e,'read')}}
  finally{if(request===generation)loading.value=false}
}
watch(owner,()=>{
  const active=document.activeElement;const restoreFocus=!!active?.closest('.delete-preview,.restore')&&!!pageRoot.value?.contains(active);
  selected.value='';term.value='全部学期';void reload();
  if(restoreFocus)void nextTick(()=>{if(document.activeElement===document.body)pageRoot.value?.focus({preventScroll:true})});
}, {flush:'sync'});
onMounted(()=>{if(props.integrated){originalTitle=document.title;document.title='我的课程 · 有绪 CampusWeave'}void reload();window.addEventListener('zhishi-client-changed',onWorkspaceChange);window.addEventListener('beforeunload',draftGuard.beforeUnload)});
onBeforeUnmount(()=>{alive=false;generation++;if(props.integrated&&document.title==='我的课程 · 有绪 CampusWeave')document.title=originalTitle;window.removeEventListener('zhishi-client-changed',onWorkspaceChange);window.removeEventListener('beforeunload',draftGuard.beforeUnload)});
function onWorkspaceChange(event:Event){if(!props.integrated||saving.value)return;const detail=(event as CustomEvent).detail;if(!detail || detail.owner===owner.value)changedElsewhere.value=true}
async function persistCourses(next:CoursePreview[]){
  if(!props.integrated){courses.value=next;return}
  if(!workspace.value||loading.value)throw Error('课程尚未读取，请先重新读取');
  const request=generation,identity=owner.value;
  let saved:Workspace;
  try{saved=await saveWorkspace({...workspace.value,courseProfiles:next},indexedWorkspace,()=>alive&&request===generation&&identity===owner.value)}
  catch(e){const message=(e as Error).message;throw new CourseOperationError(message,message==='本机资料已被其他页面修改，请重新读取后保存'?'conflict':'save')}
  if(!alive||request!==generation||identity!==owner.value)throw Error('身份已变化，请重新读取课程');
  workspace.value=saved;courses.value=saved.courseProfiles;changedElsewhere.value=false;
}
function open(id:string){
  if(!draftGuard.canDiscard())return;
  clearEditors();selected.value=id;tab.value='总览';error.value='';message.value='';
  nextTick(()=>pageRoot.value?.scrollIntoView({block:'start'}));
}
function startProfile(isNew=false){if(!draftGuard.canDiscard())return;clearEditors();creating.value=isNew;editing.value=true;error.value='';profile.value=isNew?{name:'',term:'',teacher:'',location:'',group:''}:{...course.value!};originalProfile.value=isNew?null:copy(profile.value);profileExtra.value=!isNew&&!!(profile.value.teacher||profile.value.location||profile.value.group);draftGuard.checkpoint()}
async function saveProfile(){if(saveBlocked.value)return;const request=generation;saving.value=true;try{const data=creating.value?{...createCourse(crypto.randomUUID(),profile.value.name,profile.value.term),teacher:profile.value.teacher.trim(),location:profile.value.location.trim(),group:profile.value.group.trim()}:updateCourseProfile(course.value!,profile.value);await persistCourses(creating.value?[...courses.value,data]:courses.value.map(item=>item.id===data.id?data:item));if(request!==generation)return;selected.value=data.id;clearEditors();term.value='全部学期';message.value=props.integrated?'课程档案已保存在当前身份的本机资料库。':'样例已更新；刷新页面将恢复初始内容。';error.value=''}catch(e){if(request===generation)showError(e,'validation')}finally{saving.value=false}}
function startRequirement(id:string){if(!draftGuard.canDiscard())return;clearEditors();const item=course.value!.requirements.find(r=>r.id===id)!;requirement.value={state:item.state,value:item.value,source:item.source};originalRequirement.value=copy(requirement.value);requirementMode.value='quick';editingRequirement.value=id;error.value='';message.value='';draftGuard.checkpoint()}
async function saveRequirement(){if(saveBlocked.value)return;const request=generation;saving.value=true;try{const before=course.value!;const updated=updateRequirement(before,editingRequirement.value,requirement.value);if(updated!==before)await persistCourses(courses.value.map(item=>item.id===updated.id?updated:item));else await checkUnchangedRevision();if(request!==generation)return;editingRequirement.value='';conflicts.value=[];originalRequirement.value=null;draftGuard.checkpoint({...draftInput(),custom:''});error.value='';message.value=updated===before?'内容未改变，未新增历史记录。':props.integrated?'要求及旧值历史已一同保存在本机。':'本次人工修改和原记录已分别保留在样例历史中。'}catch(e){if(request===generation)showError(e,'validation')}finally{saving.value=false}}
async function addCustom(){if(saveBlocked.value)return;const label=custom.value.trim();if(!label){errorKind.value='validation';error.value='请填写自定义字段名称。';return}if(course.value!.requirements.some(item=>item.label===label)){errorKind.value='validation';error.value='本课程已有同名要求。';return}const request=generation;saving.value=true;try{const updated={...course.value!,requirements:[...course.value!.requirements,{id:crypto.randomUUID(),label,state:'未记录' as RequirementState,value:'',source:'',history:[]}]};await persistCourses(courses.value.map(item=>item.id===updated.id?updated:item));if(request===generation){custom.value='';customOpen.value=false;error.value=''}}catch(e){if(request===generation)showError(e,'validation')}finally{saving.value=false}}
</script>

<template>
  <div ref="pageRoot" class="page courses-preview" tabindex="-1" aria-label="我的课程">
    <AppHeader :title="course && !editing ? course.name : '我的课程'" :back-to="integrated&&!course?'/home':undefined" back-label="← 返回工作台">
      <template v-if="course" #leading>
        <button class="icon-button icon-button--plain" aria-label="返回课程列表" :disabled="saving||loading" @click="open('')">←</button>
      </template>
      <template v-if="!editing" #action>
        <button class="page-action" :disabled="loading||saving||(integrated&&!workspace)" @click="startProfile(!course)">
          <CourseIcon :name="course?'edit':'plus'"/>{{course?'编辑档案':integrated?'新增课程':'新增课程样例'}}
        </button>
      </template>
    </AppHeader>
    <div v-if="integrated && needsRefresh" class="refresh-row"><button class="text-button" :disabled="loading||saving" @click="reload(true)">读取最新记录，保留草稿</button></div>
    <p v-if="changedElsewhere" class="notice notice--warning" role="status">本机资料可能已变化，保存前请重新读取并核对。当前草稿仍保留。</p>
    <AppState v-if="loading" kind="loading" title="正在读取本机课程…" />
    <p v-if="message" class="notice notice--success" role="status">{{message}}</p>
    <p v-if="error" role="alert" class="notice notice--danger">{{error}}<span v-if="integrated"> {{errorAdvice}}</span></p>
    <section v-if="conflicts.length||missingDraftTarget" class="panel conflict-panel" aria-label="课程修改冲突核对">
      <SectionHeader title="核对其他页面的修改" description="原始版本、最新保存版本与当前草稿逐项比较；未解决前不能保存。" />
      <template v-if="missingDraftTarget"><p role="alert">原课程或要求已不存在，无法覆盖保存。当前输入仍保留，请先复制留存，再取消编辑并返回课程列表。</p><h3>当前草稿（尚未保存）</h3><p class="preserve-lines">{{editing?Object.entries(profileFields).map(([key,label])=>label+'：'+profile[key as keyof CourseProfile]).join('\n'):describeRequirement(requirement)}}</p></template>
      <article v-for="item in conflicts" :key="item.key" class="conflict-item">
        <h3>{{item.label}}</h3>
        <details><summary>查看原始版本</summary><p class="preserve-lines">{{item.original||'未记录'}}</p></details>
        <h4>最新保存版本</h4><p class="preserve-lines">{{item.latest||'未记录'}}</p>
        <h4>当前草稿</h4><p class="preserve-lines">{{item.draft||'未记录'}}</p>
        <div class="actions" role="group" :aria-label="item.label+'冲突选择'">
          <button type="button" class="button button--secondary" :aria-pressed="item.choice==='latest'" @click="chooseConflict(item,'latest')">采用最新保存</button>
          <button type="button" class="button button--secondary" :aria-pressed="item.choice==='draft'" @click="chooseConflict(item,'draft')">保留当前草稿</button>
        </div>
      </article>
      <p v-if="!unresolved" role="status">冲突已逐项选择；请核对编辑区后保存，再次变化时仍会拒绝陈旧写入。</p>
      <button v-if="missingDraftTarget" type="button" class="button button--secondary" @click="cancelEditing">取消编辑</button>
    </section>
    <fieldset :disabled="loading||saving||(integrated&&!workspace)" class="course-content">
      <form v-if="editing" class="panel form-card editor" @submit.prevent="saveProfile">
        <SectionHeader :title="creating?'新增课程':'编辑课程档案'" />
        <label>课程名称<input v-model="profile.name" maxlength="100" required></label>
        <label>学期<input v-model="profile.term" placeholder="例如：2026 秋季" maxlength="60" required></label>
        <SettingsDisclosure v-model:open="profileExtra" label="教师、地点与小组补充信息">
          <label>教师<input v-model="profile.teacher" maxlength="100"></label>
          <label>上课地点<input v-model="profile.location" maxlength="200"></label>
          <label>小组成员与分工<textarea v-model="profile.group" maxlength="1000" placeholder="记录成员与分工；关联作业待接入"></textarea></label>
        </SettingsDisclosure>
        <div class="actions"><button class="button button--primary" type="submit" :disabled="saveBlocked">{{saving?'正在保存…':integrated?'保存课程':'应用到样例'}}</button><button class="button button--secondary" type="button" @click="cancelEditing">取消编辑</button></div>
      </form>
      <template v-else-if="!course">
        <div class="filter-row">
          <label class="term-filter">
            <CourseIcon name="calendar"/>
            <select v-model="term" aria-label="筛选学期">
              <option>全部学期</option>
              <option v-if="term!=='全部学期'&&!terms.includes(term)">{{term}}</option>
              <option v-for="value in terms" :key="value">{{value}}</option>
            </select>
            <CourseIcon name="down"/>
          </label>
          <span v-if="!loading&&!error" aria-live="polite">共 {{visible.length}} 门课程</span>
        </div>
        <AppState v-if="!loading&&!error&&!courses.length" title="尚未记录课程" description="可以新增课程档案，逐项记录课程要求。" />
        <AppState v-else-if="!loading&&!error&&!visible.length" kind="search" title="当前学期没有匹配课程" :description="'其他学期仍有 '+courses.length+' 门课程，筛选条件已保留。'"><button class="button button--secondary" @click="term='全部学期'">查看全部学期</button></AppState>
        <div v-if="!loading&&!error" class="course-list">
          <button v-for="{item,summary:counts} in cards" :key="item.id" class="panel course-card" @click="open(item.id)">
            <span class="course-row">
              <span class="course-icon" :data-tone="courseTone(item.id)"><CourseIcon :name="courseSymbol(item.name)"/></span>
              <span class="course-info">
                <strong>{{item.name}}</strong>
                <span class="metadata">
                  <span><CourseIcon name="user"/>{{item.teacher||'教师待记录'}}</span>
                  <span><CourseIcon name="pin"/>{{item.location||'地点待记录'}}</span>
                </span>
              </span>
              <CourseIcon name="right"/>
            </span>
            <span class="course-bottom">
              <span><template v-if="term==='全部学期'">{{item.term}} · </template>{{item.requirements.length}} 项课程要求</span>
              <span class="state" :data-state="counts.pending?'待核对':counts.missing?'未记录':'已确认'">
                <CourseIcon :name="counts.pending||counts.missing?'clock':'check'"/>{{counts.label}}
              </span>
            </span>
          </button>
        </div>
      </template>
      <template v-else>
        <div class="course-identity">{{course.term}}　·　{{course.teacher||'教师待记录'}}　·　{{course.location||'地点待记录'}}</div>
        <nav class="course-tabs" aria-label="课程详情分区"><button v-for="value in ['总览','课程要求','任务','资料']" :key="value" :aria-pressed="tab===value" @click="changeTab(value)">{{value}}</button></nav>
        <template v-if="tab==='总览'">
          <section class="panel course-overview">
            <div class="overview-heading">
              <h2>课程总览</h2>
              <button class="review-link" type="button" @click="changeTab('课程要求')">
                {{pendingCount?'核对课程要求':'查看课程要求'}}<CourseIcon name="right"/>
              </button>
            </div>
            <dl class="requirement-counts" aria-label="课程要求进度">
              <div><dt>已确认</dt><dd>{{confirmedCount}}</dd></div>
              <div :class="{waiting:summary.pending}"><dt>待核对</dt><dd>{{summary.pending}}</dd></div>
              <div><dt>未记录</dt><dd>{{summary.missing}}</dd></div>
            </dl>
            <p v-if="waivedCount" class="source">另有 {{waivedCount}} 项已明确无要求</p>
            <div class="course-fact">
              <CourseIcon name="user"/>
              <div><h3>小组与分工</h3><p class="preserve-lines">{{course.group||'尚未记录小组信息'}}</p></div>
            </div>
            <div class="course-fact">
              <CourseIcon name="calendar"/>
              <div><h3>上课时间</h3><p>暂未关联课表，不影响已有日程。</p></div>
            </div>
            <p class="source">{{integrated?'档案由本人在本机填写，尚未核验教师原文。':'档案来自合成样例或本次输入。'}}</p>
            <SettingsDisclosure v-if="course.profileHistory.length" :label="'档案修改历史（'+course.profileHistory.length+'）'"><p>按修改顺序保留旧值，{{integrated?'随课程档案保存在本机。':'仅本页内存生效。'}}</p><ol><li v-for="(entry,index) in course.profileHistory" :key="index"><p>{{entry.term}} · {{entry.name}}</p><p>教师：{{entry.teacher||'未记录'}}；地点：{{entry.location||'未记录'}}</p><p>小组与分工：{{entry.group||'未记录'}}</p></li></ol></SettingsDisclosure>
          </section>
          <section class="panel import-context" aria-label="课程导入上下文">
            <h2>从通知继续办理</h2>
            <p>导入后请逐项核对课程归属，通知不会自动归入本课程。</p>
            <RouterLink v-if="integrated" class="button button--secondary" to="/imports/new">进入统一导入<CourseIcon name="right"/></RouterLink>
          </section>
          <CourseDeletePreview :course="course" :owner="owner" :revision="workspace?.revision??0" :unavailable="loading||saving||changedElsewhere" :sample="!integrated" />
        </template>
        <section v-else-if="tab==='课程要求'" class="requirements">
          <div class="requirements-head">
            <span>共 {{orderedRequirements.length}} 项　·　<span :class="{'needs-review':summary.pending}">{{summary.label}}</span></span>
            <button class="text-button" aria-controls="custom-requirement" :aria-expanded="customOpen" @click="toggleCustom">
              <CourseIcon name="plus"/>{{customOpen?'收起':custom?'继续填写':'自定义要求'}}
            </button>
          </div>
          <form id="custom-requirement" v-show="customOpen" class="panel form-card editor" @submit.prevent="addCustom">
            <label>本课程自定义字段<input ref="customInput" v-model="custom" maxlength="60" placeholder="例如：课堂展示"></label>
            <button class="button button--primary" type="submit" :disabled="saveBlocked">添加字段</button>
          </form>
          <article v-for="item in orderedRequirements" :key="item.id" class="panel requirement-card">
            <div class="requirement-title">
              <h2>{{item.label}} <small v-if="!commonRequirements.includes(item.label)">自定义</small></h2>
              <span class="state" :data-state="item.state">
                <CourseIcon v-if="item.state==='待核对'||item.state==='已确认'" :name="item.state==='待核对'?'clock':'check'"/>{{item.state}}
              </span>
              <button v-if="editingRequirement!==item.id" class="edit-requirement" :aria-label="commonRequirements.includes(item.label)?'编辑要求':'编辑自定义要求'" @click="startRequirement(item.id)"><CourseIcon name="edit"/></button>
            </div>
            <template v-if="editingRequirement!==item.id">
              <p>{{item.value||(item.state==='明确无要求'?'已明确记录无此项要求':'尚无要求内容，不能据此视为无要求')}}</p>
              <p class="source"><CourseIcon name="file"/>依据　{{item.source||'暂无依据，待记录'}}</p>
            </template>
            <form v-if="editingRequirement===item.id" class="editor" @submit.prevent="saveRequirement">
              <div class="edit-modes" role="group" aria-label="要求编辑方式"><button type="button" :aria-pressed="requirementMode==='quick'" @click="requirementMode='quick'">快捷编辑</button><button type="button" :aria-pressed="requirementMode==='full'" @click="requirementMode='full'">完整编辑</button></div>
              <p class="source">{{requirementMode==='quick'?'补充简短要求，也可切换完整编辑。':'逐行整理内容，并核对修改前后记录。'}}切换方式会保留本次输入。</p>
              <SettingsDisclosure label="修改前记录"><p>{{item.state}}</p><p class="preserve-lines">{{item.value||'无要求内容'}}</p><p class="source preserve-lines">依据：{{item.source||'未记录'}}</p></SettingsDisclosure>
              <label>记录状态<select v-model="requirement.state" aria-label="记录状态"><option v-for="value in requirementStates" :key="value">{{value}}</option></select></label>
              <label>要求内容<textarea v-model="requirement.value" aria-label="要求内容" aria-describedby="requirement-value-count" :class="{'full-text':requirementMode==='full'}" maxlength="2000" placeholder="填写要求内容，不会自动转换为任务"></textarea><span id="requirement-value-count" class="source">{{requirement.value.length}} / 2000 字</span></label>
              <label>来源或用户声明<textarea v-model="requirement.source" aria-label="来源或用户声明" aria-describedby="requirement-source-count" :class="{'full-text':requirementMode==='full'}" maxlength="2000" placeholder="保留原文来源；手动填写可注明用户声明"></textarea><span id="requirement-source-count" class="source">{{requirement.source.length}} / 2000 字</span></label>
              <section v-if="requirementMode==='full'" class="change-preview" aria-label="要求修改核对"><h3>本次输入（尚未应用）</h3><p>{{requirement.state}}</p><p class="preserve-lines">{{requirement.value||'无要求内容'}}</p><p class="source preserve-lines">依据：{{requirement.source||'未记录'}}</p></section>
              <p class="source">“明确无要求”须有依据且内容留空；空白不会自动变成无要求。取消会丢弃本次输入，原记录保持不变。</p><div class="actions"><button class="button button--primary" type="submit" :disabled="saveBlocked">保留修改</button><button class="button button--secondary" type="button" @click="cancelEditing">取消修改</button></div>
            </form>
            <details v-if="item.history.length" class="requirement-history">
              <summary><CourseIcon name="clock"/>修改历史（{{item.history.length}}）<CourseIcon name="down"/></summary>
              <div class="history-entry">
                <span class="source">上次记录 · {{item.history[item.history.length-1].state}}</span>
                <p class="preserve-lines">{{item.history[item.history.length-1].value||'无内容'}}</p>
                <span class="source preserve-lines">依据　{{item.history[item.history.length-1].source||'未记录'}}</span>
              </div>
              <details v-if="item.history.length>1">
                <summary>更早记录（{{item.history.length-1}}）<CourseIcon name="down"/></summary>
                <div v-for="(entry,index) in item.history.slice(0,-1).reverse()" :key="item.history.length-index" class="history-entry">
                  <span class="source">{{entry.state}}</span>
                  <p class="preserve-lines">{{entry.value||'无内容'}}</p>
                  <span class="source preserve-lines">依据　{{entry.source||'未记录'}}</span>
                </div>
              </details>
            </details>
          </article>
        </section>
        <template v-else-if="tab==='资料'"><UnavailableFeatureCard v-if="integrated&&!materialClient&&!materialReader" title="课程资料尚未接通" description="正式课程页尚未连接课程资料服务，当前未查询资料，不能视为没有资料。" /><CourseMaterialsPanel v-else class="panel" :owner-id="integrated?owner:sampleMaterialOwner" :course-id="course.id" :revision="workspace?.revision??0" :enabled="!integrated||!!account?.signedIn" :unavailable="loading||saving||changedElsewhere" :reader="materialReader" :client="integrated?materialClient:sampleMaterialClient" /></template>
        <UnavailableFeatureCard v-else title="课程任务尚未接通" description="课程任务待接入已有 Task 能力，当前未查询任务，不能视为没有任务。课程时间与排程关联仍待接通。" />
      </template>
    </fieldset>
    <aside class="privacy" aria-label="本机课程与隐私">
      <CourseIcon name="book"/>
      <span v-if="integrated">{{account?.signedIn?'退出登录会清除该账户的本机课程':'当前为访客本机空间 · 登录后不会自动迁移'}}</span>
      <span v-else>课程交互样例 · 合成数据</span>
    </aside>
    <SettingsDisclosure label="功能限制与备份预览">
      <div class="storage-note">
        <template v-if="integrated"><strong>{{account?.signedIn?'当前账户的本机课程':'本机体验课程，与登录账户隔离'}}</strong><p>课程保存在当前身份的本机空间，不会自动上传或合并。<template v-if="account?.signedIn">请在退出前备份课程。</template><template v-else>登录后使用独立账户空间，访客课程不会自动迁移。</template></p><p>可到个人画像导出备份留存；含课程档案的备份目前不能导入恢复。</p></template>
        <template v-else><strong>课程交互样例 · 合成数据</strong><p>仅在本页内存中生效，刷新后重置；不会读取或保存账户、任务及资料。</p></template>
      </div>
      <p>依据文字为用户记录，教师原文仍待核对。课程任务、时间和排程尚未关联；课程资料以对应分区的实际接入状态为准。</p>
      <p>删除与恢复仅提供只读预览，不执行删除、恢复或自动合并。备份不包含服务端文件原件。</p>
      <CourseRestorePreview v-if="restoreCurrent" :current="restoreCurrent" :sample="!integrated" :unavailable="loading||saving||changedElsewhere" />
    </SettingsDisclosure>
    <div v-if="integrated && !needsRefresh" class="refresh-row"><button class="text-button" :disabled="loading||saving" @click="reload(true)">读取最新记录，保留草稿</button></div>
  </div>
</template>

<style scoped>
.courses-preview{overflow-wrap:anywhere}
.course-content{border:0;padding:0;margin:0;min-width:0}
.course-content:disabled{opacity:.7}
.courses-preview p{line-height:1.65;margin:8px 0}
.courses-preview h2{font-size:var(--text-card)}
.courses-preview h3{font-size:15px;margin-top:16px}
.courses-preview h4{margin:12px 0 4px}
.panel{background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--radius-card);padding:var(--space-4);min-width:0}
.refresh-row{display:flex;justify-content:flex-end;margin:8px 0}
.refresh-row button{font-size:12px;min-height:40px}
.source{font-size:12px;color:var(--color-text-secondary)}
.course-list,.requirements{display:grid;gap:12px;grid-template-columns:minmax(0,1fr);margin:10px 0}
.actions{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin:12px 0}
.editor{display:grid;gap:14px}
.editor label{display:grid;gap:4px;min-width:0}
.editor input,.editor textarea,.editor select{width:100%;min-width:0;box-sizing:border-box;font-size:16px}
.editor textarea{min-height:90px;resize:vertical}
.editor textarea.full-text{min-height:180px}
.edit-modes{display:flex;flex-wrap:wrap;gap:8px}
.change-preview,.conflict-item{padding:12px;background:var(--color-surface-secondary);border-radius:var(--radius-sm);min-width:0}
.conflict-panel,.conflict-item,.import-context{margin-top:14px}
.preserve-lines,.requirement-card>p{white-space:pre-wrap}
.courses-preview .button{white-space:normal;max-width:100%}
.conflict-item button[aria-pressed=true]{border-color:var(--color-primary);background:var(--color-primary-soft)}
.courses-preview li{padding:8px 0;border-bottom:1px solid var(--color-border)}
.courses-preview ol{padding-left:22px}
.courses-preview summary{cursor:pointer;min-height:40px;padding:8px 0}

.courses-preview :deep(.app-header h1){font-size:22px;line-height:1.3}
.courses-preview :deep(.app-header){margin-bottom:10px}
.courses-preview :deep(.app-header__back),.courses-preview .icon-button{margin-left:-10px}
.courses-preview svg{flex:none}
.page-action,.term-filter,.filter-row,.course-row,.course-bottom,.metadata,.metadata span,.state,.requirements-head,.requirement-title,.requirement-history summary,.requirements-head button,.privacy{
  display:flex;align-items:center;gap:var(--space-2);
}
.page-action,.edit-requirement,.term-filter select,.course-tabs button,.requirements-head button,.requirement-history summary{min-height:44px;cursor:pointer}
.page-action{border-radius:var(--radius-sm);padding:0 10px;background:var(--color-surface);border:1px solid var(--color-border);color:var(--color-primary-strong);font-weight:600;gap:4px}
.page-action:disabled{opacity:.55}
.filter-row,.course-bottom,.requirements-head{justify-content:space-between;font-size:13px;color:var(--color-text-secondary)}
.filter-row>span,.requirements-head button{flex-shrink:0}
.term-filter{min-width:0;color:var(--color-primary-strong);position:relative}
.term-filter select{
  border:0;appearance:none;background:transparent;font-size:16px;font-weight:600;color:inherit;
  field-sizing:content;max-width:100%;min-width:0;text-overflow:ellipsis;padding:0 24px;
}
.term-filter svg{position:absolute;pointer-events:none}
.term-filter svg:last-child{right:0}
.course-card{text-align:left;cursor:pointer;color:inherit;font:inherit;box-shadow:0 3px 8px rgba(20,75,65,.04);padding:16px 16px 12px}
.course-row{gap:12px}
.course-row>svg{color:var(--color-text-secondary)}
.course-card:hover{border-color:var(--color-primary)}
.course-info{min-width:0;flex:1}
.course-info strong{font-size:17px;line-height:1.45}
.course-icon{display:grid;place-items:center;flex:none;width:46px;height:46px;border-radius:var(--radius-md);background:var(--color-primary-soft);color:var(--color-primary-strong)}
.course-icon svg{width:25px;height:25px}
.course-icon[data-tone=blue]{background:var(--color-info-soft);color:#3865b2}
.course-icon[data-tone=purple]{background:var(--color-purple-soft);color:var(--color-purple)}
.course-icon[data-tone=clay]{background:#f7ede8;color:#a8552f}
.metadata,.course-identity,.privacy{font-size:13px;color:var(--color-text-secondary)}
.metadata{gap:4px 12px;flex-wrap:wrap;margin-top:6px;line-height:1.5}
.metadata span{gap:5px;min-width:0}
.metadata svg,.state svg,.source svg,.privacy svg{width:15px;height:15px}
.course-bottom{flex-wrap:wrap;margin-top:13px;border-top:1px solid var(--color-border);padding-top:11px}
.state{gap:4px;border-radius:7px;color:var(--color-primary-strong);background:var(--color-primary-soft);font-size:12px;font-weight:600;padding:4px 8px;line-height:1.4}
.state[data-state="待核对"]{background:var(--color-warning-soft);color:#905009}
.state[data-state="未记录"]{background:#eff2f4;color:#50616c}
.state[data-state="明确无要求"]{background:var(--color-info-soft);color:#315f9c}
.privacy{justify-content:center;margin:14px 0;font-size:12px}
.course-identity{line-height:1.6;margin:0 0 12px}
.course-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-bottom:1px solid var(--color-border);margin-bottom:8px}
.course-tabs button{background:none;border:0;border-bottom:3px solid transparent;padding:0 2px;color:var(--color-text-secondary)}
.course-tabs button[aria-pressed=true]{font-weight:700;color:var(--color-primary-strong);border-bottom-color:currentColor}
.requirements-head{margin-bottom:-7px}
.requirements-head button,.requirement-history summary{color:var(--color-primary-strong);font-weight:600;gap:5px}
.needs-review{color:#905009}
.requirement-title{gap:5px;min-height:26px}
.requirement-title .state{flex:none}
.requirement-title h2{flex:1;min-width:0}
.requirement-title small{font-size:12px;font-weight:400;color:var(--color-text-secondary)}
.edit-requirement{display:grid;place-items:center;width:44px;margin:-9px -10px -9px 0;border:0;background:none;color:var(--color-primary-strong)}
.requirement-card>p{line-height:1.75;margin:10px 0}
.requirement-card>.source{font-size:13px;margin:0}
.source svg{vertical-align:-3px;margin-right:6px;color:var(--color-primary-strong)}
.requirement-history{margin:12px 0 -8px;border-top:1px solid var(--color-border)}
.requirement-history summary{list-style:none;font-size:13px}
.requirement-history summary::-webkit-details-marker{display:none}
.requirement-history summary svg:last-child{margin-left:auto}
.requirement-history[open]>summary svg:last-child,.requirement-history details[open]>summary svg:last-child{transform:rotate(180deg)}
.history-entry{background:var(--color-surface-secondary);padding:10px 12px;border-radius:var(--radius-sm);margin-bottom:8px;font-size:13px}
.history-entry p{margin:5px 0;color:var(--color-text-primary)}
.requirement-card>p:not(.source){color:var(--color-text-primary)}
.requirement-history details summary{font-weight:400;color:var(--color-text-secondary)}
.edit-modes{margin-top:14px}
.edit-modes button{padding:10px 14px;min-height:44px;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-surface);color:var(--color-text-primary)}
.edit-modes button[aria-pressed=true]{background:var(--color-primary-strong);color:var(--color-surface)}
@media(max-width:359px){
  .course-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}
  .course-card{padding:12px}.course-row{gap:8px}.course-icon{width:38px;height:40px}
  .metadata{font-size:12px;gap:4px 8px}
}
.overview-heading,.review-link,.course-fact{display:flex;align-items:center;gap:6px}
.overview-heading{justify-content:space-between;flex-wrap:wrap;margin-top:-6px}
.overview-heading h2,.import-context h2,.course-fact h3{margin:0}
.review-link{min-height:44px;background:none;border:0;padding:0;color:var(--color-primary-strong);font-size:14px;font-weight:600;cursor:pointer}
.requirement-counts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));padding:14px 0;margin:8px 0 18px;background:#eff8f6;border-radius:14px;text-align:center}
.requirement-counts div{display:flex;flex-direction:column-reverse;gap:4px}
.requirement-counts div+div{border-left:1px solid #d6e7e4}
.requirement-counts dt,.course-fact p,.import-context p{font-size:14px;color:var(--color-text-secondary)}
.requirement-counts dd{font-size:24px;font-weight:650;color:var(--color-primary-strong);margin:0;line-height:1.15;font-variant-numeric:tabular-nums}
.requirement-counts .waiting dd{color:#925711}
.course-fact{align-items:flex-start;gap:10px;margin-top:14px;overflow-wrap:anywhere}
.course-fact svg{color:var(--color-primary);flex:none;margin-top:2px}
.course-fact p{margin:4px 0}
.course-overview>.source:last-child{border-top:1px solid var(--color-border);padding-top:12px;margin:12px 0 0}
.import-context .button{margin-top:4px;gap:6px}
</style>
