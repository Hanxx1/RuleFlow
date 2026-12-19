<script setup lang="ts">
import {courseMaterialLabels, useCourseMaterialReadState, type CourseMaterialReader} from './courseMaterialReadState';
const props = defineProps<{ownerId: string; courseId: string; revision: number;
  enabled: boolean; unavailable: boolean; reader?: CourseMaterialReader}>();
const {items, hits, query, error, phase, searching, searched, available, notice, refresh, search} = useCourseMaterialReadState(props);
defineExpose({items, phase, available, refresh});
</script>

<template>
  <section class="material-reader" aria-labelledby="course-material-heading" :aria-busy="phase==='loading'||searching">
    <div class="material-reader__head">
      <h2 id="course-material-heading">课程资料</h2>
      <button v-if="phase!=='unavailable'" type="button" class="button button--small button--secondary" :disabled="!available||phase==='loading'" @click="refresh">刷新资料</button>
    </div>
    <div v-if="phase==='unavailable'" class="material-reader__notice" role="status">
      <strong>暂时无法在这里查看课程资料</strong>
      <p>{{notice}}</p>
    </div>
    <template v-else>
      <p v-if="phase==='loading'" role="status">正在核验本课程的资料…</p>
      <p v-if="error" role="alert">{{error}}</p>
      <template v-if="phase==='ready'">
        <p v-if="!items.length" role="status">本次查询未返回已关联资料。</p>
        <ul v-else class="material-reader__list"><li v-for="item in items" :key="item.documentId"><strong>{{item.title||'未命名资料'}}</strong><p>{{courseMaterialLabels[item.status]}}</p><slot name="item-actions" :item="item" /></li></ul>
        <slot name="actions" />
        <form class="material-reader__search" @submit.prevent="search">
          <label>在本课程资料中检索<input v-model="query" type="search" maxlength="200" :disabled="!items.some(item=>item.status==='valid')"></label>
          <button class="button button--secondary" type="submit" :disabled="searching||!query.trim()||!items.some(item=>item.status==='valid')">检索</button>
        </form>
        <p v-if="searching" role="status">正在检索…</p>
        <p v-else-if="searched&&!hits.length" role="status">本次检索无匹配结果，不能据此判断没有相关要求。</p>
        <ul v-if="hits.length" class="material-reader__list material-reader__hits" aria-label="课程资料检索结果"><li v-for="item in hits" :key="item.documentId"><strong>{{item.title||'未命名资料'}}</strong><template v-if="item.evidence?.trim()"><p class="excerpt">{{item.excerpt}}</p><p class="source">来源文字（正式依据待核对）：{{item.evidence}}</p></template><p v-else>检索命中来源待核对，暂不展示正文。</p></li></ul>
      </template>
    </template>
  </section>
</template>

<style scoped>
.material-reader{min-width:0;overflow-wrap:anywhere}
.material-reader__head{display:flex;align-items:center;justify-content:space-between;gap:var(--space-3)}
.material-reader h2{margin:0;font-size:var(--text-card)}
.material-reader p{line-height:1.6}
.material-reader__notice{margin:var(--space-3) 0 0;padding:var(--space-3);border-radius:var(--radius-sm);background:var(--color-surface-secondary);color:var(--color-text-secondary)}
.material-reader__notice strong{display:block;color:var(--color-text-primary);font-size:13px}
.material-reader__notice p{margin-top:3px;font-size:12px}
.material-reader__list{margin:var(--space-3) 0 0;padding:0;list-style:none}
.material-reader__list li{padding:var(--space-3) 0;border-top:1px solid var(--color-border)}
.material-reader__list strong{display:block;overflow-wrap:anywhere}
.material-reader__list p{margin:4px 0 0}
.material-reader__search{display:flex;flex-wrap:wrap;align-items:end;gap:var(--space-3);margin-top:var(--space-4);padding-top:var(--space-4);border-top:1px solid var(--color-border)}
.material-reader label{display:grid;gap:6px;flex:1;min-width:0}
.material-reader input{box-sizing:border-box;width:100%;min-width:0;padding:10px;border:1px solid var(--color-border);border-radius:var(--radius-sm);font:inherit}
.excerpt{white-space:pre-wrap}
.source{font-size:12px;color:var(--color-text-secondary)}
[role=alert]{color:var(--color-danger)}
</style>
