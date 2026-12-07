<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref,watch} from 'vue';
import {useRoute} from 'vue-router';
import AppHeader from '../../components/AppHeader.vue';
import AppState from '../../components/AppState.vue';
import ImportSourceList from './ImportSourceList.vue';
import {useImportBatchStore} from './batchStore';

import {progressTitle,sourceItems} from './c02Presentation';
import {useAccountStore} from '../../stores/account';

const route=useRoute(),batches=useImportBatchStore(),account=useAccountStore(),error=ref('');
const batchId=computed(()=>String(route.params.id||''));
const batch=computed(()=>batches.data?.id===batchId.value?batches.data:null);
let timer:number|undefined,request=0;
const terminal=computed(()=>['completed','partial_failure','failed'].includes(batch.value?.state||''));
const stateLabel=computed(()=>batch.value?progressTitle(batch.value):'读取中');
const sources=computed(()=>sourceItems(batch.value?.sources||[]));
function stop(){request++;window.clearTimeout(timer);error.value=''}
watch(()=>account.user?.id,stop,{flush:'sync'});
watch(batchId,()=>{stop();if(route.path.endsWith('/progress'))void refresh()});
onMounted(refresh);onBeforeUnmount(stop);
async function refresh(){
  stop();
  const version=request,path=route.path;
  const {isCurrent}=batches.captureOwner();
  const here=()=>version===request&&path===route.path&&isCurrent();
  try{
    const result=await batches.load(batchId.value);
    if(result&&here()&&!terminal.value)timer=window.setTimeout(()=>{if(here())void refresh()},450);
  }catch(e:any){if(here())error.value=e?.message||'分析状态读取失败'}
}
function finish(){if(batch.value?.state==='completed'&&batches.activeBatchId===batchId.value)batches.clearActive()}
</script>

<template>
  <div class="page page--product">
    <AppHeader title="分析进度" :back-to="`/imports/${batchId}/sources`"/>
    <div v-if="error" class="notice notice--danger dashboard-error"><span>状态暂时未知：{{error}}。重新查询不会再次分析。</span><button class="button button--small button--secondary" type="button" @click="refresh">重试</button></div>
    <AppState v-if="batches.loading&&!batch" kind="loading" title="正在读取分析状态"/>
    <template v-else-if="batch">
      <section :class="['surface-card','batch-progress-card',`batch-progress-card--${batch.state}`]"><span class="text-label">批次状态</span><h2>{{stateLabel}}</h2><p v-if="batch.state==='queued'">来源已稳定保存，正在等待进入本地分析步骤。</p><p v-else-if="batch.state==='processing'">正在根据成功来源建立 Evidence、规则和执行步骤。</p><p v-else-if="batch.state==='completed'">{{batch.case_id?'可打开事项核对原文与后续办理。':'请管理来源并核对真实事项结果。'}}</p><p v-else-if="batch.state==='partial_failure'">{{batch.case_id?'成功来源已生成事项。':'事项结果仍待确认。'}}</p><p v-else-if="batch.state==='failed'">没有可用于生成事项的成功来源，请返回检查来源。</p></section>
      <p v-if="batch.state==='queued'||batch.state==='processing'" class="notice" role="status">正在处理，请稍候。进度以服务返回为准。</p>
      <p v-if="batch.state==='partial_failure'" class="notice notice--warning" role="status">失败来源未参与分析，事项内容可能不完整，请核对原文。</p>
      <div v-if="terminal" class="button-row"><RouterLink v-if="batch.case_id&&['completed','partial_failure'].includes(batch.state)" class="button button--primary" :to="`/cases/${batch.case_id}/analysis`" @click="finish">打开生成的事项</RouterLink><RouterLink v-else-if="batch.can_add_sources" class="button button--primary" :to="{path:'/imports/new',query:{batch:batchId}}">补充可用来源</RouterLink></div>
      <section class="surface-card source-confirm-card"><div class="section-title-row"><h2>来源处理结果</h2><span class="section-count">{{batch.source_count}}</span></div><ImportSourceList :sources="sources" :removable="false"/></section>
      <RouterLink class="button button--secondary" :to="`/imports/${batchId}/sources`">管理来源</RouterLink>
    </template>
  </div>
</template>

<style scoped>
.page{overflow-wrap:anywhere}.batch-progress-card h2{font-size:var(--text-section)}
</style>
