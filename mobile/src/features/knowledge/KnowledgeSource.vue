<script setup lang="ts">
import {computed} from 'vue';
import {documentTone,highlightedText} from './knowledgePresentation';
const props=defineProps<{item:any;query?:string}>();
const identifiers=computed(()=>[
  {label:'原文行标识',value:props.item.reference?.line_ids?.join('、')},
  {label:'资料标识',value:props.item.reference?.document_id},
].filter(entry=>entry.value));
const parts=computed(()=>highlightedText(props.item.quote||'',props.query||''));

</script>
<template>
  <article class="knowledge-source" :class="{'library-result':query!==undefined}">
    <div v-if="query!==undefined" class="document-heading">
      <span class="document-icon" :data-tone="documentTone(item)" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h5"/></svg>
      </span>
      <div>
        <h3>{{item.title}}</h3>
        <small>{{[item.publisher,item.matched_section||item.reference?.locator].filter(Boolean).join('　·　')||'来源待核对'}}</small>
      </div>
    </div>
    <template v-else>
      <small v-if="item.publisher">{{item.publisher}}</small>
      <h3>{{item.title}}</h3>
      <p v-if="item.matched_section" class="section-label">{{item.matched_section}}</p>
    </template>
    <blockquote><template v-for="(part,index) in parts" :key="index"><mark v-if="part.hit">{{part.text}}</mark><template v-else>{{part.text}}</template></template></blockquote>
    <details><summary>
      <svg v-if="query!==undefined" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20 10q0 5-8 12-8-7-8-12a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="2.6"/></svg>
      {{query!==undefined?'来源定位':'来源与匹配信息'}}
    </summary><dl>
      <div v-if="query!==undefined"><dt>引用定位</dt><dd>{{item.reference?.locator||item.matched_section||'待核对'}}</dd></div>
      <div><dt>检索方式</dt><dd>{{item.match_type==='local_tfidf_bigram'?'本地文字检索':item.match_type==='fixture_keyword'?'离线样例关键词检索':item.match_type||'未提供'}}</dd></div>
      <div v-if="item.effective_date"><dt>生效时间</dt><dd>{{item.effective_date}}</dd></div>
      <div v-if="query===undefined&&item.reference?.locator"><dt>引用定位</dt><dd>{{item.reference.locator}}</dd></div>
      <div v-if="item.reference?.page"><dt>页码</dt><dd>{{item.reference.page}}</dd></div>
      <template v-if="query===undefined">
        <div v-for="entry in identifiers" :key="entry.label"><dt>{{entry.label}}</dt><dd>{{entry.value}}</dd></div>
      </template>
    </dl>
    <details v-if="query!==undefined&&identifiers.length" class="source-ids">
      <summary>查看原文标识</summary>
      <dl><div v-for="entry in identifiers" :key="entry.label"><dt>{{entry.label}}</dt><dd>{{entry.value}}</dd></div></dl>
    </details>
    <p v-if="query===undefined">检索命中仅供核对，不能据此认定资格或政策适用性。</p>
    </details>
    <slot/>
  </article>
</template>
<style scoped>
.knowledge-source{padding:var(--space-4) 0;border-bottom:1px solid var(--color-border);min-width:0;overflow-wrap:anywhere}
h3{font-size:var(--text-card);margin:4px 0}.section-label,small{color:var(--color-text-secondary)}
blockquote{margin:12px 0;padding-left:12px;border-left:3px solid var(--color-primary);white-space:pre-wrap;line-height:1.7}
summary{cursor:pointer;min-height:44px;display:flex;align-items:center;color:var(--color-primary-strong)}
dl{margin:0}dl div{display:grid;grid-template-columns:80px minmax(0,1fr);gap:8px;padding:5px 0}dt{color:var(--color-text-secondary)}dd{margin:0}
.library-result{background:var(--color-surface);border:1px solid var(--color-border);padding:16px 16px 10px;border-radius:var(--radius-card);min-width:0;overflow-wrap:anywhere;box-shadow:0 3px 8px rgba(20,75,65,.04)}
.document-heading{display:flex;align-items:center;gap:10px}
.document-heading h3{margin:0 0 3px;line-height:1.5}
.document-heading small{font-size:12px}
.document-icon{display:grid;place-items:center;width:40px;height:42px;border-radius:11px;flex:none;color:var(--color-primary-strong);background:var(--color-primary-soft)}
.document-icon[data-tone=blue]{color:#3865b2;background:var(--color-info-soft)}
.document-icon[data-tone=purple]{color:var(--color-purple);background:var(--color-purple-soft)}
.library-result blockquote{margin:14px 0 6px;line-height:1.85}
mark{background:var(--color-warning-soft);color:#905009;border-radius:3px;font-weight:600}
.library-result summary{list-style:none;gap:6px;font-size:13px}
.library-result summary::-webkit-details-marker{display:none}
.library-result summary::after{content:'';width:8px;height:8px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);margin:0 4px 4px auto}
.library-result details[open]>summary::after{transform:rotate(225deg);margin-bottom:-4px}
.library-result dl{background:var(--color-background);border-radius:var(--radius-sm);padding:8px 12px;font-size:13px;margin:0}
.library-result dd{margin:0;min-width:0}
.library-result .source-ids summary{font-size:12px;font-weight:400;color:var(--color-text-secondary)}
</style>
