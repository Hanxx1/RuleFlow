<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,ref,watch} from 'vue'
import {useAccountStore} from '../../stores/account'
import {changeExperience,emptyExperience,experienceKinds,experienceLimits,experienceSource,loadExperiences,
  type Experience,type ExperienceChange} from './archive'

const account = useAccountStore()
const records = ref<Experience[]>([])
const form = ref(emptyExperience())
const editing = ref<Pick<Experience,'id'|'revision'>>()
const activeEntry = computed(()=>records.value.find(entry=>entry.id===editing.value?.id))
const editorOpen = ref(false)
const editorElement = ref<HTMLElement|null>(null)
const pending = ref(false)
const loaded = ref(false)
const feedback = ref('')
const error = ref('')
let request = 0

function resetEditor(entry?:Experience) {
  editing.value = entry && {id:entry.id,revision:entry.revision}
  form.value = entry ? {...entry} : emptyExperience()
  feedback.value = ''
  error.value = ''
  editorOpen.value = Boolean(entry)
}
function openEditor(entry?:Experience){resetEditor(entry);editorOpen.value=true;void nextTick(()=>editorElement.value?.scrollIntoView({block:'start'}))}
function cancelEditor(){resetEditor();editorOpen.value=false}

async function reload() {
  const owner = account.user?.id
  const token = ++request
  records.value = []
  loaded.value = false
  resetEditor()
  pending.value = Boolean(owner)
  if (!owner) return
  try {
    const next = await loadExperiences(owner)
    if (account.user?.id!==owner || token!==request) return
    records.value = next
    loaded.value = true
  } catch {
    if (token===request) error.value = '无法读取此账号的本机经历。'
  } finally {
    if (token===request) pending.value = false
  }
}

async function commit(change:ExperienceChange,notice:string) {
  const owner = account.user?.id
  if (!owner || pending.value || !loaded.value) return
  const token = ++request
  const current = ()=>account.user?.id===owner && token===request
  pending.value = true
  feedback.value = ''
  error.value = ''
  try {
    const next = await changeExperience(owner,change,current)
    if (!current()) return
    records.value = next
    if (!('remove' in change) || editing.value?.id===change.id){cancelEditor();void nextTick(()=>window.scrollTo(0,0))}
    feedback.value = notice
  } catch (failure) {
    if (current()) error.value = failure instanceof Error ? failure.message : '本机经历保存失败。'
  } finally {
    if (current()) pending.value = false
  }
}

function save(confirmed:boolean) {
  const key = editing.value ?? {id:crypto.randomUUID(),revision:0}
  void commit({...key,input:{...form.value},confirmed},confirmed?'已确认此经历。':'已保存为待确认。')
}

function remove(entry:Experience) {
  if (!window.confirm('删除这条本机经历？已下载的文件会保留原值，请核对后提交。')) return
  void commit({id:entry.id,revision:entry.revision,remove:true},'已删除此经历。')
}
function removeEditing(){if(activeEntry.value)remove(activeEntry.value)}

watch(()=>account.user?.id,reload,{immediate:true})
onBeforeUnmount(()=>{request++})
</script>

