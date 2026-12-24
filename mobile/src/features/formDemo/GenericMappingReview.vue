<script setup lang="ts">
import {computed,onMounted,ref} from 'vue'
import FormFileRow from './FormFileRow.vue'
import {canWriteMapping,mappedFields,mappingCandidates,suggestedChoice,type GenericForm,type GenericMappingSelection} from './genericForm'

const props = defineProps<{form:GenericForm;disabled:boolean;presets?:GenericMappingSelection[]}>()
const emit = defineEmits<{accept:[selection:GenericMappingSelection]}>()
const section = ref('')
const fields = computed(()=>mappingCandidates(props.form,section.value))
const suggested = ()=>Object.fromEntries(fields.value.map(({id,candidates})=>[id,suggestedChoice(candidates)]))
const choices = ref(suggested())
const confirmed = ref(false)
const school = ref('')
const mapping = computed(()=>({form:props.form,choices:choices.value,section:section.value || undefined}))
const reviewedFields = computed(()=>mappedFields(mapping.value))
const complete = computed(()=>fields.value.length>0 && reviewedFields.value.every(item=>item.choice))
const positionCount = computed(()=>reviewedFields.value.filter(item=>item.slot).length)
function chooseSection(event:Event) {
  section.value = (event.target as HTMLSelectElement).value
  choices.value = suggested()
  confirmed.value = false
}
function restore(index:number) {
  const preset = props.presets?.[index]
  if (!preset) return
  section.value = preset.section || ''
  choices.value = {...preset.choices}
  confirmed.value = false
}
const heading = ref<HTMLElement>()
onMounted(()=>heading.value?.scrollIntoView({block:'start'}))
const vInitialOpen = {mounted(el:HTMLDetailsElement, binding:{value:boolean}) { el.open=binding.value }}
const writable = computed(()=>canWriteMapping(mapping.value))
</script>

<template>
  <fieldset class="b02-mapping" :disabled="disabled">
    <legend class="b02-sr-only">核对字段位置</legend>
    <section class="b02-card b02-mapping-original">
    <h2 ref="heading">核对字段位置</h2>
    <FormFileRow :name="form.name" description="本次选中的原件"/>
    <p class="b02-meta">请对照原件核对写入位置和填写角色，并检查未识别字段及已有内容。</p>

    <label v-if="presets?.length" class="b02-control">恢复已保存的字段位置
      <select @change="restore(Number(($event.target as HTMLSelectElement).value))">
        <option value="-1">选择草稿</option>
        <option v-for="(preset,i) in presets" :key="i" :value="i">{{ form.sections.find(s=>s.id===preset.section)?.label || '整表' }} · 草稿 {{ i+1 }}</option>
      </select>
    </label>
    <label v-if="form.sections.length" class="b02-control">填写分区
      <select :value="section" @change="chooseSection">
        <option value="">请选择本次填写的分区</option>
        <option v-for="item in form.sections" :key="item.id" :value="item.id">{{ item.label }}</option>
      </select>
    </label>

    </section>
    <div v-if="fields.length" class="b02-position-count" aria-live="polite">
      <div><strong>已选择写入位置</strong><b>{{ positionCount }} / {{ fields.length }}</b></div>
      <progress :value="positionCount" :max="fields.length" aria-label="写入位置选择数量"/>
      <small>选择数量不代表位置正确或可安全写入。</small>
    </div>
    <section v-if="fields.length || form.manual.length" class="b02-card b02-mapping-fields">
    <h3 v-if="fields.length" class="b02-group-title">原表字段</h3>
    <details v-for="({id,candidates},index) in fields" :key="id" class="b02-disclosure b02-divided b02-mapping-field" v-initial-open="!reviewedFields[index].choice">
      <summary>
        <strong>{{ candidates[0].field.label }}</strong>
        <span v-if="reviewedFields[index].choice==='manual'" class="b02-tag">留给人工</span>
        <span v-else-if="reviewedFields[index].slot" class="b02-tag b02-tag--green">已选位置</span>
        <span v-else class="b02-tag b02-tag--warning">待核对</span>
      </summary>
      <label class="b02-control">写入位置
        <select v-model="choices[id]" :aria-label="'写入位置 · '+candidates[0].field.label" @change="confirmed=false">
          <option value="">待核对</option>
          <option v-for="(item,optionIndex) in candidates" :key="optionIndex" :value="String(optionIndex)" :disabled="!item.slot">
            {{ item.label }} · {{ item.slot ? item.slot.where : item.where+'（位置待核对）' }}
          </option>
          <option value="manual">留给人工填写</option>
        </select>
      </label>
      <small>{{ reviewedFields[index].where }}</small>
    </details>
    <details v-if="form.manual.length" class="b02-disclosure b02-divided">
      <summary>查看保留的原文区域</summary>
      <ul><li v-for="(item,index) in form.manual" :key="index">{{ item.where }} · {{ item.text }}</li></ul>
    </details>

    </section>
    <div class="b02-card b02-mapping-confirm">
      <h3>确认与填写</h3>
      <details v-if="complete && !writable" class="b02-disclosure b02-warning-disclosure">
        <summary>
          <img src="/assets/icons/status/icon_warning.svg" width="17" height="17" alt="">
          <strong>部分字段需人工核对</strong><span>查看说明</span>
        </summary>
        <p>部分字段需手工填写或位置重叠，可在填写清单中核对后手工填入原件。</p>
      </details>
      <label class="b02-control">原件适用学校全称
        <small>从个人画像补录时填写</small>
        <input v-model="school" maxlength="100" @input="confirmed=false">
      </label>
      <label class="b02-choice"><input v-model="confirmed" type="checkbox"> <span>我已对照原表确认写入位置和需人工核对的要求</span></label>
      <button type="button" class="button button--primary button--block" :disabled="!complete || !confirmed" @click="emit('accept',{choices:{...choices},section:mapping.section,school:school.trim()})">
        使用已核对的位置填写
      </button>
    </div>
  </fieldset>
</template>
