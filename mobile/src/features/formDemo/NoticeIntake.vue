<script setup lang="ts">
import {computed,defineAsyncComponent,onMounted,ref,shallowRef} from 'vue'
import {useImportDraftStore} from '../imports/draftStore'
import {analyzeNotice,applyNotice,isExtendedOriginal,isLegacyXls,isPdfAttachment,legacyXlsHint,matchAttachment,noticeTargetMatches,pdfAttachmentHint,preserveAttachmentKeys,readNotice,
  suggestedTarget,type AttachmentMatch,type NoticeEvidence,type NoticeRequirements,type NoticeSelection} from './noticeIntake'
import GenericMappingReview from './GenericMappingReview.vue'
import FormFileRow from './FormFileRow.vue'
import FormNoticeRequirements from './FormNoticeRequirements.vue'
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
const disabled = computed(()=>loading.value || props.busy)
const noticeFiles = computed(()=>files.value.flatMap((file,index)=>
  /\.(txt|docx)$/i.test(file.name) && !matches.value[index]?.scenario ? [{index,name:file.name}] : []))
const attachments = computed(()=>matches.value.flatMap((match,index)=>
  index===noticeIndex.value ? [] : [{match,index,role:roles.value[index] || 'unknown'}]))
const targets = computed(()=>attachments.value.flatMap(({match,index,role})=>
  role==='form' || (role==='unknown' && !!match.sha256)
    ? [{id:index,name:match.name,title:match.scenario?.title}] : []))
