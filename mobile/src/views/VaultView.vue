<script setup lang="ts">
import {computed,onMounted,onUnmounted,ref,watch} from 'vue';
import {useRoute} from 'vue-router';
import {api,apiBlob,getSessionGeneration} from '../core/http';
import {useAccountStore} from '../stores/account';
import AppHeader from '../components/AppHeader.vue';
import AppState from '../components/AppState.vue';
import AppBottomSheet from '../components/AppBottomSheet.vue';
import {requirePrivacyReview} from '../services/privacyGuard';
const uploadConsent=ref(false);

const route=useRoute(),account=useAccountStore();
const items=ref<any[]>([]),cases=ref<any[]>([]),tasks=ref<any[]>([]),loading=ref(false),working=ref(false),error=ref(''),loadError=ref(''),message=ref('');
const q=ref(''),category=ref(''),formOpen=ref(false),editingId=ref(''),file=ref<File|null>(null);
const appliedQuery=ref('');
const hasFilters=computed(()=>Boolean(appliedQuery.value||category.value));
let authorization=0, consentSession=-1;
watch(uploadConsent,allowed=>{consentSession=allowed?getSessionGeneration():-1},{flush:'sync'});
watch([file,uploadConsent,formOpen,editingId],()=>{authorization++},{flush:'sync'});
watch(()=>account.user?.id,()=>{authorization++;uploadConsent.value=false;formOpen.value=false},{flush:'sync'});
onUnmounted(()=>{authorization++});
let listRequest=0;
const form=ref<any>({name:'',category:'other',case_id:'',task_id:''});
const preview=ref<any>(null),previewOpen=ref(false);
const managedItem=ref<any>(null),manageOpen=ref(false);
const editSnapshot=ref<{name:string;category:string;caseId:string;taskId:string;multipleLinks:boolean}>();
const categoryLabels:Record<string,string>={form:'表单',proof:'证明材料',certificate:'证书',transcript:'成绩材料',identity:'身份材料',reference:'参考资料',other:'其他'};
const formTitle=computed(()=>editingId.value?'编辑材料':'上传材料');

