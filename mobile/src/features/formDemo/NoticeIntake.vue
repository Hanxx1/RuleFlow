<script setup lang="ts">
import {computed,defineAsyncComponent,onMounted,ref,shallowRef} from 'vue'
import {useImportDraftStore} from '../imports/draftStore'
import {analyzeNotice,applyNotice,isExtendedOriginal,isLegacyXls,isPdfAttachment,legacyXlsHint,matchAttachment,noticeTargetMatches,pdfAttachmentHint,preserveAttachmentKeys,readNotice,
  suggestedTarget,type AttachmentMatch,type NoticeEvidence,type NoticeRequirements,type NoticeSelection} from './noticeIntake'
import GenericMappingReview from './GenericMappingReview.vue'
import {canWriteMapping,genericScenario,mappedFields,type GenericForm,type GenericMapping,type GenericMappingSelection} from './genericForm'

type FileRole = 'form' | 'proof' | 'instructions' | 'school' | 'unknown'
const props = defineProps<{busy:boolean; progress:Record<string,'editing'|'exported'>}>()
const emit = defineEmits<{
  (event:'invalidate'):void
  (event:'accept',value:NoticeSelection):void
}>()
const OriginalCopyEditor = defineAsyncComponent(()=>import('./OriginalCopyEditor.vue'))
const extended = shallowRef<File>()
const draft = useImportDraftStore()
const hasImportedDraft = Boolean(draft.text.trim() || draft.files.length)
const text = ref(draft.text)
const source = ref('导入的通知正文')
const files = ref<File[]>([...draft.files])
const matches = ref<AttachmentMatch[]>([])
const attachmentKeys = ref<string[]>([])
let serial = 0
const noticeIndex = ref<number>()
const roles = ref<Record<number,FileRole>>({})
const scopes = ref<Record<number,string>>({})
const selected = ref(-1)
const inspected = ref<NoticeRequirements>()
const acknowledged = ref(false)
const competitionFill = ref(false)
const accepted = ref(false)
const loading = ref(false)
const error = ref('')
const pendingMapping = shallowRef<GenericForm>()
const showInputs = ref(true)
const reviewExpanded = ref(false)
const disabled = computed(()=>loading.value || props.busy)
const noticeFiles = computed(()=>files.value.flatMap((file,index)=>
  /\.(txt|docx)$/i.test(file.name) && !matches.value[index]?.scenario ? [{index,name:file.name}] : []))
const attachments = computed(()=>matches.value.flatMap((match,index)=>
  index===noticeIndex.value ? [] : [{match,index,role:roles.value[index] || 'unknown'}]))
const targets = computed(()=>attachments.value.flatMap(({match,index,role})=>
  role==='form' || (role==='unknown' && !!match.sha256)
    ? [{id:index,name:match.name,title:match.scenario?.title}] : []))
const formIndexes = computed(()=>attachments.value.flatMap(({match,index,role})=>role==='form' && match.sha256 ? [index] : []))
const labels = {length:'字数校验',filename:'文件名',photo:'打印后贴照',review:'待人工核对'}
const roleLabels: Record<FileRole,string> = {
  form:'申请人填写',proof:'另附证明',instructions:'须知',school:'校方填写',unknown:'待确认用途',
}
const ruleEvidence = computed(()=>inspected.value?.evidence.filter(item=>item.kind!=='review') || [])
const scopeById = computed(()=>new Map(ruleEvidence.value.map(item=>{
  const suggestion = suggestedTarget(item,targets.value)
  return [item.id,scopes.value[item.id] ?? (suggestion===undefined?'':String(suggestion))]
})))
const unassigned = computed(()=>ruleEvidence.value.some(item=>scopeById.value.get(item.id)===''))
const manualReviews = computed(()=>inspected.value?.evidence.filter(item=>
  item.kind==='review' || scopeById.value.get(item.id)==='manual').length || 0)
const candidate = computed(()=>{
  const match = matches.value[selected.value]
  if (!match || !inspected.value || !formIndexes.value.includes(selected.value)) return undefined
  const manualIds = new Set(inspected.value.evidence.filter(item=>{
    if (item.kind!=='review') return false
    const {references,named} = noticeTargetMatches(item,targets.value)
    return references.length ? references.some(target=>target.id===selected.value) : !named
  }).map(item=>item.id))
  const requirements = analyzeNotice(text.value,clause=>{
    if (manualIds.has(clause.id)) return true
    const scope = scopeById.value.get(clause.id)
    return scope===String(selected.value) || scope==='all'
  })
  const effective = match.scenario ? applyNotice(match.scenario,requirements) : undefined
  return {scenario:effective?.scenario,conflict:effective?.conflict || '',requirements,attachment:match.name}
})

