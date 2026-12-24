<script setup lang="ts" generic="T extends NoticeEvidence">
import {computed} from 'vue'
import type {NoticeEvidence} from './noticeIntake'

const props = defineProps<{items:T[]}>()
const kinds = [
  {id:'length',label:'填写字数'},
  {id:'filename',label:'文件命名'},
  {id:'photo',label:'照片要求'},
] as const
const groups = computed(()=>kinds.map(kind=>({...kind,items:props.items.filter(item=>item.kind===kind.id)}))
  .filter(group=>group.items.length))
const manual = computed(()=>props.items.filter(item=>item.kind==='review'))
</script>

<template>
  <section class="b02-card b02-requirements-card">
    <h2>填写与提交要求</h2>
    <p v-if="!items.length" class="b02-meta">待核对：未识别到可引用的具体要求，继续前请检查原通知。</p>
    <section v-for="group in groups" :key="group.id" class="b02-requirements">
      <h3 v-if="group.id!=='length'">{{ group.label }}</h3>
      <article v-for="item in group.items" :key="item.id" class="b02-requirement">
        <p>{{ item.text }}</p>
        <details class="b02-disclosure b02-evidence">
          <summary>查看依据</summary>
          <small><slot name="reference" :item="item"/></small>
          <p>{{ item.text }}</p>
        </details>
        <slot name="scope" :item="item"/>
      </article>
    </section>
    <details v-if="manual.length" class="b02-disclosure b02-divided">
      <summary>人工办理与核对 · {{ manual.length }} 项</summary>
      <ul class="b02-plain-list">
        <li v-for="item in manual" :key="item.id" class="b02-requirement">
          <p>{{ item.text }}</p>
          <small><slot name="reference" :item="item"/></small>
        </li>
      </ul>
    </details>
    <slot/>
  </section>
</template>
