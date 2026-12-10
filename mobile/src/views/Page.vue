<script setup lang="ts">
import {computed,ref,watch} from 'vue';
import {RouterLink,useRoute,useRouter} from 'vue-router';
import {api} from '../core/http';
import {useAccountStore} from '../stores/account';
import {useCasesStore} from '../features/cases/store';
import AppHeader from '../components/AppHeader.vue';
import AppState from '../components/AppState.vue';
import StatusBadge from '../components/StatusBadge.vue';
import TaskTimeline from '../components/TaskTimeline.vue';

const route=useRoute(),router=useRouter(),account=useAccountStore(),cases=useCasesStore();
const caseTitle=ref(''),category=ref('other');
const busy=ref(false),message=ref(''),error=ref('');
const profile=ref<any>({student_type:'undergraduate',enrollment_year:2024,college:'',major:'',rank_percent:null,team_size:null,graduation_year:null});
const title=computed(()=>String(route.meta.title||'有绪 CampusWeave'));
const caseId=computed(()=>String(route.params.id||''));
const caseTabs=computed(()=>caseId.value?[['概览',`/cases/${caseId.value}`],['规则',`/cases/${caseId.value}/rules`],['材料',`/cases/${caseId.value}/materials`],['流程',`/cases/${caseId.value}/flow`],['来源',`/cases/${caseId.value}/sources`]]:[]);
function fail(e:any){error.value=e?.message||'操作失败，请重试'}
function analysisModeLabel(mode:string){return mode==='llm'?'AI 辅助分析':mode==='local_fallback'?'AI 调用失败，已回退本地规则':'本地规则分析（未调用 AI）'}
async function load(){
  error.value='';message.value='';
  try{
    if(route.path==='/profile')profile.value=account.signedIn?{...profile.value,...await api('/api/v1/profile')}:{...profile.value,...JSON.parse(localStorage.getItem('zhishi-profile')||'{}')};
    if(caseId.value&&route.path.startsWith('/cases/')){await cases.loadOne(caseId.value);await cases.loadResources(caseId.value);if(route.path.endsWith('/flow'))await cases.loadPlan(caseId.value)}
  }catch(e){fail(e)}
}
watch(()=>route.fullPath,load,{immediate:true});
async function createCase(){busy.value=true;error.value='';try{const x=await cases.create(caseTitle.value,category.value);await router.push('/cases/'+x.id)}catch(e){fail(e)}finally{busy.value=false}}
async function setTask(id:string,status:string){try{await cases.setTask(id,status)}catch(e){fail(e)}}
async function saveProfile(){busy.value=true;error.value='';try{const clean=Object.fromEntries(Object.entries(profile.value).filter(([,v])=>v!==''&&v!==null));if(account.signedIn)await api('/api/v1/profile',{method:'PUT',body:JSON.stringify({facts:clean})});else localStorage.setItem('zhishi-profile',JSON.stringify(clean));message.value=account.signedIn?'画像已保存并用于账户事项判断。':'本机画像已保存；当前演示事项仍使用固定演示画像。'}catch(e){fail(e)}finally{busy.value=false}}
</script>