function pauseForm() {
  extended.value = undefined
  acknowledged.value = false
  accepted.value = false
  pendingMapping.value = undefined
  reviewExpanded.value = false
  emit('invalidate')
}

function invalidate() {
  inspected.value = undefined
  competitionFill.value = false
  selected.value = -1
  scopes.value = {}
  error.value = ''
  pauseForm()
}

async function setNotice(file: File,index?: number) {
  try {
    const content = await readNotice(file)
    text.value = content
    source.value = file.name
    noticeIndex.value = index
  } catch (problem) {
    error.value = problem instanceof Error ? problem.message : '通知读取失败。'
  }
}

async function loadNotice(file: File,index?: number) {
  invalidate()
  loading.value = true
  try { await setNotice(file,index) } finally { loading.value = false }
}

async function inventory() {
  loading.value = true
  try {
    if (files.value.length>10) throw Error('每次最多核对 10 个文件。')
    const next = await Promise.all(files.value.map(async file=>{
      if (!/\.(docx|xls|xlsx|pdf|png|jpe?g)$/i.test(file.name)) return {name:file.name}
      try { return await matchAttachment(file) } catch { return {name:file.name,error:'本机无法核验此文件。'} }
    }))
    const keys = preserveAttachmentKeys(matches.value,attachmentKeys.value,next,()=>`local:${serial++}`)
    const oldRoles = new Map(attachmentKeys.value.map((id,index)=>[id,roles.value[index]]))
    roles.value = Object.fromEntries(next.flatMap((match,index)=>{
      const role = oldRoles.get(keys[index]) || (match.scenario ? 'form' : undefined)
      return role ? [[index,role]] : []
    }))
    matches.value = next
    attachmentKeys.value = keys
    if (text.value.trim()) return
    const txt = noticeFiles.value.filter(item=>/\.txt$/i.test(item.name))
    const namedWord = noticeFiles.value.filter(item=>/(通知|公告|通告).*\.docx$/i.test(item.name))
    const suggested = txt.length===1 ? txt[0] : !txt.length && namedWord.length===1 ? namedWord[0] : undefined
    if (suggested) await setNotice(files.value[suggested.index],suggested.index)
  } catch (problem) {
    error.value = problem instanceof Error ? problem.message : '附件核对失败。'
  } finally {
    loading.value = false
  }
}
onMounted(inventory)

function chooseNotice(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) void loadNotice(file)
}

function chooseImportedNotice(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (!value) return
  const index = Number(value)
  void loadNotice(files.value[index],index)
}

function chooseAttachments(event: Event) {
  const next = Array.from((event.target as HTMLInputElement).files || [])
  if (next.length>10) {
    error.value = '每次最多核对 10 个文件。'
    return
  }
  invalidate()
  noticeIndex.value = undefined
  files.value = next
  void inventory()
}

function inspect() {
  invalidate()
  if (!text.value.trim() || text.value.length>30_000) {
    error.value = '请提供不超过 30,000 字的通知正文。'
    return
  }
  if (files.value.length>10) {
    error.value = '每次最多核对 10 个文件。'
    return
  }
  inspected.value = analyzeNotice(text.value)
  showInputs.value = false
  if (formIndexes.value.length===1) selected.value = formIndexes.value[0]
}

function changeRole(index: number,event: Event) {
  roles.value[index] = (event.target as HTMLSelectElement).value as FileRole
  if (!formIndexes.value.includes(selected.value)) selected.value = formIndexes.value.length===1 ? formIndexes.value[0] : -1
  scopes.value = {}
  pauseForm()
}

function setScope(item: NoticeEvidence,event: Event) {
  scopes.value[item.id] = (event.target as HTMLSelectElement).value
  pauseForm()
}

function pick(index: number) {
  selected.value = index
  pauseForm()
}

async function accept(mappingSelection?:GenericMappingSelection) {
  const current = candidate.value
  if (disabled.value || accepted.value || !current || current.conflict || !acknowledged.value ||
      unassigned.value || inspected.value?.competition && !competitionFill.value) return
  const index = selected.value
  const key = attachmentKeys.value[index]
  if (isExtendedOriginal(files.value[index].name)) {
    extended.value = files.value[index]
    accepted.value = true
    return
  }
  let scenario = current.scenario
  let mapping:GenericMapping | undefined
  let exportBlocked = ''
  if (!scenario) {
    const form = pendingMapping.value
    if (!mappingSelection) {
      const file = files.value[index]
      const expected = {sha256:matches.value[index].sha256!,size:file.size}
      loading.value = true
      error.value = ''
      try {
        const result = await matchAttachment(file,expected,true)
        if (!result.generic) throw Error(result.error || '无法核对原表位置。')
        pendingMapping.value = result.generic
      } catch (problem) {
        error.value = problem instanceof Error ? problem.message : '无法核对原表位置。'
      } finally {
        loading.value = false
      }
      return
    }
    if (!form) return
    mapping = {form,...mappingSelection}
    if (!mappedFields(mapping).length || mappedFields(mapping).some(item=>!item.choice)) return
    const effective = applyNotice(genericScenario(mapping,current.requirements.physicalPhoto),current.requirements)
    scenario = effective.scenario
    exportBlocked = effective.conflict ||
      (!canWriteMapping(mapping) ? '还有无法安全写入的字段，请在原件中核对填写清单。' : '')
  }
  pendingMapping.value = undefined
  accepted.value = true
  emit('accept',{id:mapping ? key+':'+JSON.stringify([mapping.section,mappedFields(mapping).map(item=>item.choice)]) : key,
    progressId:key,noticeText:text.value,scenario,requirements:current.requirements,attachment:current.attachment,
    manualReviews:manualReviews.value,genericMapping:mapping,exportBlocked})
}
</script>

