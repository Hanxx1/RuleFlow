<script setup lang="ts">
import {computed,nextTick,onMounted,onUnmounted,ref,watch} from 'vue';
import {useCasesStore} from '../features/cases/store';
import {useRoute} from 'vue-router';
import AppHeader from '../components/AppHeader.vue';
import GuideLink from '../components/GuideLink.vue';
import SettingsGroup from '../components/SettingsGroup.vue';
import SettingsRow from '../components/SettingsRow.vue';
import ExperienceArchive from '../features/experience/ExperienceArchive.vue';
import {useAccountStore} from '../stores/account';
import schema from '../../../shared/profile.schema.json';
import {profilePayload} from '../services/profileFacts';
import {api,getSessionGeneration} from '../core/http';
import {emptyWorkspace,loadWorkspace,saveWorkspace,formAssertions,parseSupplement,resolvedFacts,indexedWorkspace,exportWorkspace,importWorkspace,type Assertion} from '../services/clientWorkspace';
const account=useAccountStore(),owner=computed(()=>account.user?.id||'offline');
function copy<T>(value:T):T{return JSON.parse(JSON.stringify(value))}
type Panel='overview'|'basic'|'qualification'|'edit'|'review'|'supplement'|'experience'|'interests'|'maintenance';
const data=ref(emptyWorkspace(owner.value)),error=ref(''),message=ref(''),busy=ref(false),scope=ref('');
const panel=ref<Panel>('overview'),returnPanel=ref<Panel>('overview');
const draft=ref<Record<string,any>>({}),draftScope=ref(''),draftUntil=ref('');
const supplementDraft=ref(''),interestsDraft=ref<string[]>([]),cardDraft=ref<Assertion|null>(null),selectedCardId=ref<string|null>(null);
const cases=useCasesStore(),route=useRoute();scope.value=String(route.query.case||'');const choices=computed(()=>[...new Map([...cases.items,...(cases.selected?[cases.selected]:[])].map(item=>[item.id,item])).values()]);
const properties=schema.properties as Record<string,any>;
const groups=[
  {title:'基本信息',keys:['student_type','school','college','major','class_name','enrollment_year','graduation_year']},
  {title:'学业与资格',keys:['rank_percent','moral_score','moral_bonus_items','coursework_status','fitness_status','disciplinary_status']},
  {title:'角色与其他资格',keys:['role','team_size','advisor_count','participation_count','certificate_level']},
] as const;
const labels:Record<string,string>={school:'学校',student_type:'身份',college:'学院',major:'专业',class_name:'班级',enrollment_year:'入学年份',graduation_year:'毕业年份',role:'角色',rank_percent:'排名百分比',team_size:'学生队员人数',certificate_level:'证书等级',moral_score:'德育成绩',advisor_count:'指导教师人数',participation_count:'当前赛事参赛次数',disciplinary_status:'处分记录',coursework_status:'课程合格情况',fitness_status:'体育合格情况',moral_bonus_items:'德育加分项目'};
const categories:Record<string,string>={academic:'教务',award:'奖助评优',exam:'考试',competition:'竞赛',research:'科研申报',career:'就业实习',other:'其他'};
async function saveInterests(){return runSave(async current=>{
  if(!await persist({...data.value,interests:[...interestsDraft.value]},current)||!current())return;
  message.value='关注分类已保存在本机，不覆盖硬性资格判断。'
})}
const enums:Record<string,string>={undergraduate:'本科生',graduate:'研究生',teacher:'教师',other:'其他',clear:'无记录',recorded:'有记录',passed:'合格',failed:'不合格'};
const conflicts=computed(()=>resolvedFacts(data.value,scope.value).conflicts);
const facts=computed(()=>resolvedFacts(data.value,scope.value).facts);
const today=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const needsReview=computed(()=>conflicts.value.length>0||data.value.assertions.some(a=>(!a.scope||a.scope===scope.value)&&(!a.confirmed||Boolean(a.validUntil&&a.validUntil<today()))));
const hasProfile=computed(()=>Object.keys(facts.value).length>0);
const hasSavedForm=computed(()=>Object.values(data.value.form).some(v=>v!==null&&v!==undefined&&v!==''&&(!Array.isArray(v)||v.length>0)));
const selectedCard=computed(()=>data.value.assertions.find(a=>a.id===selectedCardId.value));
const summary=computed(()=>[facts.value.student_type,facts.value.school,facts.value.major].filter(v=>v!==null&&v!==undefined&&v!=='').map(v=>enums[String(v)]||String(v)).join(' · '));
const title=computed(()=>({overview:'个人画像',basic:'基本信息',qualification:'学业与资格',edit:'编辑资料',review:'资料核对',supplement:'补充个人情况',experience:'经历档案',interests:'关注分类',maintenance:'备份与清理'} as Record<Panel,string>)[panel.value]);
function display(v:any){return v===null||v===undefined||v===''?'未填写':Array.isArray(v)?(v.length?v.join('、'):'未填写'):enums[String(v)]||String(v)}
function scopeLabel(a:Assertion){return a.scope?(choices.value.find(item=>item.id===a.scope)?.title||'指定事项，需核对'):'通用'}
function reviewStatus(a:Assertion){return !a.confirmed?'pending':a.validUntil&&a.validUntil<today()?'expired':(!a.scope||a.scope===scope.value)&&conflicts.value.includes(a.field)?'conflict':'confirmed'}
const reviewStatusLabels={conflict:'存在冲突',expired:'已过期',confirmed:'已确认',pending:'待确认'} as const;
function show(next:Panel){invalidate();error.value='';message.value='';cardDraft.value=null;selectedCardId.value=null;panel.value=next;void nextTick(()=>window.scrollTo(0,0))}
function startEdit(from:Panel='overview'){if(!ready.value)return;baseline=copy(data.value);returnPanel.value=from;draft.value=copy(data.value.form);draftScope.value=scope.value;draftUntil.value=data.value.assertions.find(a=>a.source==='form'&&a.scope===scope.value)?.validUntil||'';show('edit')}
function cancelEdit(){draft.value={};show(returnPanel.value)}
function back(){if(panel.value==='edit')cancelEdit();else show('overview')}
function openSupplement(){supplementDraft.value=data.value.supplement;show('supplement')}
function openInterests(){interestsDraft.value=[...data.value.interests];show('interests')}
const ready=ref(false);
let generation=0, session=-1;
let baseline=emptyWorkspace(owner.value);
function invalidate(){generation++;busy.value=false}
function context(){
  const id=generation, identity=owner.value, target=scope.value, token=session;
  return ()=>id===generation && identity===owner.value && target===scope.value &&
    token===getSessionGeneration();
}
async function reload(){
  invalidate();
  session=getSessionGeneration();
  const current=context();
  ready.value=false;
  panel.value='overview';
  draft.value={};cardDraft.value=null;selectedCardId.value=null;
  error.value='';message.value='';
  baseline=emptyWorkspace(owner.value);
  data.value=emptyWorkspace(owner.value);
  try{
    const loaded=await loadWorkspace(owner.value);
    if(current()){data.value=loaded;ready.value=true}
  }catch(e:any){if(current())error.value=e.message||'本机资料读取失败'}
}
onMounted(reload);
onUnmounted(invalidate);
watch([owner,()=>account.user],reload,{flush:'sync'});
watch(()=>route.query.case,v=>{scope.value=String(v||'');void reload()},{flush:'sync'});
watch(selectedCardId,invalidate,{flush:'sync'});
watch([draft,draftScope,draftUntil,supplementDraft,interestsDraft,cardDraft],()=>{
  if(busy.value)invalidate();
},{deep:true,flush:'sync'});

