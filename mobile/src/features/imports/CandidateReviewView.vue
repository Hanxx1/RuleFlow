<script setup lang="ts">
import {onBeforeUnmount,watch} from 'vue';
import {useRoute} from 'vue-router';
import AppHeader from '../../components/AppHeader.vue';
import {useAccountStore} from '../../stores/account';
import {createCandidateReviewState} from './candidateReviewState';
import CandidateReviewPanel from './CandidateReviewPanel.vue';
import {createCandidateConfirmationState} from './candidateConfirmationState';
const route=useRoute(),account=useAccountStore(),controller=createCandidateReviewState();
const confirmation=createCandidateConfirmationState(controller);
watch([()=>account.user,()=>route.params.id],()=>{
 controller.reset(account.user?.id||'',String(route.params.id||''));
 confirmation.reset(account.user?.id||'',String(route.params.id||''));
 if(account.user)void controller.load();
},{immediate:true,flush:'sync'});
onBeforeUnmount(()=>{confirmation.dispose();controller.dispose()});
</script>
<template>
 <div class="page page--product">
  <AppHeader title="候选事项核对" />
  <p v-if="!account.user" class="notice">请先登录当前账户，再读取候选。</p>
  <CandidateReviewPanel v-else :controller="controller" :confirmation="confirmation" />
  <RouterLink class="button button--secondary" :to="`/imports/${encodeURIComponent(String(route.params.id||''))}/sources`">返回来源</RouterLink>
 </div>
</template>
