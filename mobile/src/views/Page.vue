<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,ref,watch} from 'vue';
import {RouterLink,useRoute,useRouter} from 'vue-router';
import {ApiError,api,getSessionGeneration} from '../core/http';
import {useAccountStore} from '../stores/account';
import {useCasesStore} from '../features/cases/store';
import AppHeader from '../components/AppHeader.vue';
import AppState from '../components/AppState.vue';
import StatusBadge from '../components/StatusBadge.vue';
import TaskTimeline from '../components/TaskTimeline.vue';
import EvidenceBottomSheet from '../components/EvidenceBottomSheet.vue';
import {demoPlan} from '../demo/plan';
import {updateTaskReminders} from '../core/native/reminders';

const route=useRoute(),router=useRouter(),account=useAccountStore(),cases=useCasesStore();
const caseTitle=ref(''),category=ref('other');
const busy=ref(false),message=ref(''),error=ref('');
const profile=ref<any>({student_type:'undergraduate',enrollment_year:2024,college:'',major:'',rank_percent:null,team_size:null,graduation_year:null});
const title=computed(()=>caseId.value?'事项详情':String(route.meta.title||'有绪 CampusWeave'));
const caseId=computed(()=>String(route.params.id||''));
const caseTabs=computed(()=>caseId.value?[['概览',`/cases/${caseId.value}`],['规则',`/cases/${caseId.value}/rules`],['材料',`/cases/${caseId.value}/materials`],['流程',`/cases/${caseId.value}/flow`],['来源',`/cases/${caseId.value}/sources`]]:[]);
function fail(e:any){error.value=e?.message||'操作失败，请重试'}
function analysisModeLabel(mode:string){return mode==='llm'?'AI 辅助分析':mode==='local_fallback'?'AI 调用失败，已回退本地规则':'本地规则分析（未调用 AI）'}
const selected=ref<any>(null),resources=ref<any>(null),plan=ref<any>(null),evidence=ref<any>(null);
const phase=ref('idle'),readError=ref(''),readStatus=ref(0),taskBusy=ref(false);
const createState=ref('idle'),createdId=ref('');
let generation=0,alive=true;
const currentOwner=()=>`${account.user?.id||'offline'}:${getSessionGeneration()}`;
const locked=computed(()=>['submitting','unknown_result','created','created_navigation_failed'].includes(createState.value));
function sizeLabel(value:number){if(!Number.isFinite(value)||value<0)return '大小未知';return value<1024?`${value} B`:value<1048576?`${(value/1024).toFixed(1)} KB`:`${(value/1048576).toFixed(1)} MB`}
function materialState(state:string){return ({missing:'待准备',ready:'已准备',done:'已完成',unknown:'待核对',UNKNOWN:'待核对'} as Record<string,string>)[state]||`${state||'UNKNOWN'}（待核对）`}
async function load(){
  const version=++generation,id=caseId.value,path=route.fullPath,owner=currentOwner();
  const current=()=>alive&&version===generation&&owner===currentOwner()&&path===route.fullPath;
  error.value='';message.value='';evidence.value=null;selected.value=null;resources.value=null;plan.value=null;readError.value='';readStatus.value=0;
  if(!id||!route.path.startsWith('/cases/'))return;
  phase.value='loading';
  await nextTick();if(!current())return;
  try{
    const item=await cases.loadOne(id);if(!current())return;
    if(!item)throw Error('事项未能读取');selected.value={...item};
    const data=await cases.loadResources(id);if(!current())return;
    if(!data)throw Error('事项资料未能读取');resources.value=data;
    if(route.path.endsWith('/flow')){
      let result;
      if(id.startsWith('demo-')){
        const bundle=id==='demo-assessment'?await cases.ensureDemo():await cases.publicBundle(id);
        const saved=JSON.parse(localStorage.getItem(id==='demo-assessment'?'zhishi-demo-tasks':'zhishi-public-demo-tasks')||(id==='demo-assessment'?'[]':'{}'));
        const states=Array.isArray(saved)?Object.fromEntries(saved.map((t:any)=>[t.id,t.status])):saved;
        result=demoPlan(bundle.tasks.nodes.map((t:any)=>({...t,status:states[t.id]||t.status})),bundle.tasks.edges);
      }else result=await api(`/api/v1/cases/${encodeURIComponent(id)}/plan`);
      if(!current())return;plan.value=result;
    }
    phase.value='ready';
  }catch(e:any){if(current()){phase.value='error';readError.value=e?.message||'读取失败';readStatus.value=e?.status||0}}
}
watch(()=>[route.fullPath,account.user?.id],()=>{createState.value='idle';createdId.value='';caseTitle.value='';category.value='other';load()},{immediate:true});
onBeforeUnmount(()=>{alive=false;++generation});
async function navigateCreated(){
  const owner=currentOwner(),version=generation,id=createdId.value;
  try{const failure=await router.push('/cases/'+encodeURIComponent(id));if(failure)throw Error('页面跳转未完成')}
  catch(e:any){if(alive&&owner===currentOwner()&&version===generation){createState.value='created_navigation_failed';error.value='事项已创建，页面跳转失败。请重新打开已创建事项，不要重复创建。'}}
}
async function createCase(){
  if(locked.value||!account.signedIn)return;
  const name=caseTitle.value.trim();if(!name||name.length>300){error.value='请输入 1～300 字符的事项名称';return}
  const owner=currentOwner(),version=generation;createState.value='submitting';error.value='';
  const current=()=>alive&&version===generation&&owner===currentOwner()&&route.path==='/cases/new';
  try{
    const x=await api('/api/v1/cases',{method:'POST',body:JSON.stringify({title:name,category:category.value})},false);
    if(!current())return;
    if(!x?.id)throw Error('服务未返回事项编号');
    createdId.value=x.id;createState.value='created';await navigateCreated();
  }catch(e:any){if(current()){
    const definite=e instanceof ApiError&&!!e.status&&e.status>=400&&e.status<500&&e.status!==408;
    createState.value=definite?'definite_failure':'unknown_result';
    error.value=definite?e.message:'创建结果尚未确认。请到事项列表核对，避免重复创建。'+(e?.message||'');
  }}
}
async function setTask(id:string,status:string){
  if(taskBusy.value)return;
  const owner=currentOwner(),version=generation,caseKey=caseId.value;
  taskBusy.value=true;error.value='';
  const current=()=>alive&&version===generation&&owner===currentOwner();
  try{
    if(caseKey.startsWith('demo-')){
      const key=caseKey==='demo-assessment'?'zhishi-demo-tasks':'zhishi-public-demo-tasks';
      const saved=JSON.parse(localStorage.getItem(key)||(caseKey==='demo-assessment'?'[]':'{}'));
      if(Array.isArray(saved)){const states=plan.value.ordered_tasks.map((t:any)=>({...t,status:t.id===id?status:t.status}));localStorage.setItem(key,JSON.stringify(states))}
      else{saved[id]=status;localStorage.setItem(key,JSON.stringify(saved))}
    }else{
      await api('/api/v1/tasks/'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify({status})});
      if(!current())return;
      const notice=await updateTaskReminders(account.user!.id,id,status);if(current()&&notice)message.value=notice;
    }
    if(current())await load();
  }catch(e:any){if(current())error.value='任务状态未能确认，请重新读取后核对。'+(e?.message||'')}
  finally{taskBusy.value=false}
}
async function saveProfile(){busy.value=true;error.value='';try{const clean=Object.fromEntries(Object.entries(profile.value).filter(([,v])=>v!==''&&v!==null));if(account.signedIn)await api('/api/v1/profile',{method:'PUT',body:JSON.stringify({facts:clean})});else localStorage.setItem('zhishi-profile',JSON.stringify(clean));message.value=account.signedIn?'画像已保存并用于账户事项判断。':'本机画像已保存；当前演示事项仍使用固定演示画像。'}catch(e){fail(e)}finally{busy.value=false}}
</script>

