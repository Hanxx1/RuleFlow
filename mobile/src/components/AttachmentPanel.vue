<script setup lang="ts">
import {computed,onScopeDispose,ref,watch} from 'vue';
import {api,ApiError,getSessionGeneration} from '../core/http';
import {loadReview} from '../services/review';
import {requirePrivacyReview} from '../services/privacyGuard';
import {useAccountStore} from '../stores/account';
import {operationKey,operationLocked,lockOperation,unlockOperation} from '../features/cases/c04Operations';
const props=defineProps<{caseId:string;inventory:any}>(),emit=defineEmits<{changed:[]}>(),account=useAccountStore();
const file=ref<File|null>(null),consent=ref(false),error=ref(''),message=ref(''),busy=ref(false),expanded=ref<Record<string,boolean>>({}),locked=ref(false);
const problematic=computed(()=>!!props.inventory?.missing_count||props.inventory?.items?.some((i:any)=>i.state==='failed'||i.state==='missing'));
let generation=0;
const key=()=>operationKey(`${getSessionGeneration()}:${account.user?.id||'offline'}`,props.caseId,'attachments');
function itemKey(item:any,index:number){return String(item.id||item.document_id||item.evidence_id||JSON.stringify([item.title,item.url,item.quote,index]))}
function isOpen(item:any,index:number){return expanded.value[itemKey(item,index)]??item.state!=='obtained'}
function toggleItem(item:any,index:number){expanded.value[itemKey(item,index)]=!isOpen(item,index)}
watch(()=>[props.caseId,account.user?.id],()=>{++generation;file.value=null;consent.value=false;busy.value=false;error.value='';message.value='';expanded.value={};locked.value=operationLocked(key());if(locked.value)message.value='先前附件操作结果未核实，暂不能重新上传或分析。'},{immediate:true,flush:'sync'});
onScopeDispose(()=>{++generation});
async function verify(context:number,target:string){try{const review=await loadReview(target);if(context!==generation)return;message.value+=review?.status==='needs_confirmation'?' 已回读：日期与行动需要重新确认。':review?.status==='confirmed'?' 已回读：当前 Review 仍为已确认，请核对附件影响，不自动改变任务状态。':' 已回读：当前没有确认记录。';emit('changed')}catch{if(context===generation){message.value+=' 操作已返回，但确认状态回读失败，请重新读取事项。';emit('changed')}}}
async function upload(){if(busy.value||locked.value||!file.value||!consent.value)return;const context=generation,target=props.caseId,selected=file.value,operation=key();error.value='';message.value='';busy.value=true;
 let sent=false;
 try{await requirePrivacyReview('',[selected],'',consent.value);if(context!==generation||file.value!==selected||!consent.value)return;
 const form=new FormData();form.append('file',selected);form.append('consent','true');lockOperation(operation);locked.value=true;sent=true;
 const result=await api(`/api/v1/cases/${target}/attachments`,{method:'POST',body:form});if(context!==generation)return;
 unlockOperation(operation);locked.value=false;message.value=result.status==='parsed'?'附件已取得，仍需核对内容与适用范围。':result.status==='failed'?'附件已保存但解析失败，请核对文件；不会自动重传。':'附件请求已返回，解析状态待核对。';
 file.value=null;consent.value=false;await verify(context,target);
 }catch(e){if(context!==generation)return;if(!sent||e instanceof ApiError&&e.status&&e.status<500){unlockOperation(operation);locked.value=false;error.value='附件未上传，请检查隐私授权与文件后重试。'}else{message.value='附件上传结果未核实，不能自动或再次重传；请重新读取事项并核对附件与确认状态。';await verify(context,target)}}finally{if(context===generation){busy.value=false;consent.value=false}}}
async function retry(){if(busy.value||locked.value)return;if(!window.confirm('仅对已确认上传的通知与附件重新分析，保留历史及任务状态；同意继续？'))return;const context=generation,target=props.caseId,operation=key();busy.value=true;error.value='';message.value='';lockOperation(operation);locked.value=true;
 try{const result=await api(`/api/v1/cases/${target}/analysis/retry`,{method:'POST',body:JSON.stringify({consent:true})});if(context!==generation)return;unlockOperation(operation);locked.value=false;message.value=result?.state==='cancelled'?'附件重新分析已取消。':'附件重新分析请求已返回，请核对当前候选；日期与行动需独立确认。';await verify(context,target)}catch(e){if(context!==generation)return;if(e instanceof ApiError&&e.status&&e.status<500){unlockOperation(operation);locked.value=false;error.value='附件重新分析被拒绝，请重新核对当前事项。'}else{message.value='附件重新分析结果未核实，暂不能再次提交。';await verify(context,target)}}finally{if(context===generation)busy.value=false}}
</script>
<template><section id="case-attachments" v-if="inventory?.items?.length||account.signedIn" class="surface-card" aria-label="通知附件完整度"><h2>通知附件完整度</h2>
<p v-if="problematic" class="notice notice--warning">{{inventory?.missing_count||'存在'}} 项附件待补充或读取失败，分析暂不完整；不会自动访问附件链接。</p><p v-else-if="inventory?.items?.length">引用附件已取得，仍需核对内容与适用范围。</p><p v-else-if="inventory">未发现明确附件引用；这不代表通知完整。</p><p v-else>附件完整度尚未取得，请重新读取事项核对。</p>
<details v-for="(item,index) in inventory?.items||[]" :key="itemKey(item,index)" class="attachment-item" :open="isOpen(item,index)">
<summary @click.prevent="toggleItem(item,index)">{{item.title}} · {{item.state==='obtained'?'已取得':item.state==='failed'?'读取失败':'待补充'}}</summary>
<blockquote>{{item.quote}}</blockquote><p>{{item.warning}}</p><a v-if="item.url" :href="item.url" target="_blank" rel="noopener noreferrer">查看原附件链接（可能需要登录）</a>
</details>
<div v-if="account.signedIn&&!caseId.startsWith('demo-')" class="attachment-upload"><label>补充通知附件<input type="file" :disabled="busy||locked" @change="file=($event.target as HTMLInputElement).files?.[0]||null;consent=false"></label><label class="consent-row"><input v-model="consent" type="checkbox" :disabled="busy||locked||!file">已核对附件隐私，确认上传到当前事项</label><button type="button" class="button button--secondary" :disabled="busy||locked||!file||!consent" @click="upload">确认上传附件</button><p>上传、重新分析、日期与行动确认分别进行；附件关联不代表材料要求已满足。</p><button type="button" class="button button--primary" :disabled="busy||locked" @click="retry">用补充附件重新分析</button></div><p v-if="error" role="alert" class="notice notice--danger">{{error}}</p><p v-if="message" role="status">{{message}}</p></section></template>
<style scoped>section{margin:12px 0;padding:16px;min-width:0;overflow-wrap:anywhere;scroll-margin-top:16px}h2{font-size:16px;margin:0 0 6px}section>p{font-size:14px;line-height:1.6;margin:6px 0}summary{cursor:pointer;padding:8px 0;font-weight:600;color:var(--color-primary)}button{max-width:100%;white-space:normal;margin:6px 0}blockquote{margin:8px 0;overflow-wrap:anywhere;white-space:pre-wrap}label{display:block;margin:8px 0}input[type=file]{max-width:100%;min-width:0}.consent-row{display:flex;gap:10px;align-items:flex-start;line-height:1.65}.consent-row input{flex-shrink:0}</style>
