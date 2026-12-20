<script setup lang="ts">
import {computed,onBeforeUnmount,watch} from 'vue';
import {onBeforeRouteLeave,onBeforeRouteUpdate,useRoute} from 'vue-router';
import AppHeader from '../../components/AppHeader.vue';
import AppState from '../../components/AppState.vue';
import {useAccountStore} from '../../stores/account';
import {createCandidateReviewState} from './candidateReviewState';
import CandidateReviewPanel from './CandidateReviewPanel.vue';
import {createCandidateConfirmationState} from './candidateConfirmationState';
const route=useRoute(),account=useAccountStore(),controller=createCandidateReviewState();
const confirmation=createCandidateConfirmationState(controller);
const sourceRoute=computed(()=>`/imports/${encodeURIComponent(String(route.params.id||''))}/sources`);
watch([()=>account.user,()=>route.params.id],()=>{
 controller.reset(account.user?.id||'',String(route.params.id||''));
 confirmation.reset(account.user?.id||'',String(route.params.id||''));
 if(account.user)void controller.load();
},{immediate:true,flush:'sync'});
function allowLeave(){return !controller.hasUnsavedChanges()||window.confirm('还有未保存的核对修改，确定离开吗？')}
onBeforeRouteLeave(allowLeave);
onBeforeRouteUpdate((to,from)=>to.params.id===from.params.id||allowLeave());
function beforeUnload(event:BeforeUnloadEvent){if(controller.hasUnsavedChanges()){event.preventDefault();event.returnValue=''}}
window.addEventListener('beforeunload',beforeUnload);
onBeforeUnmount(()=>{window.removeEventListener('beforeunload',beforeUnload);confirmation.dispose();controller.dispose()});
</script>
<template>
 <div class="page page--product candidate-review-page">
  <AppHeader title="候选事项核对" subtitle="逐项核对原文，保存后再正式确认" :back-to="sourceRoute" back-label="返回来源批次" />
  <AppState v-if="!account.user" title="登录后核对候选" description="请先登录当前账户，再读取候选。">
   <RouterLink class="button button--primary" to="/auth/login">登录</RouterLink>
   <RouterLink class="button button--secondary" :to="sourceRoute">返回来源批次</RouterLink>
  </AppState>
  <CandidateReviewPanel v-else :controller="controller" :confirmation="confirmation" />
 </div>
</template>
<style scoped>
.candidate-review-page{min-width:0;overflow-wrap:anywhere}
</style>