async function runSave(action:(current:()=>boolean)=>Promise<void>){
  if(!ready.value||busy.value)return;
  const current=context();
  if(!current()){await reload();return}
  busy.value=true;error.value='';
  try{await action(current)}
  catch(e:any){if(current())error.value=e.message||'本机资料保存失败'}
  finally{if(current())busy.value=false}
}
async function persist(next:typeof data.value,current:()=>boolean){
  const saved=await saveWorkspace(next,indexedWorkspace,current);
  if(!current())return false;
  data.value=saved;
  return true;
}
async function saveForm(){return runSave(async current=>{
  const normalized=profilePayload(draft.value).facts;
  const before=profilePayload(baseline.form).facts;
  const changed=new Set([...Object.keys(before),...Object.keys(normalized)].filter(field=>
    JSON.stringify(before[field])!==JSON.stringify(normalized[field])
  ));
  if(!changed.size){
    error.value='资料字段未修改，设置未保存。请到「资料核对」修改已有资料卡。';
    return;
  }
  const replaced=(a:Assertion)=>a.source==='form'&&a.scope===draftScope.value&&changed.has(a.field);
  const edits=Object.fromEntries(Object.entries(normalized).filter(([field])=>changed.has(field)));
  const fresh=formAssertions(edits,draftScope.value,draftUntil.value||null);
  const next=copy(baseline);
  next.history=[...next.history,{at:new Date().toISOString(),assertions:next.assertions.filter(replaced)}].slice(-500);
  next.assertions=[...next.assertions.filter(a=>!replaced(a)),...fresh];
  next.form=normalized;
  if(!await persist(next,current)||!current())return;
  scope.value=draftScope.value;
  draft.value={};
  show(returnPanel.value);
  message.value='个人画像已保存在本机，匹配将读取这份资料。'
})}
async function parse(){return runSave(async current=>{
  const rows=parseSupplement(supplementDraft.value,scope.value);
  const next=copy(data.value);
  next.supplement=supplementDraft.value;
  next.assertions=[...next.assertions.filter(a=>a.source!=='supplement'||a.confirmed),...rows];
  if(!await persist(next,current)||!current())return;
  message.value=rows.length?'补充内容已生成候选，请逐项确认。':'补充原文已保存在本机；未提取到可安全计算的字段，保留待核对。'
})}
function startCard(a:Assertion){invalidate();selectedCardId.value=a.id;cardDraft.value=copy(a)}
function cardValue(value:string){if(!cardDraft.value)return;const spec=properties[cardDraft.value.field];cardDraft.value.value=spec.type.includes('number')||spec.type.includes('integer')?(value===''?null:Number(value)):spec.type.includes('array')?value.split(/[、,，]/).map(v=>v.trim()).filter(Boolean):value;cardDraft.value.confirmed=false}
async function saveCard(confirmed:boolean){return runSave(async current=>{
  if(!cardDraft.value)return;
  const next=copy(data.value),changed=copy(cardDraft.value),old=next.assertions.find(a=>a.id===changed.id);
  if(!old)throw Error('资料卡已变化，请重新读取。');
  if(JSON.stringify(changed.value)!==JSON.stringify(old.value)){changed.source='form';
  changed.quote=`用户修改 ${labels[changed.field]||changed.field} = ${JSON.stringify(changed.value)}`}changed.validUntil=changed.validUntil||null;
  changed.confirmed=confirmed;
  next.assertions=next.assertions.map(a=>a.id===changed.id?changed:a);
  if(!await persist(next,current)||!current())return;
  cardDraft.value=null;
  message.value=confirmed?'资料卡已确认；冲突资料仍按未知处理。':'修改已保存为待确认。'
})}
async function remove(id:string){if(!window.confirm('删除这张本机资料卡？'))return;return runSave(async current=>{
  const next=copy(data.value);
  next.assertions=next.assertions.filter(a=>a.id!==id);
  if(!await persist(next,current)||!current())return;
  cardDraft.value=null;
  message.value='资料卡已删除。'
})}
async function migrate(){return runSave(async current=>{
  const imported=await api('/api/v1/profile');
  if(!current())return;
  const next=copy(data.value);
  next.form=imported;
  next.assertions.push(...formAssertions(profilePayload(imported).facts).map(a=>({...a,confirmed:false})));
  if(!await persist(next,current)||!current())return;
  message.value='原账户资料已复制到本机，请核对；后续不自动上传画像。'
})}
function backup(){const blob=new Blob([exportWorkspace(data.value)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='zhishi-private-backup.json';link.click();URL.revokeObjectURL(url)}
async function restore(event:Event){const file=(event.target as HTMLInputElement).files?.[0];if(!file)return;const identity=owner.value;(event.target as HTMLInputElement).value='';return runSave(async current=>{
  const raw=await file.text();
  if(!current())return;
  const restored=await importWorkspace(raw,identity,indexedWorkspace,current);
  if(current()){data.value=restored;
  message.value='本机资料已恢复。'}
})}
async function erase(){if(!window.confirm('删除当前身份在本机的画像、补充说明、课表和课程档案？此操作不会删除服务器事项。'))return;const identity=owner.value;return runSave(async current=>{
  await indexedWorkspace.remove(identity);
  if(!current())return;
  data.value=emptyWorkspace(identity);
  show('overview');
  message.value='本机资料已删除。';
  window.dispatchEvent(new CustomEvent('zhishi-client-changed',{detail:{owner:identity}}))
})}
</script>
<template>
<div class="page page--utility page--profile">
  <AppHeader :title="title">
    <template v-if="panel!=='overview'" #leading><button type="button" class="icon-button icon-button--plain" aria-label="返回个人画像" @click="back">←</button></template>
    <template v-if="panel==='overview'" #action><GuideLink topic="profile" label="使用说明"/></template>
    <template v-else-if="panel==='basic'||panel==='qualification'" #action><button type="button" class="text-button" @click="startEdit(panel)">编辑</button></template>
  </AppHeader>
  <p v-if="error" class="notice notice--danger" role="alert">{{error}}</p>
  <p v-if="message" class="notice notice--success" role="status">{{message}}</p>

  <template v-if="!ready">
    <button v-if="error" type="button" class="button button--secondary" @click="reload">重新读取本机资料</button>
    <p v-else role="status">正在读取本机资料…</p>
  </template>
  <template v-else-if="panel==='overview'">
    <section class="profile-hero" aria-label="资料摘要">
      <div class="profile-avatar" aria-hidden="true">人</div>
      <div class="profile-hero__copy"><h2>{{hasProfile?(facts.student_type?display(facts.student_type):'个人资料'):hasSavedForm?(needsReview?'资料待核对':'当前范围暂无可用资料'):'完善你的个人资料'}}</h2><p>{{hasProfile?summary:hasSavedForm?'请核对资料状态和适用范围':'用于资格判断与智能填表'}}</p><small>当前设备 · {{account.signedIn?'登录账户资料':'访客资料'}}</small></div>
      <button type="button" class="button button--primary button--block" @click="startEdit()">{{hasProfile||hasSavedForm?'编辑资料':'填写基本资料'}}</button>
    </section>
    <p class="profile-intro">本机保存；{{account.signedIn?'当前账户与访客资料分开。':'登录账户会使用独立资料。'}}</p>
    <p v-if="needsReview" class="notice notice--warning">有资料需要核对，冲突或过期资料不会当作确定事实。 <button type="button" class="text-button" @click="show('review')">查看资料核对</button></p>
    <SettingsGroup title="我的资料">
      <SettingsRow label="基本信息" description="身份、学校、学院、专业等" icon="/assets/icons/features/icon_个人画像.svg" action @activate="show('basic')"/>
      <SettingsRow label="学业与资格" description="成绩、排名、角色及资格资料" icon="/assets/icons/features/icon_courses.svg" action @activate="show('qualification')"/>
      <SettingsRow label="资料核对" :description="needsReview?'有资料需要核对':'查看已确认与待确认资料'" icon="/assets/icons/status/icon_info.svg" action @activate="show('review')"/>
      <SettingsRow label="补充个人情况" description="从文字说明中提取待核对资料" icon="/assets/icons/features/icon_我的事项.svg" action @activate="openSupplement"/>
      <SettingsRow v-if="account.signedIn" label="经历档案" description="查看、维护与确认本机经历" icon="/assets/icons/features/icon_个人画像.svg" action @activate="show('experience')"/>
    </SettingsGroup>
    <SettingsGroup title="偏好与管理">
      <SettingsRow label="关注分类" description="调整推荐偏好" icon="/assets/icons/features/icon_知识库.svg" action @activate="openInterests"/>
      <SettingsRow label="管理课表" description="查看本机课表" icon="/assets/icons/actions/icon_calendar.svg" to="/timetable"/>
      <SettingsRow label="备份与清理" description="导出、恢复与删除本机资料" icon="/assets/icons/features/icon_账户设置.svg" action @activate="show('maintenance')"/>
    </SettingsGroup>
  </template>

  <template v-else-if="panel==='basic'||panel==='qualification'">
    <p class="profile-intro">查看已保存资料。未填写的项目不会参与资格判断；资料是否有效请到资料核对中确认。</p>
    <section v-for="group in groups.filter((_,index)=>panel==='basic'?index===0:index>0)" :key="group.title" class="surface-card profile-read">
      <h2>{{group.title}}</h2><dl><div v-for="key in group.keys" :key="key" class="profile-read__row"><dt>{{labels[key]}}</dt><dd v-if="conflicts.includes(key)"><button type="button" class="text-button profile-read__conflict" @click="show('review')">存在冲突，去核对</button></dd><dd v-else>{{display(facts[key])}}</dd></div></dl>
    </section>
    <button type="button" class="button button--secondary button--block" @click="startEdit(panel)">编辑资料</button>
  </template>

  <form v-else-if="panel==='edit'" class="profile-editor" @submit.prevent="saveForm">
    <p class="profile-intro">按实际情况填写。保存后更新这份个人资料；未修改的内容会保留。</p>
    <section v-for="group in groups" :key="group.title" class="surface-card form-card"><h2>{{group.title}}</h2>
      <label v-for="key in group.keys" :key="key">{{labels[key]}}
        <select v-if="properties[key].enum" v-model="draft[key]" :aria-label="labels[key]"><option :value="null">待补充</option><option v-for="value in properties[key].enum.filter((v:any)=>v!==null)" :key="value" :value="value">{{enums[value]||value}}</option></select>
        <input v-else-if="properties[key].type.includes('array')" :value="Array.isArray(draft[key])?draft[key].join('、'):''" :aria-label="labels[key]" placeholder="用顿号分隔" @input="draft[key]=($event.target as HTMLInputElement).value.split(/[、,，]/).map(v=>v.trim()).filter(Boolean)">
        <input v-else-if="properties[key].type.includes('number')||properties[key].type.includes('integer')" v-model.number="draft[key]" type="number" :aria-label="labels[key]" :min="properties[key].minimum" :max="properties[key].maximum" :step="properties[key].type.includes('integer')?1:'any'">
        <input v-else v-model="draft[key]" :aria-label="labels[key]" :maxlength="properties[key].maxLength||3000">
      </label>
    </section>
    <section class="surface-card form-card"><h2>资料使用设置</h2><p class="profile-intro">适用范围和有效期仅用于本次新增或修改的资料卡。要单独调整已有资料卡，请到「资料核对」。</p><label>资料适用范围<select v-model="draftScope" aria-label="资料适用范围"><option value="">通用资料</option><option v-for="item in choices" :key="item.id" :value="item.id">{{item.title}}</option><option v-if="draftScope&&!choices.some(item=>item.id===draftScope)" :value="draftScope">当前指定事项</option></select></label><label>资料有效至（选填）<input v-model="draftUntil" type="date"></label></section>
    <div class="profile-actions"><button type="submit" class="button button--primary button--block" :disabled="busy">{{busy?'保存中…':'保存画像'}}</button><button type="button" class="button button--secondary button--block" :disabled="busy" @click="cancelEdit">取消</button></div>
  </form>

  <template v-else-if="panel==='review'">
    <p class="profile-intro">核对来源、适用事项与有效期。冲突字段暂按未知处理。</p>
    <p v-if="conflicts.length" class="notice notice--danger">存在冲突：{{conflicts.map(k=>labels[k]||k).join('、')}}。相关字段暂按未知处理。</p>
    <section v-if="selectedCard&&!cardDraft" class="surface-card fact-detail" aria-label="资料详情">
      <div class="fact-detail__head"><h2>{{labels[selectedCard.field]||selectedCard.field}}</h2><button type="button" class="text-button" @click="selectedCardId=null">收起</button></div>
      <p class="fact-value">{{display(selectedCard.value)}}</p>
      <p class="fact-detail__state" :class="'profile-review__status--'+reviewStatus(selectedCard)">{{reviewStatusLabels[reviewStatus(selectedCard)]}}</p>
      <blockquote>{{selectedCard.quote}}</blockquote>
      <small>来源：{{selectedCard.source==='form'?'用户表单':'用户补充'}} · {{scopeLabel(selectedCard)}} · {{selectedCard.validUntil||'未声明有效期'}}</small>
      <div class="button-row"><button type="button" class="button button--secondary button--small" @click="startCard(selectedCard)">编辑与核对</button><button type="button" class="button button--secondary button--small" @click="remove(selectedCard.id)">删除资料卡</button></div>
    </section>
    <section v-if="cardDraft" class="surface-card form-card" aria-label="资料卡编辑"><h2>核对资料卡</h2>
      <label>资料值<select v-if="properties[cardDraft.field]?.enum" :value="cardDraft.value" @change="cardValue(($event.target as HTMLSelectElement).value)"><option v-for="value in properties[cardDraft.field].enum.filter((v:any)=>v!==null)" :key="value" :value="value">{{enums[value]||value}}</option></select><input v-else :value="Array.isArray(cardDraft.value)?cardDraft.value.join('、'):cardDraft.value" @input="cardValue(($event.target as HTMLInputElement).value)"></label>
      <label>资料卡有效至<input v-model="cardDraft.validUntil" type="date" @change="cardDraft.confirmed=false"></label><label>资料卡适用事项<input v-model="cardDraft.scope" @input="cardDraft.confirmed=false"></label>
      <blockquote>{{cardDraft.quote}}</blockquote><div class="button-row"><button type="button" class="button button--primary" :disabled="busy" @click="saveCard(true)">确认资料</button><button type="button" class="button button--secondary" :disabled="busy" @click="saveCard(false)">保存待确认</button><button type="button" class="button button--secondary" @click="invalidate();cardDraft=null">取消</button></div>
    </section>
    <section v-for="bucket in [{title:'需要核对',items:data.assertions.filter(a=>reviewStatus(a)!=='confirmed')},{title:'已确认资料',items:data.assertions.filter(a=>reviewStatus(a)==='confirmed')}]" :key="bucket.title" class="profile-review">
      <h2>{{bucket.title}}</h2><p v-if="!bucket.items.length" class="profile-intro">暂无资料卡。</p>
      <div v-if="bucket.items.length" class="profile-review__list">
        <button v-for="a in bucket.items" :key="a.id" type="button" class="profile-review__row" @click="selectedCardId=a.id;cardDraft=null">
          <span class="profile-review__copy"><strong>{{labels[a.field]||a.field}}</strong><small>{{display(a.value)}} · {{a.source==='form'?'用户表单':'用户补充'}}</small></span>
          <span class="profile-review__status" :class="'profile-review__status--'+reviewStatus(a)">{{reviewStatusLabels[reviewStatus(a)]}}</span><span aria-hidden="true">›</span>
        </button>
      </div>
    </section>

  </template>

  <section v-else-if="panel==='supplement'" class="surface-card form-card"><h2>补充个人情况</h2><label>其他个人情况<textarea v-model="supplementDraft" maxlength="10000" rows="5" placeholder="按实际情况填写"></textarea></label><p>提取后会生成待核对资料，确认前不会参与判断。原文保存在本机。</p><button type="button" class="button button--primary" :disabled="busy" @click="parse">保存并提取待核对资料</button><button type="button" class="button button--secondary" @click="show('overview')">取消</button><button v-if="data.assertions.some(a=>a.source==='supplement'&&!a.confirmed)" type="button" class="text-button" @click="show('review')">核对提取结果</button></section>
  <ExperienceArchive v-else-if="panel==='experience'&&account.signedIn"/>
  <section v-else-if="panel==='interests'" class="surface-card profile-interests"><h2>关注分类</h2><p>用于推荐内容，不改变资格判断。</p><div class="profile-interest-grid"><label v-for="(label,key) in categories" :key="key"><input v-model="interestsDraft" type="checkbox" :value="key"><span>{{label}}</span></label></div><button type="button" class="button button--primary" @click="saveInterests">保存关注分类</button><button type="button" class="button button--secondary" @click="show('overview')">取消</button></section>
  <section v-else-if="panel==='maintenance'" class="surface-card profile-maintenance"><h2>备份与清理</h2><p>备份含个人资料、课表和课程档案，不含经历档案，请自行保管。退出登录会清理该账户的本机资料。课程恢复预览尚未开放，含课程档案的备份暂不能恢复，已有课程档案时也不能直接覆盖恢复。</p><button type="button" class="button button--secondary" @click="backup">导出本机备份</button><label>恢复本账户备份<input type="file" accept="application/json" @change="restore"></label><button v-if="account.signedIn" type="button" class="button button--secondary" @click="migrate">复制原账户画像到本机</button><button type="button" class="button button--danger" @click="erase">删除本机资料</button><details><summary>资料历史（最近500次）</summary><details v-for="(row,index) in data.history" :key="index"><summary>{{row.at}} · {{row.assertions?.length||0}} 条旧资料</summary><p v-for="a in row.assertions||[]" :key="a.id">{{labels[a.field]||a.field}}：{{display(a.value)}} · {{a.quote}}</p></details></details></section>
</div>
</template><style scoped>
.page--profile>*+*{margin-top:var(--space-3)}
.page--profile :deep(.app-header){margin-bottom:0}
.page--profile :deep(.app-header__action .guide-context-link){min-height:40px;margin:0;padding:6px 2px;border:0;background:transparent;font-size:12px;font-weight:700;white-space:nowrap}
.page--profile :deep(.app-header__action .guide-context-link img){width:16px;height:16px}
.page--profile :deep(.app-header__action .guide-context-link>span:first-of-type){flex:none}
.profile-intro{padding:0 2px;font-size:12px;line-height:1.6;color:var(--color-text-secondary)}
.profile-hero{display:grid;grid-template-columns:48px minmax(0,1fr);gap:12px;padding:var(--space-5);border-radius:var(--radius-card);background:var(--color-primary-soft)}
.profile-avatar{display:grid;place-items:center;width:48px;height:48px;border-radius:15px;background:var(--color-surface);color:var(--color-primary-strong);font-size:22px;font-weight:800}
.profile-hero__copy{min-width:0}.profile-hero h2{font-size:var(--text-card)}.profile-hero p{margin:3px 0}.profile-hero small{color:var(--color-text-secondary)}.profile-hero .button{grid-column:1/-1}
.profile-read h2,.profile-review h2{margin-bottom:var(--space-3)}.profile-read dl{margin:0}.profile-read__row{display:flex;justify-content:space-between;gap:16px;padding:13px 0;border-bottom:1px solid var(--color-border)}.profile-read__row:last-child{border:0}.profile-read dt{font-weight:700}.profile-read dd{margin:0;text-align:right;overflow-wrap:anywhere;color:var(--color-text-secondary)}
.profile-read__conflict{color:var(--color-danger);font-size:13px;font-weight:700}
.profile-editor,.profile-review{display:grid;gap:var(--space-3)}.profile-actions{display:grid;gap:var(--space-2)}.fact-card+.fact-card{margin-top:var(--space-3)}.fact-card h3{font-size:var(--text-card)}.fact-value{font-weight:700}.fact-card blockquote{margin:8px 0;overflow-wrap:anywhere}.fact-card small{display:block;overflow-wrap:anywhere;color:var(--color-text-secondary)}.fact-card .button-row{margin-top:var(--space-3);flex-wrap:wrap}
.profile-review__list{overflow:hidden;border:1px solid var(--color-border);border-radius:var(--radius-card);background:var(--color-surface)}
.profile-review__row{display:flex;align-items:center;gap:12px;width:100%;min-height:66px;padding:10px 14px;border:0;background:transparent;color:var(--color-text-primary);font:inherit;text-align:left;cursor:pointer}
.profile-review__row+.profile-review__row{border-top:1px solid var(--color-border)}.profile-review__copy{display:grid;gap:3px;min-width:0;flex:1}.profile-review__copy strong{font-size:14px}.profile-review__copy small{overflow:hidden;color:var(--color-text-secondary);font-size:12px;text-overflow:ellipsis;white-space:nowrap}.profile-review__status{flex:none;color:var(--color-primary-strong);font-size:12px;font-weight:700}.profile-review__row:focus-visible{outline-offset:-3px}
.profile-review__status--confirmed{color:var(--color-success)}.profile-review__status--pending,.profile-review__status--expired{color:var(--color-warning)}.profile-review__status--conflict{color:var(--color-danger)}
.fact-detail__state{font-size:13px;font-weight:700}
.fact-detail__head{display:flex;align-items:center;justify-content:space-between;gap:12px}.fact-detail blockquote{margin:8px 0;overflow-wrap:anywhere}.fact-detail small{display:block;overflow-wrap:anywhere;color:var(--color-text-secondary)}.fact-detail .button-row{margin-top:var(--space-3);flex-wrap:wrap}
.profile-interest-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:var(--space-3) 0}.profile-interest-grid label{display:flex;align-items:center;gap:8px;min-width:0;min-height:42px;padding:8px 10px;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-surface-secondary);font-size:13px}.profile-interest-grid span{overflow-wrap:anywhere}
.profile-maintenance>p{margin:var(--space-3) 0}.profile-maintenance>.button,.profile-maintenance>label{display:block;margin-top:var(--space-3)}.profile-maintenance summary{cursor:pointer;color:var(--color-primary-strong);font-weight:700}.profile-maintenance details{margin-top:var(--space-3)}
.button+.button{margin-top:var(--space-2)}textarea{width:100%;box-sizing:border-box}
</style>
