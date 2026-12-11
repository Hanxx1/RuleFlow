<script setup lang="ts">
import {computed,nextTick,onMounted,onBeforeUnmount,ref,watch} from 'vue';
import {RouterLink,onBeforeRouteLeave} from 'vue-router';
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
const orderedRequirements=computed(()=>[...(course.value?.requirements||[])].sort((a,b)=>requirementStates.indexOf(a.state)-requirementStates.indexOf(b.state)));
const pendingCount=computed(()=>course.value?.requirements.filter(r=>r.state==='未记录'||r.state==='待核对').length||0);
type RequirementInput={state:RequirementState;value:string;source:string};
type Conflict={key:keyof CourseProfile|'requirement';label:string;original:string;latest:string;draft:string;latestValue:string|RequirementInput;draftValue:string|RequirementInput;choice:''|'latest'|'draft'};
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
        if(saved!==before||pending)conflicts.value.push({key,label:profileFields[key],original:pending?.original??before,latest:saved,draft:local,latestValue:saved,draftValue:local,choice:''});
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
      if(!same(saved,before)||pending)conflicts.value.push({key:'requirement',label:'课程要求（状态、内容与依据）',original:pending?.original??describeRequirement(before),latest:describeRequirement(saved),draft:describeRequirement(local),latestValue:saved,draftValue:local,choice:''});
    }
    originalRequirement.value=copy(saved);
  }
}
function chooseConflict(item:Conflict,choice:'latest'|'draft'){
  const value=choice==='latest'?item.latestValue:item.draftValue;
  if(item.key==='requirement')requirement.value=copy(value as RequirementInput);
  else profile.value[item.key]=value as string;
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
function open(id:string){if(!draftGuard.canDiscard())return;clearEditors();selected.value=id;tab.value='总览';error.value='';message.value=''}
function startProfile(isNew=false){if(!draftGuard.canDiscard())return;clearEditors();creating.value=isNew;editing.value=true;error.value='';profile.value=isNew?{name:'',term:'',teacher:'',location:'',group:''}:{...course.value!};originalProfile.value=isNew?null:copy(profile.value);profileExtra.value=!isNew&&!!(profile.value.teacher||profile.value.location||profile.value.group);draftGuard.checkpoint()}
async function saveProfile(){if(saveBlocked.value)return;const request=generation;saving.value=true;try{const data=creating.value?{...createCourse(crypto.randomUUID(),profile.value.name,profile.value.term),teacher:profile.value.teacher.trim(),location:profile.value.location.trim(),group:profile.value.group.trim()}:updateCourseProfile(course.value!,profile.value);await persistCourses(creating.value?[...courses.value,data]:courses.value.map(item=>item.id===data.id?data:item));if(request!==generation)return;selected.value=data.id;clearEditors();term.value='全部学期';message.value=props.integrated?'课程档案已保存在当前身份的本机资料库。':'样例已更新；刷新页面将恢复初始内容。';error.value=''}catch(e){if(request===generation)showError(e,'validation')}finally{saving.value=false}}
function startRequirement(id:string){if(!draftGuard.canDiscard())return;clearEditors();const item=course.value!.requirements.find(r=>r.id===id)!;requirement.value={state:item.state,value:item.value,source:item.source};originalRequirement.value=copy(requirement.value);requirementMode.value='quick';editingRequirement.value=id;error.value='';message.value='';draftGuard.checkpoint()}
async function saveRequirement(){if(saveBlocked.value)return;const request=generation;saving.value=true;try{const before=course.value!;const updated=updateRequirement(before,editingRequirement.value,requirement.value);if(updated!==before)await persistCourses(courses.value.map(item=>item.id===updated.id?updated:item));else await checkUnchangedRevision();if(request!==generation)return;editingRequirement.value='';conflicts.value=[];originalRequirement.value=null;draftGuard.checkpoint({...draftInput(),custom:''});error.value='';message.value=updated===before?'内容未改变，未新增历史记录。':props.integrated?'要求及旧值历史已一同保存在本机。':'本次人工修改和原记录已分别保留在样例历史中。'}catch(e){if(request===generation)showError(e,'validation')}finally{saving.value=false}}
async function addCustom(){if(saveBlocked.value)return;const label=custom.value.trim();if(!label){errorKind.value='validation';error.value='请填写自定义字段名称。';return}if(course.value!.requirements.some(item=>item.label===label)){errorKind.value='validation';error.value='本课程已有同名要求。';return}const request=generation;saving.value=true;try{const updated={...course.value!,requirements:[...course.value!.requirements,{id:crypto.randomUUID(),label,state:'未记录' as RequirementState,value:'',source:'',history:[]}]};await persistCourses(courses.value.map(item=>item.id===updated.id?updated:item));if(request===generation){custom.value='';error.value=''}}catch(e){if(request===generation)showError(e,'validation')}finally{saving.value=false}}
</script>

<template>
  <div ref="pageRoot" class="page courses-preview" tabindex="-1" aria-label="我的课程">
    <AppHeader title="我的课程" subtitle="按学期整理课程，让每条要求都有依据。" :back-to="integrated?'/home':undefined" back-label="← 返回工作台" />
    <aside class="notice storage-note" aria-label="本机课程与隐私">
      <template v-if="integrated"><strong>{{account?.signedIn?'当前账户的本机课程':'本机体验课程，与登录账户隔离'}}</strong><p>课程保存在当前身份的本机空间，不会自动上传或合并。<template v-if="account?.signedIn">退出登录会清除该账户的本机课程。</template><template v-else>当前为访客本机空间；登录后使用独立账户空间，访客课程不会自动迁移。</template></p><p>可到个人画像导出备份留存；含课程档案的备份目前不能导入恢复。</p></template>
      <template v-else><strong>课程交互样例 · 合成数据</strong><p>仅在本页内存中生效，刷新后重置；不会读取或保存账户、任务及资料。</p></template>
    </aside>
    <SettingsDisclosure label="功能限制与备份预览">
      <p>依据文字为用户记录，教师原文仍待核对。课程任务、时间和排程尚未关联；课程资料以对应分区的实际接入状态为准。</p>
      <p>删除与恢复仅提供只读预览，不执行删除、恢复或自动合并。备份不包含服务端文件原件。</p>
      <CourseRestorePreview v-if="restoreCurrent" :current="restoreCurrent" :sample="!integrated" :unavailable="loading||saving||changedElsewhere" />
    </SettingsDisclosure>
    <div v-if="integrated" class="refresh-row"><button class="text-button" :disabled="loading||saving" @click="reload(true)">读取最新记录，保留草稿</button></div>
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
        <SectionHeader title="课程档案"><template #action><button class="button button--primary button--small" @click="startProfile(true)">{{integrated?'新增课程':'新增课程样例'}}</button></template></SectionHeader>
        <label class="term-filter">筛选学期<select v-model="term" aria-label="筛选学期"><option>全部学期</option><option v-if="term!=='全部学期'&&!terms.includes(term)">{{term}}</option><option v-for="value in terms" :key="value">{{value}}</option></select></label>
        <AppState v-if="!loading&&!error&&!courses.length" title="尚未记录课程" description="可以新增课程档案，逐项记录课程要求。" />
        <AppState v-else-if="!loading&&!error&&!visible.length" kind="search" title="当前学期没有匹配课程" :description="'其他学期仍有 '+courses.length+' 门课程，筛选条件已保留。'"><button class="button button--secondary" @click="term='全部学期'">查看全部学期</button></AppState>
        <div v-if="!loading&&!error" class="course-list"><button v-for="item in visible" :key="item.id" class="panel course-card" @click="open(item.id)"><span class="term">{{item.term}}</span><h2>{{item.name}}</h2><p>{{item.teacher||'教师待记录'}} · {{item.location||'地点待记录'}}</p><span>查看课程详情 →</span></button></div>
      </template>
      <template v-else>
        <div class="actions"><button class="button button--secondary button--small" @click="open('')">返回课程列表</button><button class="button button--secondary button--small" @click="startProfile()">编辑档案</button></div>
        <section class="panel course-identity"><span class="term">{{course.term}}</span><h2>{{course.name}}</h2><p>{{course.teacher||'教师待记录'}} · {{course.location||'地点待记录'}}</p></section>
        <nav class="course-tabs" aria-label="课程详情分区"><button v-for="value in ['总览','课程要求','任务','资料']" :key="value" :aria-pressed="tab===value" @click="changeTab(value)">{{value}}</button></nav>
        <template v-if="tab==='总览'">
          <section class="panel"><SectionHeader title="课程总览" /><p class="notice notice--warning">{{pendingCount}} 项要求待记录或核对。<button class="text-button" @click="changeTab('课程要求')">核对课程要求</button></p><p>已确认 {{course.requirements.filter(r=>r.state==='已确认').length}} 项要求。</p><p class="source">档案依据：{{integrated?'本机用户填写，教师原文尚未核验。':'合成样例／本次用户输入。'}}</p><h3>小组与分工</h3><p>{{course.group||'尚未记录小组信息'}}</p><h3>上课时间</h3><p>课程时间规则待与课表模块接入，当前不生成或修改排程占用。</p>
            <SettingsDisclosure v-if="course.profileHistory.length" :label="'档案修改历史（'+course.profileHistory.length+'）'"><p>按修改顺序保留旧值，{{integrated?'随课程档案保存在本机。':'仅本页内存生效。'}}</p><ol><li v-for="(entry,index) in course.profileHistory" :key="index"><p>{{entry.term}} · {{entry.name}}</p><p>教师：{{entry.teacher||'未记录'}}；地点：{{entry.location||'未记录'}}</p><p>小组与分工：{{entry.group||'未记录'}}</p></li></ol></SettingsDisclosure>
          </section>
          <section class="panel import-context" aria-label="课程导入上下文"><SectionHeader title="从通知继续办理" /><p>当前课程：{{course.term}} · {{course.name}}</p><p>统一导入需逐项核对课程归属，多门课程与普通事务分别确认，不会自动归入本课程。</p><p class="source">当前统一导入页尚不接收课程上下文；请自行留存上方课程信息。归属执行与服务端权限校验仍待接通。</p><RouterLink v-if="integrated" class="button button--secondary" to="/imports/new">进入统一导入</RouterLink></section>
          <CourseDeletePreview :course="course" :owner="owner" :revision="workspace?.revision??0" :unavailable="loading||saving||changedElsewhere" :sample="!integrated" />
        </template>
        <section v-else-if="tab==='课程要求'" class="requirements">
          <SectionHeader title="课程要求" :description="pendingCount+' 项待记录或核对，优先显示。'" />
          <article v-for="item in orderedRequirements" :key="item.id" class="panel requirement-card"><div class="actions"><h2>{{item.label}}</h2><span class="state" :class="{'state--pending':item.state==='未记录'||item.state==='待核对'}">{{item.state}}</span></div>
            <template v-if="editingRequirement!==item.id"><p>{{item.value||(item.state==='明确无要求'?'已明确记录无此项要求':'尚无要求内容，不能据此视为无要求')}}</p><p class="source">依据：{{item.source||'暂无依据，待记录'}}</p></template>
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
            <button v-else class="button button--secondary button--small" @click="startRequirement(item.id)">{{commonRequirements.includes(item.label)?'编辑要求':'编辑自定义要求'}}</button>
            <SettingsDisclosure v-if="item.history.length" :label="'历史记录（'+item.history.length+'）'"><ol><li v-for="(entry,index) in item.history" :key="index">{{entry.state}} · {{entry.value||'无内容'}}<p>依据：{{entry.source||'未记录'}}</p></li></ol></SettingsDisclosure>
          </article>
          <form class="panel form-card editor" @submit.prevent="addCustom"><label>本课程自定义字段<input v-model="custom" maxlength="60" placeholder="例如：课堂展示"></label><button class="button button--secondary" type="submit" :disabled="saveBlocked">添加字段</button></form>
        </section>
        <template v-else-if="tab==='资料'"><UnavailableFeatureCard v-if="integrated&&!materialClient&&!materialReader" title="课程资料尚未接通" description="正式课程页尚未连接课程资料服务，当前未查询资料，不能视为没有资料。" /><CourseMaterialsPanel v-else class="panel" :owner-id="integrated?owner:sampleMaterialOwner" :course-id="course.id" :revision="workspace?.revision??0" :enabled="!integrated||!!account?.signedIn" :unavailable="loading||saving||changedElsewhere" :reader="materialReader" :client="integrated?materialClient:sampleMaterialClient" /></template>
        <UnavailableFeatureCard v-else title="课程任务尚未接通" description="课程任务待接入已有 Task 能力，当前未查询任务，不能视为没有任务。课程时间与排程关联仍待接通。" />
      </template>
    </fieldset>
  </div>
</template>

<style scoped>
.courses-preview{overflow-wrap:anywhere}.course-content{border:0;padding:0;margin:0;min-width:0}.course-content:disabled{opacity:.7}.courses-preview p{line-height:1.65;margin:8px 0}.courses-preview h2{font-size:var(--text-card)}.courses-preview h3{font-size:15px;margin-top:16px}.courses-preview h4{margin:12px 0 4px}.panel{background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--radius-card);padding:var(--space-4);min-width:0}.storage-note{margin:14px 0}.refresh-row{display:flex;justify-content:flex-end;margin:8px 0}.refresh-row button{font-size:12px;min-height:40px}.source{font-size:12px;color:var(--color-text-secondary)}.course-list,.requirements{display:grid;gap:12px;margin:16px 0}.course-card{text-align:left;color:inherit;cursor:pointer;font:inherit}.course-card h2,.course-identity h2{font-size:20px;margin-top:10px}.course-card>span:last-child{color:var(--color-primary);font-size:12px}.course-card:hover{border-color:var(--color-primary)}.term,.state{display:inline-block;font-size:12px;padding:4px 8px;border-radius:var(--radius-sm);color:var(--color-primary-strong);background:var(--color-primary-soft)}.state--pending{background:var(--color-warning-soft);color:#805917}.actions{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin:12px 0}.course-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:16px 0}.course-tabs button,.edit-modes button{min-height:44px;padding:10px 4px;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-surface);color:var(--color-text-primary);font:inherit}.course-tabs button[aria-pressed=true],.edit-modes button[aria-pressed=true]{background:var(--color-primary-strong);color:white}.editor{display:grid;gap:14px}.editor label,.term-filter{display:grid;gap:4px;min-width:0}.term-filter{margin-top:14px}.editor input,.editor textarea,.editor select,.term-filter select{width:100%;min-width:0;box-sizing:border-box;font-size:16px}.editor textarea{min-height:90px;resize:vertical}.editor textarea.full-text{min-height:180px}.edit-modes{display:flex;flex-wrap:wrap;gap:8px}.edit-modes button{padding:10px 14px}.change-preview,.conflict-item{padding:12px;background:var(--color-surface-secondary);border-radius:var(--radius-sm);min-width:0}.conflict-panel,.conflict-item,.import-context{margin-top:14px}.preserve-lines,.requirement-card>p{white-space:pre-wrap}.courses-preview .button{white-space:normal;max-width:100%}.conflict-item button[aria-pressed=true]{border-color:var(--color-primary);background:var(--color-primary-soft)}.courses-preview li{padding:8px 0;border-bottom:1px solid var(--color-border)}.courses-preview ol{padding-left:22px}.courses-preview summary{cursor:pointer;min-height:40px;padding:8px 0}@media(max-width:359px){.course-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
