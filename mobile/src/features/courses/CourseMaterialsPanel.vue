<script setup lang="ts">
import type {CourseMaterialClient} from './courseMaterialClient';
import {materialStatusLabels, useCourseMaterialPanel} from './courseMaterialPanelState';

const props = defineProps<{ownerId: string; courseId: string; client?: CourseMaterialClient}>();
const {items, choices, hits, query, selected, removing, message, loading, search, update} = useCourseMaterialPanel(props);
</script>

<template>
  <section class="materials" aria-label="课程资料">
    <h2>课程资料</h2>
    <p v-if="!client">{{ message }}</p>
    <template v-else>
      <p v-if="message" role="status">{{ message }}</p>
      <form @submit.prevent="search"><label>搜索本课资料<input v-model="query" type="search" maxlength="120"></label>
        <button class="button button--secondary" type="submit" :disabled="loading || !query.trim()">检索</button></form>
      <p v-if="query.trim() && !hits.length && !loading" role="status">本课没有找到相关依据。</p>
      <ul v-if="hits.length" aria-label="检索结果"><li v-for="hit in hits" :key="hit.documentId">
        <strong>{{ hit.title }}</strong><p>{{ hit.excerpt }}</p><p>依据：{{ hit.evidence || '待核对' }}</p>
      </li></ul>
      <p v-if="!items.length && !loading">本课尚未关联资料。</p>
      <ul aria-label="已关联资料"><li v-for="item in items" :key="item.documentId">
        <strong>{{ item.title }}</strong><span>{{ materialStatusLabels[item.status] }}</span>
        <details v-if="item.status === 'valid' && item.excerpt"><summary>查看原文</summary>
          <p>{{ item.excerpt }}</p><p>依据：{{ item.evidence || '待核对' }}</p></details>
        <div v-if="removing === item.documentId"><p>解除本课关联后，共享原件及其他课程关联仍保留。</p>
          <button class="button button--secondary" type="button" @click="removing = ''">取消</button>
          <button class="button button--secondary" type="button" :disabled="loading" @click="update(false, item.documentId)">确认解除</button></div>
        <button v-else class="button button--secondary" type="button" :disabled="loading" @click="removing = item.documentId">解除关联</button>
      </li></ul>
      <form v-if="choices.length" @submit.prevent="update(true, selected)"><label>选择资料
        <select v-model="selected"><option value="">请选择</option>
          <option v-for="item in choices" :key="item.documentId" :value="item.documentId">{{ item.title }}</option>
        </select></label><button class="button button--secondary" :disabled="loading || !selected">关联到本课</button></form>
    </template>
  </section>
</template>

<style scoped>
.materials{display:grid;gap:14px;padding:16px;border:1px solid #dce8e2;border-radius:16px;background:white}
.materials h2,.materials p{margin:0}.materials form{display:flex;gap:8px;align-items:end;flex-wrap:wrap}
.materials label{display:grid;gap:6px;flex:1 1 180px}.materials input,.materials select{width:100%;box-sizing:border-box;min-height:44px;padding:8px;border:1px solid #a5bdb3;border-radius:8px;background:white;color:#244a3e;font:inherit}
.materials ul{list-style:none;margin:0;padding:0}.materials li{display:grid;gap:8px;border-top:1px solid #dce8e2;padding:12px 0}
.materials li>button{justify-self:start}.materials li>span{font-size:13px;color:#285e50}
</style>