<template>
  <div class="page page--utility">
    <AppHeader :title="title">
      <template #action>
        <button class="icon-button icon-button--plain" type="button" aria-label="返回" @click="caseId?router.push(`/cases/${caseId}`):route.path==='/cases/new'?router.push('/cases'):router.back()">←</button>
      </template>
    </AppHeader>
    <div v-if="error" class="notice notice--danger" role="alert">{{error}}</div><div v-if="message" class="notice notice--success">{{message}}</div>

    <form v-if="route.path==='/cases/new'" class="surface-card form-card" @submit.prevent="createCase"><RouterLink v-if="!account.signedIn" class="text-link" to="/auth/login">前往登录</RouterLink><label>事项名称<input :disabled="locked" v-model="caseTitle" required maxlength="300" placeholder="这是一件什么事？"></label><label>分类<select :disabled="locked" v-model="category"><option value="academic">教务</option><option value="award">奖助评优</option><option value="exam">考试</option><option value="competition">竞赛</option><option value="career">就业实习</option><option value="research">科研申报</option><option value="other">其他</option></select></label><p>创建仅保存事项名称与分类，尚未分析或生成办理计划。</p><button class="button button--primary button--block" :disabled="locked||!account.signedIn">{{createState==='submitting'?'正在创建…':account.signedIn?'创建事项':'登录后可创建真实事项'}}</button><RouterLink class="button button--secondary" to="/cases">{{locked?'前往事项列表核对':'取消'}}</RouterLink><button v-if="createdId" type="button" class="button button--secondary" @click="navigateCreated">打开已创建事项</button></form>

    <template v-else-if="route.path.startsWith('/cases/')">
      <div class="c06-detail-actions"><RouterLink class="text-link" :to="`/cases/${caseId}`">返回事项概览</RouterLink><RouterLink v-if="route.path.endsWith('/flow')" class="button button--secondary" :to="{path:'/plan',query:{case:caseId}}">前往统一执行计划</RouterLink></div><nav class="detail-tabs"><RouterLink v-for="tab in caseTabs" :key="tab[1]" :to="tab[1]">{{tab[0]}}</RouterLink></nav>
      <AppState v-if="phase==='loading'" kind="loading" title="正在读取事项资料"/>
      <AppState v-else-if="phase==='error'" :title="readStatus===401||readStatus===403?'当前账户无法读取':readStatus===501?'此能力尚未实现':'事项资料读取失败'" :description="readError"><button type="button" class="button button--secondary" @click="load">重新读取</button></AppState>
      <AppState v-else-if="phase==='ready'&&((route.path.endsWith('/conflicts')&&!Array.isArray(resources?.conflicts))||(route.path.endsWith('/materials')&&(!Array.isArray(resources?.materials)||!Array.isArray(resources?.files)))||(route.path.endsWith('/sources')&&!Array.isArray(resources?.evidence))||(route.path.endsWith('/flow')&&!Array.isArray(plan?.ordered_tasks)))" title="当前数据未提供此能力" description="接口未返回所需数据，不能作为空记录解释。"/>
      <template v-else-if="selected">
        <section class="case-detail-hero"><div class="case-detail-hero__top"><StatusBadge :value="selected.relevance"/></div><h2>{{selected.title}}</h2><p>{{selected.deadline?'截止 '+selected.deadline:'截止时间待核对'}} · {{selected.status}}</p></section>
        <section v-if="resources?.analysis" class="analysis-panel"><div class="analysis-panel__top"><div><span class="text-label">分析方式</span><h3>{{analysisModeLabel(resources.analysis.mode)}}</h3></div><span class="ai-chip">{{resources.analysis.mode==='llm'?'AI':'规则'}}</span></div><p v-if="resources.analysis.summary">{{resources.analysis.summary}}</p><div v-if="!route.path.endsWith('/questions')&&resources.analysis.questions?.length" class="analysis-notes"><b>还需要核对</b><ul><li v-for="item in resources.analysis.questions" :key="item">{{item}}</li></ul></div><div v-if="resources.analysis.review_reasons?.length" class="analysis-notes"><b>复核提示</b><ul><li v-for="item in resources.analysis.review_reasons" :key="item">{{item}}</li></ul></div></section>
        <div v-if="route.path===`/cases/${caseId}`" class="detail-grid"><section class="surface-card"><span class="text-label">当前判断</span><h3>{{selected.relevance}}</h3><p>UNKNOWN 表示证据或个人资料不足，不等于“不符合”。</p></section><section class="surface-card"><span class="text-label">下一步</span><h3>核对并执行</h3><p>查看规则、材料要求与流程；所有结论均可回到原文。</p></section></div>
        <section v-else-if="route.path.endsWith('/flow')&&plan?.ordered_tasks?.length"><fieldset :disabled="taskBusy" class="c06-tasks"><legend class="text-label">办理步骤</legend><TaskTimeline :tasks="plan.ordered_tasks" @change="setTask"/></fieldset><p v-if="taskBusy" role="status">正在更新任务状态…</p><article v-for="task in plan.ordered_tasks" :key="task.id" class="surface-card"><b>{{task.title}} · 依据</b><p>前置任务：{{task.depends_on?.join('、')||task.dependencies?.join('、')||'请结合上方任务可执行状态核对'}}</p><p v-for="id in task.evidence_ids||[]" :key="id"><button type="button" class="text-link" @click="evidence=resources?.evidence?.find((e:any)=>e.id===id)||{id,text:'此证据暂不可读取'}">EvidenceRef · {{id}}</button></p></article></section>
        <AppState v-else-if="route.path.endsWith('/flow')" title="尚未生成有证据支撑的任务"/>
        <div v-else-if="route.path.endsWith('/sources')" class="resource-list"><AppState v-if="!resources?.evidence?.length" title="尚无来源证据"/><article v-for="item in resources?.evidence||[]" :key="item.id" class="surface-card evidence-card"><span class="text-label">{{item.source_name||'来源待核对'}} · {{item.locator||'位置待核对'}}<template v-if="item.page!==null&&item.page!==undefined"> · 第 {{item.page}} 页</template></span><p class="c06-preview">{{item.text||item.quote||'原文暂不可读取'}}</p><small>EvidenceRef · {{item.id||'不可用'}}</small><button type="button" class="button button--secondary" @click="evidence=item">查看原文</button></article></div>
        <div v-else-if="route.path.endsWith('/rules')" class="resource-list"><AppState v-if="!resources?.rules?.length" title="尚无已确认规则" description="UNKNOWN 不会被当作不符合。"/><article v-for="item in resources?.rules||[]" :key="item.id" class="surface-card"><span class="text-label">规则</span><h3>{{item.label}}</h3><p>证据：{{item.evidence_ids.join('、')}}</p></article></div>
        <div v-else-if="route.path.endsWith('/materials')" class="resource-list"><h2>材料要求</h2><p>关联或上传文件不会自动改变材料要求状态；UNKNOWN 表示待核对。</p><AppState v-if="!resources?.materials?.length&&resources?.files?.length" title="暂无已记录的材料要求" description="不代表无需准备材料，请核对通知原文。"/><AppState v-if="!resources?.materials?.length&&!resources?.files?.length" title="还没有材料要求或关联文件" description="不代表无需准备材料，请核对通知原文。"/><article v-for="item in resources?.materials||[]" :key="item.id" class="surface-card"><span class="text-label">材料要求</span><h3>{{item.title}}</h3><p>{{materialState(item.state)}} · EvidenceRef {{item.evidence_ids?.join('、')||'待核对'}}</p></article><h2>已关联文件</h2><AppState v-if="!resources?.files?.length&&resources?.materials?.length" title="暂无关联文件"/><article v-for="item in resources?.files||[]" :key="item.id" class="surface-card"><span class="text-label">已关联文件</span><h3>{{item.name}}</h3><p>{{item.category}} · {{sizeLabel(item.size)}}</p><RouterLink class="text-link" :to="{path:'/vault',query:{case:caseId}}">在材料库中查看</RouterLink></article><RouterLink class="button button--secondary button--block" :to="{path:'/vault',query:{case:caseId}}">管理关联材料</RouterLink></div>
        <section v-else-if="route.path.endsWith('/questions')" class="surface-card"><h2>待补充信息</h2><AppState v-if="!resources?.analysis||!Array.isArray(resources.analysis.questions)" title="分析信息尚不可用" description="尚不能确定待核对问题，请先核对分析结果或通知原文。"/><ul v-else-if="resources.analysis.questions.length"><li v-for="(q,index) in resources.analysis.questions" :key="index">{{q}}</li></ul><AppState v-else title="暂无已记录的问题" description="没有问题记录不代表信息采集完成，UNKNOWN 仍需核对。"/></section>
        <section v-else-if="route.path.endsWith('/conflicts')" class="resource-list"><h2>冲突复核</h2><p>仅展示已有记录；暂无记录不代表已检测或无冲突。</p><AppState v-if="!resources?.conflicts?.length" title="暂无冲突记录"/><article v-for="item in resources?.conflicts||[]" :key="item.id" class="surface-card"><h3>{{item.field}}</h3><p>原始状态：{{item.state||'UNKNOWN（待核对）'}}</p><p v-for="id in [item.left_evidence_id,item.right_evidence_id]" :key="id">EvidenceRef · {{id||'不可用'}} <button type="button" class="text-link" @click="evidence=resources.evidence?.find((e:any)=>e.id===id)||{id,text:'此证据暂不可读取，请重新加载或核对来源。'}">查看原文</button></p></article></section>
        <AppState v-else title="此页面尚无可展示能力"/>
      </template>
    </template>

    <form v-else-if="route.path==='/profile'" class="surface-card form-card" @submit.prevent="saveProfile"><label>身份<select v-model="profile.student_type"><option value="undergraduate">本科生</option><option value="graduate">研究生</option><option value="teacher">教师</option><option value="other">其他</option></select></label><div class="form-grid"><label>入学年份<input v-model.number="profile.enrollment_year" type="number" min="1990" max="2100"></label><label>毕业年份<input v-model.number="profile.graduation_year" type="number" min="1990" max="2100" placeholder="可留空"></label></div><label>学院<input v-model="profile.college" placeholder="可留空"></label><label>专业<input v-model="profile.major" placeholder="可留空"></label><div class="form-grid"><label>排名百分比<input v-model.number="profile.rank_percent" type="number" min="0" max="100" placeholder="未知可留空"></label><label>团队人数<input v-model.number="profile.team_size" type="number" min="1" placeholder="未知可留空"></label></div><button class="button button--primary button--block" :disabled="busy">保存画像</button><p class="capability-note">未填写字段保持 UNKNOWN，系统不会因此判断为不符合。</p></form>

    <template v-else><AppState title="暂无可展示内容" description="请返回工作台继续使用导入、事项、计划和材料等已连接功能。"/></template>
    <EvidenceBottomSheet :open="!!evidence" :evidence="evidence" @close="evidence=null"/>
  </div>
</template>

<style scoped>
.c06-detail-actions{display:flex;flex-direction:column;align-items:stretch;gap:12px;margin-bottom:16px}.c06-detail-actions>.text-link{display:block;align-self:flex-start;padding-block:8px}.c06-detail-actions>.button{display:flex;white-space:normal;text-align:center;min-width:0}

.c06-tasks{border:0;padding:0;margin:0;min-width:0}.page--utility :is(h2,h3,p,small,li){overflow-wrap:anywhere}.page--utility{min-width:0}.form-card input,.form-card select{min-width:0;width:100%;box-sizing:border-box}.c06-preview{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.detail-tabs{overflow-x:auto}.resource-list{min-width:0}.evidence-card .button{margin-top:12px}
</style>
