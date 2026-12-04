<script setup lang="ts">
import {courseMaterialLabels, useCourseMaterialReadState, type CourseMaterialReader} from './courseMaterialReadState';
const props = defineProps<{ownerId: string; courseId: string; revision: number;
  enabled: boolean; unavailable: boolean; reader?: CourseMaterialReader}>();
const {items, hits, query, error, phase, searching, searched, available, notice, refresh, search} = useCourseMaterialReadState(props);
defineExpose({items, phase, available, refresh});
</script>

<template>
  <section class="material-reader" aria-labelledby="course-material-heading" :aria-busy="phase==='loading'||searching">
    <h2 id="course-material-heading">课程资料</h2>
    <p v-if="phase==='unavailable'" role="status">{{notice}}</p>
    <template v-else>
      <button type="button" class="button button--secondary" :disabled="!available||phase==='loading'" @click="refresh">刷新资料</button>
      <p v-if="phase==='loading'" role="status">正在核验本课程的资料…</p>
      <p v-if="error" role="alert">{{error}}</p>
      <template v-if="phase==='ready'">
        <p v-if="!items.length" role="status">本次查询未返回已关联资料。</p>
        <ul v-else><li v-for="item in items" :key="item.documentId"><strong>{{item.title||'未命名资料'}}</strong><p>{{courseMaterialLabels[item.status]}}</p><slot name="item-actions" :item="item" /></li></ul>
        <slot name="actions" />
        <form @submit.prevent="search">
          <label>在本课程资料中检索<input v-model="query" type="search" maxlength="200" :disabled="!items.some(item=>item.status==='valid')"></label>
          <button class="button button--secondary" type="submit" :disabled="searching||!query.trim()||!items.some(item=>item.status==='valid')">检索</button>
        </form>
        <p v-if="searching" role="status">正在检索…</p>
        <p v-else-if="searched&&!hits.length" role="status">本次检索无匹配结果，不能据此判断没有相关要求。</p>
        <ul v-if="hits.length" aria-label="课程资料检索结果"><li v-for="item in hits" :key="item.documentId"><strong>{{item.title||'未命名资料'}}</strong><template v-if="item.evidence?.trim()"><p class="excerpt">{{item.excerpt}}</p><p class="source">来源文字（正式依据待核对）：{{item.evidence}}</p></template><p v-else>检索命中来源待核对，暂不展示正文。</p></li></ul>
      </template>
    </template>
  </section>
</template>

<style scoped>
.material-reader{min-width:0;overflow-wrap:anywhere}.material-reader h2{font-size:18px}.material-reader p{line-height:1.7}.material-reader ul{padding-left:20px}.material-reader li{padding:10px 0}.material-reader form{display:flex;flex-wrap:wrap;align-items:end;gap:10px;margin-top:16px}.material-reader label{display:grid;gap:6px;flex:1;min-width:0}.material-reader input{box-sizing:border-box;width:100%;min-width:0;padding:10px;border:1px solid #a5bdb3;border-radius:8px;font:inherit}.excerpt{white-space:pre-wrap}.source{font-size:12px;color:#526b68}[role=alert]{color:#a12c2c}
</style>