const formIndexes = computed(()=>attachments.value.flatMap(({match,index,role})=>role==='form' && match.sha256 ? [index] : []))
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
  <section class="b02-local-intake" aria-label="通知与附件">
    <details class="b02-disclosure b02-intake-context" :open="!pendingMapping">
      <summary v-show="pendingMapping">查看或修改通知、附件及要求</summary>
      <section class="b02-card b02-attachments" :class="{'b02-attachments--review':inspected && !loading}">
        <h2 v-if="inspected && !loading">附件清单</h2>
        <details class="b02-disclosure b02-source" :open="!inspected">
        <summary>{{ inspected ? '修改原件' : '添加通知与附件' }}</summary>
        <p v-if="hasImportedDraft" class="b02-meta">已带入当前导入草稿中的文字或文件，请先核对。</p>
        <p v-else class="b02-meta">粘贴通知正文或选择通知文件，再选取申请表原件。</p>
        <label v-if="noticeFiles.length" class="b02-control">从已选文件指定通知正文
          <select :value="noticeIndex ?? ''" :disabled="disabled" @change="chooseImportedNotice">
            <option value="" disabled>选择已导入的通知文件</option>
            <option v-for="file in noticeFiles" :key="file.index" :value="file.index">{{ file.name }}</option>
          </select>
        </label>
        <label class="b02-control">通知正文
          <textarea v-model="text" :disabled="disabled" rows="4" maxlength="30000" @input="source='手动编辑的通知正文'; invalidate()"></textarea>
        </label>
        <label class="file-picker intake-picker">
          <input type="file" accept=".txt,.docx" :disabled="disabled" @change="chooseNotice">
          <span><b>选择通知文件</b><small>TXT 或 DOCX</small></span>
        </label>
        <label class="file-picker intake-picker">
          <input type="file" multiple accept=".docx,.xlsx,.xls,.pdf,.png,.jpg,.jpeg" :disabled="disabled" @change="chooseAttachments">
          <span><b>选择申请表原件</b><small>Word、Excel、PDF 或图片</small></span>
        </label>
        <ul v-if="files.length && !inspected" class="b02-plain-list">
          <li v-for="(file,index) in files" :key="index" class="b02-list-row">
            <FormFileRow :name="file.name" :description="isLegacyXls(file.name) ? legacyXlsHint : isPdfAttachment(file.name) ? pdfAttachmentHint : undefined"/>
          </li>
        </ul>
        <button type="button" class="button button--primary button--block" :disabled="disabled" @click="inspect">{{ loading?'正在本机核对…':'核对通知与申请表' }}</button>
        </details>
        <template v-if="inspected && !loading">
          <ul v-if="attachments.length" class="b02-plain-list">
            <li v-for="{match,index,role} in attachments" :key="index" class="b02-list-row">
              <FormFileRow :name="match.name" :description="match.sha256 && role==='form'
                ? match.scenario?.title
                : role==='unknown' || role==='form' ? match.error : undefined">
                <span v-if="match.sha256 && role==='form'" class="b02-tag"
                  :class="progress[attachmentKeys[index]] || match.scenario ? 'b02-tag--green' : 'b02-tag--warning'">
                  {{ progress[attachmentKeys[index]]==='exported' ? '已导出' : progress[attachmentKeys[index]]==='editing' ? '填写中' : match.scenario ? '原表已核验' : '位置待核对' }}
                </span>
                <span v-else-if="role==='unknown' || role==='form'" class="b02-tag b02-tag--warning">待核对</span>
              </FormFileRow>
              <label class="b02-control b02-control--inline">附件用途
                <select :aria-label="'附件用途 · '+match.name" :value="role" :disabled="disabled" @change="changeRole(index,$event)">
                  <option v-for="(label,key) in roleLabels" :key="key" :value="key" :disabled="key==='form' && !match.sha256">{{ label }}</option>
                </select>
              </label>
              <label v-if="match.sha256 && role==='form'" class="b02-choice">
                <input type="radio" name="original" :aria-label="'选为填写原件 · '+match.name" :checked="selected===index" :disabled="disabled" @change="pick(index)">
                <span>{{ selected===index ? '已选为填写原件' : '选为填写原件' }}</span>
              </label>
            </li>
          </ul>
          <p v-if="!formIndexes.length && !inspected.competition" class="b02-meta">要在此填写，请提供可核验的申请表原件。</p>
        </template>
      </section>

      <template v-if="inspected && !loading">
        <FormNoticeRequirements :items="inspected.evidence">
          <template #reference="{item}">{{ source }} · 第 {{ item.line }} 行</template>
          <template #scope="{item}">
            <label v-if="targets.length" class="b02-control b02-control--inline">适用附件
              <select :aria-label="'适用附件 · 第 '+item.line+' 行 · '+item.text" :value="scopeById.get(item.id)" :disabled="disabled" @change="setScope(item,$event)">
                <option value="">待确认适用附件</option>
                <option v-for="target in targets" :key="target.id" :value="String(target.id)">{{ target.name }}</option>
                <option v-if="targets.length>1" value="all">全部填写表</option>
                <option value="manual">待人工核对，暂不应用</option>
              </select>
            </label>
          </template>
          <details v-if="inspected.competitionEvidence" class="b02-disclosure b02-divided">
            <summary>查看赛事报名或材料提交依据</summary>
            <p>{{ source }} · 第 {{ inspected.competitionEvidence.line }} 行 · {{ inspected.competitionEvidence.text }}</p>
            <RouterLink to="/plan/schedule">转到日程安排</RouterLink>
          </details>
        </FormNoticeRequirements>

        <section class="b02-intake-confirm" aria-label="确认通知与附件">
          <p v-if="unassigned && targets.length && !inspected.competition" class="b02-warning b02-inline-notice" role="alert">请确认上方未分配的要求适用哪份附件，或标记待人工核对。</p>
          <p v-if="candidate?.conflict && !inspected.competition" role="alert">{{ candidate.attachment }} · {{ candidate.conflict }}</p>
          <label v-if="inspected.competition && formIndexes.length" class="b02-choice">
            <input v-model="competitionFill" type="checkbox" :disabled="disabled" @change="pauseForm">
            <span>本次仍需填写所选报名附件</span>
          </label>
          <template v-if="!inspected.competition || competitionFill">
            <p v-if="!candidate && !inspected.competition" class="b02-meta">请将可填写的原件用途设为“申请人填写”，并选择要填的原件。</p>
            <label class="b02-choice">
              <input v-model="acknowledged" type="checkbox" :disabled="disabled" @change="accepted=false; extended=undefined; pendingMapping=undefined; emit('invalidate')">
              <span>我已核对通知原文和需人工办理的要求</span>
            </label>
            <button type="button" class="button button--primary button--block" :disabled="disabled || accepted || !candidate || Boolean(candidate.conflict) || unassigned || !acknowledged" @click="accept()">{{ accepted?'已启用该申请表':'按此通知填写选中原表' }}</button>
          </template>
        </section>
      </template>
    </details>
    <p v-if="error" role="alert" class="b02-message">{{ error }}</p>
    <GenericMappingReview v-if="pendingMapping && inspected && !loading && (!inspected.competition || competitionFill)" :key="attachmentKeys[selected]" :form="pendingMapping" :disabled="disabled" @accept="accept"/>
    <OriginalCopyEditor v-if="extended" :file="extended" />
  </section>
</template>