<template>
  <section class="intake" aria-label="通知与附件">
    <h2>{{ pendingMapping ? '核对字段位置' : inspected ? '核对通知与附件' : '准备通知和申请表' }}</h2>
    <button v-if="inspected && (!pendingMapping || reviewExpanded)" type="button" @click="showInputs=!showInputs">{{ showInputs?'收起通知与原件输入':'查看或修改通知与原件' }}</button>
    <div v-show="showInputs">
    <p v-if="hasImportedDraft">已带入当前导入草稿中的文字或文件，请先核对。</p>
    <label v-if="noticeFiles.length">从已选文件指定通知正文
      <select :value="noticeIndex ?? ''" :disabled="disabled" @change="chooseImportedNotice">
        <option value="" disabled>选择已导入的通知文件</option>
        <option v-for="file in noticeFiles" :key="file.index" :value="file.index">{{ file.name }}</option>
      </select>
    </label>
    <label>通知正文（与通知文件二选一）<textarea v-model="text" :disabled="disabled" rows="4" maxlength="30000" @input="source='手动编辑的通知正文'; invalidate()"></textarea></label>
    <label class="file-picker intake-picker"><input type="file" accept=".txt,.docx" :disabled="disabled" @change="chooseNotice"><span><b>选择通知文件</b><small>TXT 或 DOCX；也可直接填写上方正文</small></span></label>
    <label class="file-picker intake-picker"><input type="file" multiple accept=".docx,.xlsx,.xls,.pdf,.png,.jpg,.jpeg" :disabled="disabled" @change="chooseAttachments"><span><b>选择申请表原件</b><small>填写申请表需提供原件，可选 Word、Excel、PDF 或图片</small></span></label>
    <p v-if="inspected && !formIndexes.length && !inspected.competition" class="intake-hint">要在此填写，请提供可核验的申请表原件。</p>
    <ul v-if="files.length && !inspected" class="intake-files">
      <li v-for="(file,index) in files" :key="index">
        {{ file.name }}<p v-if="isLegacyXls(file.name)">{{ legacyXlsHint }}</p>
        <p v-else-if="isPdfAttachment(file.name)">{{ pdfAttachmentHint }}</p>
      </li>
    </ul>
    <button type="button" class="button button--primary intake-submit" :disabled="disabled" @click="inspect">{{ loading?'正在本机核对…':'核对通知与申请表' }}</button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="inspected && !loading">
      <button v-if="pendingMapping" type="button" class="button button--secondary review-summary" :aria-expanded="reviewExpanded" @click="reviewExpanded=!reviewExpanded">
        通知、附件及规则已核对 · {{ reviewExpanded?'收起摘要':'展开查看或修改' }}
      </button>
      <div v-show="!pendingMapping || reviewExpanded">
      <div v-if="inspected.competitionEvidence">
        <p>该通知可能涉及赛事报名或材料提交，可在日程中跟进。<RouterLink to="/plan/schedule">转到日程安排</RouterLink></p>
        <p>{{ source }} · 第 {{ inspected.competitionEvidence.line }} 行 · {{ inspected.competitionEvidence.text }}</p>
      </div>
      <h3>附件清单</h3>
      <ul v-if="attachments.length">
        <li v-for="{match,index,role} in attachments" :key="index">
          <label v-if="match.sha256 && role==='form'"><input type="radio" name="original" :checked="selected===index" :disabled="disabled" @change="pick(index)"> {{ match.name }} · {{ match.scenario?.title || '写入位置待核对' }}</label>
          <p v-else>{{ match.name }} <template v-if="role==='unknown' || role==='form'">· {{ match.error || '待核对' }}</template></p>
          <small v-if="match.sha256 && role==='form'">{{ progress[attachmentKeys[index]]==='exported'?'已导出':progress[attachmentKeys[index]]==='editing'?'填写中':match.scenario?'原表已核验，可填写':'需对照原表确认位置' }}</small>
          <label>附件用途
            <select :aria-label="'附件用途 · '+match.name" :value="role" :disabled="disabled" @change="changeRole(index,$event)">
              <option v-for="(label,key) in roleLabels" :key="key" :value="key" :disabled="key==='form' && !match.sha256">{{ label }}</option>
            </select>
          </label>
        </li>
      </ul>
      <h3>通知依据</h3>
      <p v-if="!inspected.evidence.length">待核对：未识别到可引用的具体要求，继续前请检查原通知。</p>
      <ol v-else>
        <li v-for="item in inspected.evidence" :key="item.id">
          <small>{{ source }} · 第 {{ item.line }} 行 · {{ labels[item.kind] }}</small><div>{{ item.text }}</div>
          <label v-if="item.kind!=='review' && targets.length">适用附件
            <select :aria-label="'适用附件 · 第 '+item.line+' 行 · '+item.text" :value="scopeById.get(item.id)" :disabled="disabled" @change="setScope(item,$event)">
              <option value="">待确认适用附件</option>
              <option v-for="target in targets" :key="target.id" :value="String(target.id)">{{ target.name }}</option>
              <option v-if="targets.length>1" value="all">全部填写表</option>
              <option value="manual">待人工核对，暂不应用</option>
            </select>
          </label>
        </li>
      </ol>
      <p v-if="unassigned && targets.length && !inspected.competition" role="alert">请确认上方未分配的要求适用哪份附件，或标记待人工核对。</p>
      <p v-if="candidate?.conflict && !inspected.competition" role="alert">{{ candidate.attachment }} · {{ candidate.conflict }}</p>
      <p v-if="!candidate && !inspected.competition" class="intake-hint">请在附件清单中将可填写的原件用途设为“申请人填写”，并选择要填的原件。</p>
      <label v-if="inspected.competition && formIndexes.length">
        <input v-model="competitionFill" type="checkbox" :disabled="disabled" @change="pauseForm">
        本次仍需填写所选报名附件
      </label>
      <template v-if="!inspected.competition || competitionFill">
        <label><input v-model="acknowledged" type="checkbox" :disabled="disabled" @change="accepted=false; extended=undefined; pendingMapping=undefined; emit('invalidate')"> 我已核对通知原文和需人工办理的要求</label>
        <p v-if="!acknowledged" class="intake-hint">继续前请核对通知原文和人工办理要求，并勾选确认。</p>
        <button type="button" class="button button--primary" :disabled="disabled || accepted || !candidate || Boolean(candidate.conflict) || unassigned || !acknowledged" @click="accept()">{{ accepted?'已启用该申请表':'按此通知填写选中原表' }}</button>
      </template>
      </div>
      <GenericMappingReview v-if="pendingMapping && (!inspected.competition || competitionFill)" :key="attachmentKeys[selected]" :form="pendingMapping" :disabled="disabled" @accept="accept"/>
    </template>
    <OriginalCopyEditor v-if="extended" :file="extended" />
  </section>