<template>
  <div class="page page--utility">
    <AppHeader :title="title">
      <template #action>
        <button class="icon-button icon-button--plain" type="button" aria-label="返回" @click="router.back()">←</button>
      </template>
    </AppHeader>
    <div v-if="error" class="notice notice--danger" role="alert">{{error}}</div><div v-if="message" class="notice notice--success">{{message}}</div>

    <form v-if="route.path==='/cases/new'" class="surface-card form-card" @submit.prevent="createCase"><label>事项名称<input v-model="caseTitle" required maxlength="300" placeholder="这是一件什么事？"></label><label>分类<select v-model="category"><option value="academic">教务</option><option value="award">奖助评优</option><option value="exam">考试</option><option value="competition">竞赛</option><option value="career">就业实习</option><option value="research">科研申报</option><option value="other">其他</option></select></label><button class="button button--primary button--block" :disabled="busy||!account.signedIn">{{account.signedIn?'创建事项':'登录后可创建真实事项'}}</button></form>

    <template v-else-if="route.path.startsWith('/cases/')">
      <nav class="detail-tabs"><RouterLink v-for="tab in caseTabs" :key="tab[1]" :to="tab[1]">{{tab[0]}}</RouterLink></nav>
      <AppState v-if="cases.loading" kind="loading" title="正在读取事项"/>
      <template v-else-if="cases.selected">
        <section class="case-detail-hero"><div class="case-detail-hero__top"><StatusBadge :value="cases.selected.relevance"/></div><h2>{{cases.selected.title}}</h2><p>{{cases.selected.deadline?'截止 '+cases.selected.deadline:'截止时间待核对'}} · {{cases.selected.status}}</p></section>
        <section v-if="cases.resources?.analysis" class="analysis-panel"><div class="analysis-panel__top"><div><span class="text-label">分析方式</span><h3>{{analysisModeLabel(cases.resources.analysis.mode)}}</h3></div><span class="ai-chip">{{cases.resources.analysis.mode==='llm'?'AI':'规则'}}</span></div><p v-if="cases.resources.analysis.summary">{{cases.resources.analysis.summary}}</p><div v-if="cases.resources.analysis.questions?.length" class="analysis-notes"><b>还需要核对</b><ul><li v-for="item in cases.resources.analysis.questions" :key="item">{{item}}</li></ul></div><div v-if="cases.resources.analysis.review_reasons?.length" class="analysis-notes"><b>复核提示</b><ul><li v-for="item in cases.resources.analysis.review_reasons" :key="item">{{item}}</li></ul></div></section>
        <div v-if="route.path===`/cases/${caseId}`" class="detail-grid"><section class="surface-card"><span class="text-label">当前判断</span><h3>{{cases.selected.relevance}}</h3><p>UNKNOWN 表示证据或个人资料不足，不等于“不符合”。</p></section><section class="surface-card"><span class="text-label">下一步</span><h3>核对并执行</h3><p>查看规则、材料要求与流程；所有结论均可回到原文。</p></section></div>
        <TaskTimeline v-else-if="route.path.endsWith('/flow')&&cases.plan?.ordered_tasks?.length" :tasks="cases.plan.ordered_tasks" @change="setTask"/>
        <AppState v-else-if="route.path.endsWith('/flow')" title="尚未生成有证据支撑的任务"/>
        <div v-else-if="route.path.endsWith('/sources')" class="resource-list"><AppState v-if="!cases.resources?.evidence?.length" title="尚无来源证据"/><article v-for="item in cases.resources?.evidence||[]" :key="item.id" class="surface-card evidence-card"><span class="text-label">{{item.source_name}} · {{item.locator}}</span><p>{{item.text}}</p><small>EvidenceRef · {{item.id}}</small></article></div>
        <div v-else-if="route.path.endsWith('/rules')" class="resource-list"><AppState v-if="!cases.resources?.rules?.length" title="尚无已确认规则" description="UNKNOWN 不会被当作不符合。"/><article v-for="item in cases.resources?.rules||[]" :key="item.id" class="surface-card"><span class="text-label">规则</span><h3>{{item.label}}</h3><p>证据：{{item.evidence_ids.join('、')}}</p></article></div>
        <div v-else-if="route.path.endsWith('/materials')" class="resource-list"><AppState v-if="!cases.resources?.materials?.length&&!cases.resources?.files?.length" title="还没有材料要求或关联文件"/><article v-for="item in cases.resources?.materials||[]" :key="item.id" class="surface-card"><span class="text-label">材料要求</span><h3>{{item.title}}</h3><p>{{item.state}} · EvidenceRef {{item.evidence_ids.join('、')}}</p></article><article v-for="item in cases.resources?.files||[]" :key="item.id" class="surface-card"><span class="text-label">已关联文件</span><h3>{{item.name}}</h3><p>{{item.category}} · {{item.size}} bytes</p><RouterLink class="text-link" :to="{path:'/vault',query:{case:caseId}}">在材料库中查看</RouterLink></article><RouterLink class="button button--secondary button--block" :to="{path:'/vault',query:{case:caseId}}">管理关联材料</RouterLink></div>
        <AppState v-else title="当前事项没有待处理内容" description="没有检测到需要在此页面补充或复核的信息。"/>
      </template>
    </template>

    <form v-else-if="route.path==='/profile'" class="surface-card form-card" @submit.prevent="saveProfile"><label>身份<select v-model="profile.student_type"><option value="undergraduate">本科生</option><option value="graduate">研究生</option><option value="teacher">教师</option><option value="other">其他</option></select></label><div class="form-grid"><label>入学年份<input v-model.number="profile.enrollment_year" type="number" min="1990" max="2100"></label><label>毕业年份<input v-model.number="profile.graduation_year" type="number" min="1990" max="2100" placeholder="可留空"></label></div><label>学院<input v-model="profile.college" placeholder="可留空"></label><label>专业<input v-model="profile.major" placeholder="可留空"></label><div class="form-grid"><label>排名百分比<input v-model.number="profile.rank_percent" type="number" min="0" max="100" placeholder="未知可留空"></label><label>团队人数<input v-model.number="profile.team_size" type="number" min="1" placeholder="未知可留空"></label></div><button class="button button--primary button--block" :disabled="busy">保存画像</button><p class="capability-note">未填写字段保持 UNKNOWN，系统不会因此判断为不符合。</p></form>

    <template v-else><AppState title="暂无可展示内容" description="请返回工作台继续使用导入、事项、计划和材料等已连接功能。"/></template>
  </div>
</template>
