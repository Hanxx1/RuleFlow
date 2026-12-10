<script setup lang="ts">
defineProps<{item:any}>();
</script>
<template>
  <article class="knowledge-source">
    <small v-if="item.publisher">{{item.publisher}}</small>
    <h3>{{item.title}}</h3>
    <p v-if="item.matched_section" class="section-label">{{item.matched_section}}</p>
    <blockquote>{{item.quote}}</blockquote>
    <details><summary>来源与匹配信息</summary><dl>
      <div><dt>检索方式</dt><dd>{{item.match_type==='local_tfidf_bigram'?'本地文字检索':item.match_type==='fixture_keyword'?'离线样例关键词检索':item.match_type||'未提供'}}</dd></div>
      <div v-if="item.effective_date"><dt>生效时间</dt><dd>{{item.effective_date}}</dd></div>
      <div v-if="item.reference?.locator"><dt>引用定位</dt><dd>{{item.reference.locator}}</dd></div>
      <div v-if="item.reference?.page"><dt>页码</dt><dd>{{item.reference.page}}</dd></div>
      <div v-if="item.reference?.line_ids?.length"><dt>原文行标识</dt><dd>{{item.reference.line_ids.join('、')}}</dd></div>
      <div v-if="item.reference?.document_id"><dt>资料标识</dt><dd>{{item.reference.document_id}}</dd></div>
    </dl><p>检索命中仅供核对，不能据此认定资格或政策适用性。</p></details>
    <slot/>
  </article>
</template>
<style scoped>
.knowledge-source{padding:var(--space-4) 0;border-bottom:1px solid var(--color-border);min-width:0;overflow-wrap:anywhere}
h3{font-size:var(--text-card);margin:4px 0}.section-label,small{color:var(--color-text-secondary)}
blockquote{margin:12px 0;padding-left:12px;border-left:3px solid var(--color-primary);white-space:pre-wrap;line-height:1.7}
summary{cursor:pointer;min-height:44px;display:flex;align-items:center;color:var(--color-primary-strong)}
dl{margin:0}dl div{display:grid;grid-template-columns:80px minmax(0,1fr);gap:8px;padding:5px 0}dt{color:var(--color-text-secondary)}dd{margin:0}
</style>
