<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref,watch} from 'vue';
import {onBeforeRouteLeave,useRoute,useRouter} from 'vue-router';
import AppHeader from '../../components/AppHeader.vue';
import AppState from '../../components/AppState.vue';
import ImportSourceList from './ImportSourceList.vue';
import CandidatePreviewPanel from './CandidatePreviewPanel.vue';
import {useAccountStore} from '../../stores/account';
import {useImportBatchStore} from './batchStore';
import {sourceItems} from './c02Presentation';

const route=useRoute(),router=useRouter(),batches=useImportBatchStore(),account=useAccountStore();
const error=ref(''),busy=ref(false),previewBusy=ref(false),mutationUnknown=ref(false);
const locked=computed(()=>busy.value||previewBusy.value||mutationUnknown.value);
const allowNavigation=ref(false);
onBeforeRouteLeave(()=>allowNavigation.value||!busy.value);
const batchId=computed(()=>String(route.params.id||batches.activeBatchId||''));
const batch=computed(()=>batches.data?.id===batchId.value?batches.data:null);
const sources=computed(()=>sourceItems(batch.value?.sources||[]).map(source=>({...source,removable:batch.value?.state==='draft'||source.status==='failed'})));
const analyzableCount=computed(()=>batch.value?.sources.filter(source=>source.status==='ready'||source.status==='completed').length||0);
const allFailed=computed(()=>Boolean(batch.value?.source_count&&batch.value.failed_source_count===batch.value.source_count));
let viewVersion=0;
onBeforeUnmount(()=>{viewVersion++});
function resetView(){viewVersion++;busy.value=false;previewBusy.value=false;mutationUnknown.value=false;allowNavigation.value=false;error.value=''}
watch(()=>account.user?.id,resetView,{flush:'sync'});
watch(()=>route.params.id,()=>{resetView();if(route.path.endsWith('/sources'))void load()});
onMounted(load);

async function withBatch(action:(id:string,here:()=>boolean)=>Promise<unknown>,fallback:string,recover=false){
  if(busy.value||previewBusy.value||(recover&&mutationUnknown.value))return;
  const id=batchId.value;
  if(!id)return;
  const version=++viewVersion;
  const path=route.path;
  const {isCurrent}=batches.captureOwner();
  const here=()=>version===viewVersion&&path===route.path&&isCurrent();
  busy.value=true;error.value='';
  try{await action(id,here)}
  catch(e:any){if(here()){
    error.value=e?.message||fallback;
    if(recover){mutationUnknown.value=true;try{await batches.load(id)}catch{}
      if(here())error.value+='。操作结果待核实，已尝试重新读取批次；本页不会再次提交。';}
  }}
  finally{if(here())busy.value=false}
}
function load(){
  return withBatch(async id=>{
    if(!route.params.id){await router.replace(`/imports/${id}/sources`);return}
    await batches.load(id);
  },'导入批次读取失败');
}
function remove(sourceId:string){
  if(locked.value||!window.confirm('移除此已保存来源？此操作不会清除其他来源。'))return;
  return withBatch(id=>batches.removeSource(id,sourceId),'来源删除失败',true);
}
function analyze(){
  return withBatch(async(id,here)=>{
    const result=await batches.analyze(id);
    if(result&&here()){allowNavigation.value=true;await router.push(`/imports/${id}/progress`)}
  },'分析启动失败',true);
}
function importAttachment(sourceId:string,index:number){
  if(!window.confirm('该附件尚未在端侧扫描。确认已核对链接和隐私范围，同意获取并保存到当前账户后端？'))return;
  return withBatch(id=>batches.importAttachment(id,sourceId,index),'附件获取失败',true);
}
function attachmentList(metadata:Record<string,unknown>):{url:string;title:string}[]{return Array.isArray(metadata.attachments)?metadata.attachments.filter(item=>item&&typeof item.url==='string'&&typeof item.title==='string'):[]}
</script>