onMounted(loadInitial);onUnmounted(clearPreview);
async function loadInitial(){if(!account.signedIn)return;loading.value=true;error.value='';loadError.value='';try{cases.value=await api('/api/v1/cases?limit=100');const requested=String(route.query.case||'');if(requested&&cases.value.some(item=>item.id===requested))form.value.case_id=requested;await load()}catch(e:any){error.value=e?.message||'材料库读取失败';loadError.value=error.value}finally{loading.value=false}}
async function load(){if(!account.signedIn)return;loading.value=true;error.value='';loadError.value='';const request=++listRequest;appliedQuery.value=q.value.trim();try{const params=new URLSearchParams();if(appliedQuery.value)params.set('q',appliedQuery.value);if(category.value)params.set('category',category.value);const result=await api('/api/v1/vault/items?'+params.toString());if(request===listRequest)items.value=result}catch(e:any){if(request!==listRequest)return;error.value=e?.message||'材料列表读取失败';loadError.value=error.value}finally{if(request===listRequest)loading.value=false}}
function clearFilters(){q.value='';category.value='';void load()}
function openManage(item:any){managedItem.value=item;manageOpen.value=true;error.value='';message.value=''}
function closeManage(){manageOpen.value=false;managedItem.value=null}
function manageEdit(){const item=managedItem.value;closeManage();if(item)void openEdit(item)}
function manageView(){const item=managedItem.value;closeManage();if(item)void view(item)}
function manageRemove(){const item=managedItem.value;closeManage();if(item)void remove(item)}
async function loadTasks(caseId:string){tasks.value=[];if(!caseId)return;try{tasks.value=(await api(`/api/v1/cases/${caseId}/plan`)).ordered_tasks||[]}catch(e:any){error.value=e?.message||'事项步骤读取失败'}}
async function changeCase(){form.value.task_id='';await loadTasks(form.value.case_id)}
function openUpload(){editingId.value='';editSnapshot.value=undefined;file.value=null;uploadConsent.value=false;form.value={name:'',category:'other',case_id:String(route.query.case||''),task_id:''};loadTasks(form.value.case_id);formOpen.value=true;error.value='';message.value=''}
async function openEdit(item:any){
  const caseIds:string[]=item.case_ids||[],taskIds:string[]=item.task_ids||[];
  const initial={name:item.name,category:item.category,caseId:caseIds[0]||'',taskId:taskIds[0]||'',
    multipleLinks:caseIds.length>1||taskIds.length>1};
  editingId.value=item.id;
  editSnapshot.value=initial;
  file.value=null;
  form.value={name:initial.name,category:initial.category,case_id:initial.caseId,task_id:initial.taskId};
  if(!initial.multipleLinks)await loadTasks(initial.caseId);
  formOpen.value=true;error.value='';message.value='';
}
function choose(event:Event){uploadConsent.value=false;file.value=(event.target as HTMLInputElement).files?.[0]||null;if(file.value&&!form.value.name)form.value.name=file.value.name}
async function save(){
  working.value=true;error.value='';message.value='';
  try{
    const {name,category,case_id,task_id}=form.value;
    const case_ids=case_id?[case_id]:[],task_ids=task_id?[task_id]:[];
    if(editingId.value){
      const initial=editSnapshot.value;
      if(!initial)return;
      const changes:{name?:string;category?:string;case_ids?:string[];task_ids?:string[]}={};
      if(name.trim()!==initial.name)changes.name=name.trim();
      if(category!==initial.category)changes.category=category;
      if(!initial.multipleLinks&&(case_id!==initial.caseId||task_id!==initial.taskId)){
        changes.case_ids=case_ids;
        changes.task_ids=task_ids;
      }
      if(!Object.keys(changes).length){
        formOpen.value=false;
        return;
      }
      await api('/api/v1/vault/items/'+editingId.value,{method:'PATCH',body:JSON.stringify(changes)});
    }else{
      const selected=file.value, ticket=authorization, session=getSessionGeneration();
      if(!uploadConsent.value||!account.signedIn||!formOpen.value)return;
      if(session!==consentSession){uploadConsent.value=false;return}
      if(!selected)throw Error('请选择要上传的文件');
      const guard=await requirePrivacyReview('',[selected],'',uploadConsent.value);
      if(ticket!==authorization||session!==getSessionGeneration()||!account.signedIn)return;
      if(guard.unchecked_sources.length&&!window.confirm('文件未端侧识别，请人工核对隐私并确认上传。'))return;
      const body=new FormData();
      body.append('file',selected);
      body.append('consent','true');
      body.append('name',name.trim()||selected.name);
      body.append('category',category);
      body.append('case_ids',JSON.stringify(case_ids));
      body.append('task_ids',JSON.stringify(task_ids));
      await api('/api/v1/vault/items',{method:'POST',body});
    }
    formOpen.value=false;
    message.value=editingId.value?'材料信息已更新。':'材料已上传。';
    await load();
  }catch(e:any){error.value=e?.message||'材料保存失败'}finally{working.value=false}
}
async function remove(item:any){if(!window.confirm(`删除整份材料“${item.name}”？此操作会删除原文件及其全部关联。`))return;working.value=true;try{await api('/api/v1/vault/items/'+item.id,{method:'DELETE'});message.value='材料已删除。';if(editingId.value===item.id)formOpen.value=false;await load()}catch(e:any){error.value=e?.message||'删除失败'}finally{working.value=false}}
function clearPreview(){if(preview.value?.url)URL.revokeObjectURL(preview.value.url);preview.value=null}
async function view(item:any){working.value=true;error.value='';clearPreview();try{const blob=await apiBlob(item.content_url);const value:any={name:item.name,mime:item.mime,size:item.size,url:URL.createObjectURL(blob),text:''};if(item.mime.startsWith('text/'))value.text=await blob.text();preview.value=value;previewOpen.value=true}catch(e:any){error.value=e?.message||'材料内容读取失败'}finally{working.value=false}}
function closePreview(){previewOpen.value=false;clearPreview()}
function caseName(id:string){return cases.value.find(item=>item.id===id)?.title||id}
function linksLabel(item:any){const ids:string[]=item.case_ids||[];const count=(item.task_ids||[]).length;return [ids.length?ids.length===1?caseName(ids[0]):`关联 ${ids.length} 个事项`:'',count?`${count} 个步骤`:''].filter(Boolean).join(' · ')}
function sizeLabel(size:number){if(size<1024)return `${size} B`;if(size<1024*1024)return `${(size/1024).toFixed(1)} KB`;return `${(size/1024/1024).toFixed(1)} MB`}
function fileIcon(item:any){const name=String(item.name||'').toLowerCase(),mime=String(item.mime||'').toLowerCase();if(mime==='application/pdf'||name.endsWith('.pdf'))return 'file_pdf.svg';if(mime.startsWith('image/')||/\.(png|jpe?g|webp)$/.test(name))return 'file_image.svg';if(/\.(docx?|odt)$/.test(name))return 'file_word.svg';if(/\.(xlsx?|csv|ods)$/.test(name))return 'file_excel.svg';return 'file_other.svg'}
</script>

