<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,ref,watch} from 'vue';
import {useRoute,useRouter} from 'vue-router';
import AppHeader from '../components/AppHeader.vue';
import AppState from '../components/AppState.vue';
import CaseContextHeader from '../components/CaseContextHeader.vue';
import LocalMatchPanel from '../components/LocalMatchPanel.vue';
import {useCasesStore} from '../features/cases/store';
import {useAccountStore} from '../stores/account';
import relevanceHero from '../assets/illustrations/hero_profile_relevance.webp';
const route=useRoute(),router=useRouter(),cases=useCasesStore(),error=ref('');
const id=computed(()=>String(route.params.id)),account=useAccountStore(),ready=ref(false);
let generation=0;
watch(()=>[id.value,account.user?.id],async()=>{
 const request=++generation,target=id.value;ready.value=false;error.value='';
 // Withdraw immediately, then let App's account-change reset finish before
 // starting requests whose store generations would otherwise be invalidated.
 await nextTick();if(request!==generation)return;
 try{
  await cases.loadOne(target);if(request!==generation||cases.selected?.id!==target)return;
  await cases.loadResources(target);if(request!==generation)return;
  ready.value=cases.selected?.id===target&&!!cases.resources;
 }catch(e:any){if(request===generation)error.value=e?.message||'相关性结果读取失败'}
},{immediate:true,flush:'sync'});
onBeforeUnmount(()=>{++generation});
function evaluated(value:string){if(ready.value&&cases.selected?.id===id.value&&cases.resources)cases.selected.relevance=value}

</script>
<template><div class="page page--product"><AppHeader title="资格与资料核对"><template #action><button class="icon-button icon-button--plain" type="button" aria-label="返回" @click="router.back()">←</button></template></AppHeader><div v-if="error" class="notice notice--danger">{{error}}</div><AppState v-if="!ready&&!error" kind="loading" title="正在读取判断依据"/><template v-else-if="ready&&cases.selected?.id===id"><section class="product-hero product-hero--relevance"><div><h2>资料与通知条件，逐项对照。</h2><p>通知条件与当前设备已确认资料逐项比对，服务端旧画像不参与本次判断。</p></div><img :src="relevanceHero" alt="" decoding="async"></section><CaseContextHeader :item="cases.selected" compact/><LocalMatchPanel :resources="cases.resources" :case-id="id" @evaluated="evaluated"/></template></div></template>