<template>
  <div class="page page--product">
    <AppHeader title="确认导入来源" back-to="/imports/new"/>
    <div v-if="error" class="notice notice--danger" role="alert">{{error}}</div>
    <p v-if="mutationUnknown" class="notice notice--warning" role="status">操作结果仍待核实，本页只允许重新查询，不会重复提交。</p>
    <button v-if="mutationUnknown" type="button" class="button button--secondary" :disabled="busy" @click="load">重新查询批次状态</button>
    <AppState v-if="busy&&!batch" kind="loading" title="正在恢复导入批次"/>
    <AppState v-else-if="!batchId" title="没有进行中的导入批次" description="选择文字、网页或文件后，会创建一个可恢复的导入批次。"><RouterLink class="button button--primary" to="/imports/new">选择来源</RouterLink></AppState>
    <template v-else-if="batch">
      <section class="surface-card source-confirm-card"><div class="section-title-row"><div><span class="text-label">{{batch.title||'待分析通知'}}</span><h2>已保存 {{batch.source_count}} 个来源</h2></div><span class="section-count">{{batch.source_count}}</span></div><p class="c02-batch-summary">总计 {{batch.source_count}} · 可分析 {{analyzableCount}} · 异常 {{batch.failed_source_count}}</p><ImportSourceList :sources="sources" :removable="!locked" @remove="remove"/><RouterLink v-if="batch.can_add_sources&&!locked" :to="{path:'/imports/new',query:{batch:batchId}}">补充来源</RouterLink></section>
      <div v-if="allFailed" class="notice notice--danger">全部来源均处理失败，没有内容可以参与分析。请核对来源，或补充新的文字、链接或文件。</div>
      <section v-if="batch.can_add_sources&&batch.sources.some(source=>attachmentList(source.metadata).length)" class="surface-card"><h2>网页附件候选</h2><p>仅发现链接，尚未获取附件；每项须单独核对。</p><template v-for="source in batch.sources" :key="source.id"><article v-for="(attachment,index) in attachmentList(source.metadata)" :key="attachment.url"><b>{{attachment.title}}</b><p style="overflow-wrap:anywhere">{{attachment.url}}</p><button class="button button--secondary" :disabled="locked" @click="importAttachment(source.id,Number(index))">确认获取此附件</button></article></template></section>
      <div v-if="!allFailed&&batch.failed_source_count" class="notice notice--warning">有 {{batch.failed_source_count}} 个来源处理失败且不会参与分析；其余 {{analyzableCount}} 个来源可以继续生成事项。</div>
      <AppState v-if="!batch.source_count" title="批次中还没有来源" description="补充至少一个来源后再开始分析。"/>
      <div v-if="allFailed||!batch.source_count" class="button-row"><button v-if="allFailed&&batch.state==='draft'" class="button button--secondary" type="button" :disabled="locked" @click="analyze">{{busy?'正在记录…':'结束并查看失败原因'}}</button><RouterLink v-if="batch.can_add_sources&&!locked" class="button button--primary" :to="{path:'/imports/new',query:{batch:batchId}}">补充可用来源</RouterLink><RouterLink v-if="batch.state!=='draft'" class="button button--secondary" :to="`/imports/${batchId}/progress`">查看分析状态</RouterLink></div>
      <div v-else class="button-row"><button v-if="batch.state==='draft'" class="button button--primary" type="button" :disabled="locked||!analyzableCount" @click="analyze">{{busy?'正在启动…':batch.failed_source_count?'开始部分分析':'开始分析'}}</button><RouterLink v-else class="button button--primary" :to="`/imports/${batchId}/progress`">查看分析状态</RouterLink></div>
      <details class="surface-card c02-more"><summary>更多处理方式</summary>
      <RouterLink v-if="batch.source_count" class="button button--secondary" :to="`/imports/${batchId}/forms`">按已保存通知填表</RouterLink>
      <RouterLink class="button button--secondary" :to="`/imports/${batchId}/review`">核对已保存候选</RouterLink>
        <CandidatePreviewPanel :key="batchId" :batch-id="batchId" :revision="batch.revision" :owner-id="account.user?.id||''" :sources="batch.sources" :locked="busy||mutationUnknown" @busy="previewBusy=$event"/>
      </details>
    </template>
  </div>
</template>

<style scoped>
.page{overflow-wrap:anywhere}.c02-more summary{min-height:42px;cursor:pointer;font-weight:700}.c02-more[open]{display:flex;flex-direction:column;gap:12px}.c02-batch-summary{color:var(--color-text-secondary)}.source-confirm-card h2{font-size:var(--text-section)}
</style>