<style scoped>
.page--vault :deep(.vault-filters){grid-template-columns:minmax(0,1fr) auto;gap:8px}
.page--vault :deep(.vault-filters input){grid-column:1;grid-row:1;margin:0}
.page--vault :deep(.vault-filters button){grid-column:2;grid-row:1;min-width:68px;min-height:42px}
.page--vault :deep(.vault-filters select){grid-column:1/-1;grid-row:2;margin:0;width:auto;min-height:40px;justify-self:start}
.vault-count{margin:0 0 8px;color:var(--color-text-secondary);font-size:11px;text-align:right}.vault-list{overflow:hidden;border:1px solid var(--color-border);border-radius:var(--radius-card);background:var(--color-surface)}
.vault-row{display:flex;align-items:center;min-width:0;padding:10px 12px;gap:4px}
.vault-row+.vault-row{border-top:1px solid var(--color-border)}
.vault-row__main{display:flex;align-items:center;flex:1;min-width:0;gap:11px;padding:0;border:0;background:transparent;text-align:left;color:var(--color-text-primary);cursor:pointer}
.vault-row__main:disabled{opacity:.5}
.vault-row__copy{display:flex;flex-direction:column;min-width:0;gap:3px}
.vault-row__copy strong{font-size:14px;line-height:1.4;overflow-wrap:anywhere}
.vault-row__copy small{font-size:11px;line-height:1.4;color:var(--color-text-secondary);overflow-wrap:anywhere}
.vault-row__copy .vault-row__links{color:var(--color-primary-strong)}
.vault-row__more{flex:none;min-width:48px;min-height:42px;padding:4px;border:0;background:transparent;color:var(--color-primary-strong);font-size:12px;font-weight:700;cursor:pointer}
.vault-multiple{padding:10px;border-radius:var(--radius-md);background:var(--color-surface-secondary)}.vault-multiple p{margin:4px 0;overflow-wrap:anywhere}.vault-preview__meta{font-size:11px;color:var(--color-text-secondary)}.vault-preview__unsupported{display:grid;justify-items:center;gap:8px;padding:24px 8px;text-align:center}.vault-preview__unsupported img{width:44px;height:44px}.vault-preview__unsupported strong{overflow-wrap:anywhere}.vault-manage{display:grid;gap:10px}
.vault-manage__links{margin:0 0 4px;color:var(--color-text-secondary);font-size:12px;overflow-wrap:anywhere}
</style>