</template>

<style scoped>
.intake{background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--radius-card);padding:var(--space-4);margin-bottom:1rem}
.intake h2,.intake h3{margin:.25rem 0 .5rem}
.intake label{display:block;margin:.7rem 0;overflow-wrap:anywhere}
.intake textarea{display:block;width:100%;min-height:6rem;margin-top:.3rem;border:1px solid var(--color-border);border-radius:var(--radius-sm);padding:.6rem;font-size:16px}
.intake input[type=file],.intake select{display:block;max-width:100%;margin-top:.3rem}
.intake .intake-picker{display:flex;align-items:center;justify-content:flex-start;min-height:64px;margin:var(--space-2) 0;padding:10px 12px;text-align:left}
.intake-picker b{font-size:13px}
.intake-picker small{font-size:11px}
.intake-files{margin:var(--space-2) 0;padding:0;list-style:none}
.intake-files li{padding:7px 0;border-bottom:1px solid var(--color-border);font-size:12px}
.intake li{margin:.35rem 0;overflow-wrap:anywhere}
.intake small{color:var(--color-text-secondary)}
.intake button:not(.button){background:var(--color-surface-secondary);border:1px solid var(--color-border);border-radius:var(--radius-sm);color:var(--color-text-primary);padding:.55rem .7rem}
.intake .intake-submit{display:block;width:100%;margin-top:var(--space-3);text-align:center}
.review-summary{width:100%;margin-bottom:var(--space-3);text-align:left}
.intake-hint{margin:.4rem 0;color:var(--color-warning);font-size:13px}
.intake [role=alert]{color:var(--color-danger)}
.intake button:disabled{opacity:.55}
</style>
