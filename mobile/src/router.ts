import {createRouter,createWebHistory,type RouteRecordRaw} from 'vue-router';
import Page from './views/Page.vue';
import HomeView from './views/HomeView.vue';
import CasesView from './views/CasesView.vue';
import PlanView from './features/planning/PlanView.vue';
import MeView from './views/MeView.vue';

const utilityPages=[
  ['/cases/new','手动新建'],['/cases/:id/questions','补充信息'],
  ['/cases/:id/materials','材料'],['/cases/:id/flow','流程'],['/cases/:id/sources','来源'],['/cases/:id/conflicts','冲突复核'],
  ['/inbox','消息'],['/settings/notifications','通知设置'],
] as const;
const routes:RouteRecordRaw[]=[
  {path:'/',redirect:'/welcome'},
  {path:'/welcome',component:()=>import('./views/WelcomeView.vue'),meta:{title:'欢迎'}},
  {path:'/auth/login',component:()=>import('./views/AuthView.vue'),meta:{title:'登录'}},
  {path:'/auth/register',component:()=>import('./views/AuthView.vue'),meta:{title:'注册'}},
  {path:'/auth/verify',component:()=>import('./views/AuthView.vue'),meta:{title:'验证邮箱'}},
  {path:'/auth/reset',component:()=>import('./views/AuthView.vue'),meta:{title:'重置密码'}},
  {path:'/home',component:HomeView,meta:{title:'工作台'}},
  {path:'/courses',component:()=>import('./features/courses/CoursePreview.vue'),props:{integrated:true},meta:{title:'我的课程'}},
  {path:'/cases',component:CasesView,meta:{title:'我的事项'}},
  {path:'/plan/schedule',redirect:{path:'/plan',query:{tab:'schedule'}}},
  {path:'/plan',component:PlanView,meta:{title:'执行计划'}},
  {path:'/me',component:MeView,meta:{title:'我的'}},
  {path:'/demo/forms',component:()=>import('./features/formDemo/FormDemoView.vue'),meta:{title:'智能填表演示'}},
  {path:'/forms/import',component:()=>import('./features/formDemo/FormDemoView.vue'),props:{fromNotice:true},meta:{title:'按通知填写附件'}},
  {path:'/imports/:id/forms',component:()=>import('./features/formDemo/FormDemoView.vue'),props:route=>({fromNotice:true,savedBatchId:String(route.params.id)}),meta:{title:'按已保存通知填表'}},
  {path:'/guide',component:()=>import('./views/GuideView.vue'),meta:{title:'使用指南'}},
  {path:'/help',component:()=>import('./views/HelpView.vue'),meta:{title:'帮助与反馈'}},
  {path:'/about',component:()=>import('./views/AboutView.vue'),meta:{title:'关于有绪'}},
  {path:'/settings/privacy',component:()=>import('./views/PrivacyView.vue'),meta:{title:'隐私与数据保护'}},
  {path:'/profile',component:()=>import('./views/ClientProfileView.vue'),meta:{title:'个人画像'}},
  {path:'/timetable',component:()=>import('./views/TimetableView.vue'),meta:{title:'本机课表'}},
  {path:'/settings/devices',component:()=>import('./views/DevicesView.vue'),meta:{title:'登录设备'}},
  {path:'/settings/account',component:()=>import('./views/AccountSettingsView.vue'),meta:{title:'账户与安全'}},
  {path:'/vault',component:()=>import('./views/VaultView.vue'),meta:{title:'材料库'}},
  {path:'/knowledge',component:()=>import('./views/KnowledgeLibraryView.vue'),meta:{title:'知识库'}},
  // Keep old bookmarks usable after retiring the document privacy page.
  {path:'/documents/:id/privacy',redirect:{path:'/home',query:{},hash:''}},
  {path:'/imports/new',component:()=>import('./features/imports/ImportView.vue'),meta:{title:'导入通知'}},
  {path:'/imports/sources',component:()=>import('./features/imports/ImportSourcesView.vue'),meta:{title:'确认导入来源'}},
  {path:'/imports/:id/sources',component:()=>import('./features/imports/ImportSourcesView.vue'),meta:{title:'确认导入来源'}},
  {path:'/imports/:id/progress',component:()=>import('./features/imports/ImportProgressView.vue'),meta:{title:'分析进度'}},
  {path:'/imports/:id/review',component:()=>import('./features/imports/CandidateReviewView.vue'),meta:{title:'候选事项核对'}},
  {path:'/cases/:id/analysis',component:()=>import('./features/cases/AnalysisResultView.vue'),meta:{title:'解析结果'}},
  {path:'/cases/:id/relevance',component:()=>import('./views/RelevanceView.vue'),meta:{title:'相关性判断'}},
  {path:'/cases/:id/knowledge',component:()=>import('./views/KnowledgeEvidenceView.vue'),meta:{title:'规则依据'}},
  {path:'/cases/:id/rules',component:()=>import('./views/KnowledgeEvidenceView.vue'),meta:{title:'规则依据'}},
  {path:'/cases/:id/schedule',redirect:to=>({path:'/plan',query:{tab:'schedule',case:String(to.params.id)}})},
  {path:'/cases/:id',component:()=>import('./features/cases/AnalysisResultView.vue'),meta:{title:'事项概览'}},
  ...utilityPages.map(([path,title])=>({path,component:Page,meta:{title}})),
];
export default createRouter({history:createWebHistory(),routes});