<template>
  <section class="experience" aria-label="本机经历档案">
    <div class="experience-heading"><h2>我的经历</h2><button v-if="loaded&&!editorOpen" type="button" class="button button--small button--primary" @click="openEditor()">新增经历</button></div>
    <p class="experience-intro">确认后的经历可供适用的表单使用。</p>
    <details class="experience-storage"><summary>本机存储与备份说明</summary><p>经历保存在当前登录账户的本机档案中。退出账号会清除，当前本机备份暂未包含经历。</p></details>
    <p v-if="error" class="notice notice--danger" role="alert">{{ error }}</p>
    <p v-if="feedback" role="status">{{ feedback }}</p>
    <p v-if="pending&&!loaded" role="status">正在读取经历…</p>
    <button v-if="error" type="button" class="button button--secondary" :disabled="pending" @click="reload">重新读取经历</button>
    <p v-if="loaded && !records.length" class="experience-empty">还没有经历记录。新增后可按实际情况保存为待确认，核对后再确认。</p>
    <ul v-if="records.length" class="entries">
      <li v-for="entry in records" :key="entry.id">
        <button type="button" class="experience-entry" :disabled="pending" :aria-label="'编辑与核对：'+entry.title" @click="openEditor(entry)">
          <span class="experience-entry-copy"><span class="experience-entry-head"><strong>{{ entry.title }}</strong><span :class="entry.confirmed?'experience-status--confirmed':'experience-status--pending'">{{entry.confirmed?'已确认':'待确认'}}</span></span>
            <span class="experience-meta">{{ experienceKinds[entry.kind] }} · {{ entry.month }}{{ entry.endMonth ? ' 至 '+entry.endMonth : '' }}<template v-if="entry.issuer"> · {{ entry.issuer }}</template><template v-if="entry.level"> · {{ entry.level }}</template></span>
          </span><span aria-hidden="true" class="experience-chevron">›</span>
        </button>
      </li>
    </ul>
    <form v-if="loaded&&editorOpen" ref="editorElement" class="surface-card form-card experience-editor" @submit.prevent="save(false)">
      <h2>{{ editing?'编辑与核对经历':'新增经历' }}</h2>
      <fieldset :disabled="pending">
        <label>经历类型<select v-model="form.kind">
          <option v-for="(title,kind) in experienceKinds" :key="kind" :value="kind">{{ title }}</option>
        </select></label>
        <label>经历名称<input v-model="form.title" :maxlength="experienceLimits.title"></label>
        <label>{{ form.kind==='award'?'获奖年月':'开始年月' }}<input v-model="form.month" type="month" placeholder="YYYY-MM"></label>
        <label v-if="form.kind!=='award'">结束年月（选填）<input v-model="form.endMonth" type="month" placeholder="YYYY-MM"></label>
        <label>{{ form.kind==='award'?'颁奖单位':'举办单位（选填）' }}<input v-model="form.issuer" :maxlength="experienceLimits.issuer"></label>
        <label>级别（选填）<input v-model="form.level" :maxlength="experienceLimits.level"></label>
        <details>
          <summary>填写角色、成果和证明备注</summary>
          <label>角色（选填）<input v-model="form.role" :maxlength="experienceLimits.role"></label>
          <label>贡献（选填）<textarea v-model="form.contribution" :maxlength="experienceLimits.contribution" rows="2"></textarea></label>
          <label>成果（选填）<textarea v-model="form.result" :maxlength="experienceLimits.result" rows="2"></textarea></label>
          <label>时长（选填，单位为小时）<input v-model="form.hours" inputmode="decimal" :maxlength="experienceLimits.hours"></label>
          <label>证明备注（选填）<input v-model="form.proofNote" :maxlength="experienceLimits.proofNote"></label>
          <small>可记下证明名称或保管位置，供自己核对。</small>
        </details>
        <details v-if="activeEntry?.confirmed" class="experience-source"><summary>查看用户确认的来源</summary><small>{{ experienceSource(activeEntry).quote }} · 版本 {{ activeEntry.revision }}</small></details>
        <p class="experience-save-note">经历仅保存在本机，退出账号会清除，当前备份不包含经历；确认后才可供适用表单使用。</p>
        <div class="button-row">
          <button type="submit" class="button button--secondary">保存为待确认</button>
          <button type="button" class="button button--primary" @click="save(true)">确认并保存经历</button>
          <button type="button" class="button button--secondary" @click="cancelEditor">取消</button>
        </div>
        <div v-if="editing" class="experience-manage"><button type="button" class="button button--danger" @click="removeEditing">删除这条经历</button></div>
      </fieldset>
    </form>
  </section>
</template>

<style scoped>
.experience-heading{display:flex;align-items:center;justify-content:space-between;gap:12px}
.experience-heading h2{font-size:var(--text-section)}
.experience-intro{margin:var(--space-2) 2px;color:var(--color-text-secondary);font-size:13px}
.experience-storage{margin:var(--space-3) 0;color:var(--color-text-secondary);font-size:12px}
.experience-storage summary{cursor:pointer;color:var(--color-primary-strong);font-weight:700}
.experience-storage p{margin-top:var(--space-2)}
.experience-empty{margin:var(--space-4) 0;padding:var(--space-4);border:1px solid var(--color-border);border-radius:var(--radius-md);background:var(--color-surface);color:var(--color-text-secondary)}
.experience .entries{list-style:none;padding:0;margin:var(--space-3) 0 0;border:1px solid var(--color-border);border-radius:var(--radius-md);overflow:hidden;background:var(--color-surface)}
.experience .entries li{margin:0}
.experience .entries li+li{border-top:1px solid var(--color-border)}
.experience-entry{display:flex;align-items:center;gap:12px;width:100%;min-height:72px;padding:var(--space-4);border:0;background:transparent;color:var(--color-text-primary);font:inherit;text-align:left;cursor:pointer}
.experience-entry:focus-visible{outline-offset:-3px}.experience-entry-copy{display:grid;gap:4px;min-width:0;flex:1}.experience-chevron{flex:none;color:var(--color-text-secondary);font-size:20px}
.experience-entry-head{display:flex;justify-content:space-between;gap:12px;align-items:start}
.experience-entry-head strong{overflow-wrap:anywhere}
.experience-entry-head span{flex:none;font-size:12px;font-weight:700}
.experience-status--confirmed{color:var(--color-success)}.experience-status--pending{color:var(--color-warning)}
.experience-meta{color:var(--color-text-secondary);font-size:12px;overflow-wrap:anywhere}
.experience-editor{margin-top:var(--space-4);scroll-margin-top:var(--space-4)}
.experience-editor h2{font-size:var(--text-section)}
.experience-source summary{cursor:pointer;color:var(--color-primary-strong)}
.experience-source small{display:block;margin-top:var(--space-2);overflow-wrap:anywhere}
.experience-save-note{margin:var(--space-2) 0;color:var(--color-text-secondary);font-size:12px}
.experience-manage{margin-top:var(--space-3);padding-top:var(--space-3);border-top:1px solid var(--color-border)}
.experience fieldset{display:grid;gap:.6rem;border:0;margin:0;padding:0;min-width:0}
.experience label{display:grid;gap:.25rem;margin:.35rem 0}
.experience .button-row{flex-wrap:wrap}
.experience .button-row .button{min-width:135px}
@media(max-width:390px){.experience .button-row .button{width:100%}}
</style>