<template><div class="page page--utility page--vault"><AppHeader title="材料库" subtitle="管理办理材料，可关联事项和步骤。"><template #action><button v-if="account.signedIn && (items.length || loading || loadError || hasFilters)" class="button button--small button--primary" type="button" @click="openUpload">上传材料</button></template></AppHeader><div v-if="error" class="notice notice--danger">{{error}}</div><div v-if="message" class="notice notice--success">{{message}}</div><AppState v-if="!account.signedIn" title="登录后管理材料" description="上传内容和关联关系会按账户隔离保存。"><RouterLink class="button button--primary" to="/auth/login">登录</RouterLink></AppState><template v-else><form v-if="items.length||hasFilters" class="vault-filters" @submit.prevent="load"><input v-model="q" type="search" aria-label="搜索材料名称" placeholder="搜索材料名称"><button class="button button--small button--secondary">搜索</button><select v-model="category" aria-label="筛选材料分类" @change="load"><option value="">全部分类</option><option v-for="(label,value) in categoryLabels" :key="value" :value="value">{{label}}</option></select></form><AppState v-if="loading" kind="loading" title="正在读取材料"/><AppState v-else-if="loadError" title="材料暂时无法读取" description="请检查连接后重试。"><button class="button button--secondary" type="button" @click="loadInitial">重试</button></AppState><AppState v-else-if="!items.length" :kind="hasFilters?'search':'empty'" :title="hasFilters?'未找到符合条件的材料':'还没有材料'" :description="hasFilters?'试试其他名称或分类。':'上传文件后，可以关联到具体事项和步骤。'"><button v-if="hasFilters" class="button button--secondary" type="button" @click="clearFilters">清除筛选</button><button v-else class="button button--primary" type="button" @click="openUpload">上传第一份材料</button></AppState><div v-else class="vault-results"><p class="vault-count">当前列表 {{items.length}} 份材料</p><div class="vault-list" aria-label="材料列表"><article v-for="item in items" :key="item.id" class="vault-row"><button class="vault-row__main" type="button" :disabled="working" :aria-label="'查看 '+item.name" @click="view(item)"><span class="vault-file-icon"><img :src="'/assets/icons/files/'+fileIcon(item)" alt=""></span><span class="vault-row__copy"><strong>{{item.name}}</strong><small>{{categoryLabels[item.category]||item.category}} · {{sizeLabel(item.size)}}</small><small v-if="linksLabel(item)" class="vault-row__links">{{linksLabel(item)}}</small></span></button><button class="vault-row__more" type="button" :aria-label="'管理 '+item.name" :disabled="working" @click="openManage(item)">更多</button></article></div></div></template><AppBottomSheet :open="manageOpen" :title="managedItem?.name||'管理材料'" @close="closeManage"><div class="vault-manage"><p v-if="managedItem && linksLabel(managedItem)" class="vault-manage__links">关联：{{linksLabel(managedItem)}}</p><button class="button button--secondary button--block" type="button" @click="manageView">查看材料</button><button class="button button--secondary button--block" type="button" @click="manageEdit">编辑信息</button><button class="button button--danger button--block" type="button" @click="manageRemove">删除整份材料</button></div></AppBottomSheet><AppBottomSheet :open="formOpen" :title="formTitle" @close="formOpen=false"><form class="form-card vault-form" @submit.prevent="save"><label v-if="!editingId" class="file-picker"><input type="file" @change="choose"><span><b>{{file?.name||'选择文件'}}</b><small>{{file?sizeLabel(file.size)+' · ':''}}单个文件不超过 20 MB</small></span></label><label>材料名称<input v-model="form.name" required maxlength="255"></label><label>分类<select v-model="form.category"><option v-for="(label,value) in categoryLabels" :key="value" :value="value">{{label}}</option></select></label><template v-if="!editSnapshot?.multipleLinks"><label>关联事项<select v-model="form.case_id" @change="changeCase"><option value="">不关联事项</option><option v-for="item in cases" :key="item.id" :value="item.id">{{item.title}}</option></select></label><label>关联步骤<select v-model="form.task_id" :disabled="!form.case_id"><option value="">不关联步骤</option><option v-for="task in tasks" :key="task.id" :value="task.id">{{task.title}}</option></select></label></template><div v-else class="vault-multiple"><p>关联情况：{{linksLabel(items.find(item=>item.id===editingId)||{})}}</p><p v-for="caseId in (items.find(item=>item.id===editingId)?.case_ids||[])" :key="caseId">{{caseName(caseId)}}</p><p class="field-hint">此材料已用于多处。这里只能修改名称和分类，已有关系将保留。</p></div><label v-if="!editingId" class="consent-row"><input v-model="uploadConsent" type="checkbox">我已核对材料隐私并同意上传到当前账户；图片等未完成端侧扫描。</label><div v-if="error" class="notice notice--danger" role="alert">{{error}}</div><button class="button button--primary button--block" :disabled="working||(!editingId&&!uploadConsent)">{{working?'保存中…':editingId?'保存修改':'上传并保存'}}</button></form></AppBottomSheet><AppBottomSheet :open="previewOpen" :title="preview?.name||'查看材料'" @close="closePreview"><div v-if="preview" class="vault-preview"><p class="vault-preview__meta">{{preview.mime}} · {{sizeLabel(preview.size)}}</p><pre v-if="preview.mime.startsWith('text/')">{{preview.text}}</pre><img v-else-if="preview.mime.startsWith('image/')" :src="preview.url" :alt="preview.name"><iframe v-else-if="preview.mime==='application/pdf'" :src="preview.url" :title="preview.name"></iframe><div v-else class="vault-preview__unsupported"><img :src="'/assets/icons/files/'+fileIcon(preview)" alt=""><strong>{{preview.name}}</strong><p>此格式请下载原文件后查看。</p></div><a class="button button--primary button--block" :href="preview.url" :download="preview.name">下载文件</a></div></AppBottomSheet></div></template>
