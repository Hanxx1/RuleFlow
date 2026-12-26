<script setup lang="ts">
import {computed} from 'vue';
import type {AnalysisReview} from '../../services/review';
import {reviewSummary} from './reviewSummary';
const props=defineProps<{review:AnalysisReview;choice:unknown;confirmed?:boolean}>();
const summary=computed(()=>reviewSummary(props.review,props.choice));
</script>

<template>
  <section v-if="summary" class="review-summary" :aria-label="confirmed?'已确认摘要':'提交前摘要'">
    <header>
      <h3>{{confirmed?'已确认的日期与步骤':'本次确认摘要'}}</h3>
      <span>{{confirmed?'已确认':'已选'}} {{summary.rows.length}} 项</span>
    </header>
    <div class="deadline">
      <div>事项截止<small v-if="summary.source">{{summary.source}}</small></div>
      <strong>{{summary.deadline}}</strong>
      <details v-if="confirmed&&summary.quote">
        <summary>查看日期原文</summary>
        <blockquote>{{summary.quote}}</blockquote>
      </details>
    </div>
    <ol v-if="summary.rows.length">
      <li v-for="(row,index) in summary.rows" :key="row.id">
        <span aria-hidden="true">{{index+1}}</span>
        <div>{{row.title}}<small v-if="row.override">单独设置 · {{row.override}}</small></div>
      </li>
    </ol>
    <p v-if="summary.rows.some(row=>!row.override)">未单独设置的步骤沿用事项截止设置。</p>
    <p v-if="!confirmed">所选步骤数与实际新增任务数可能不同。</p>
    <p v-else>此处显示确认时的选择，当前进度见执行步骤。</p>
    <slot/>
  </section>
  <p v-else role="status">暂无可核对的摘要，请查看执行步骤。</p>
</template>

<style scoped>
.review-summary{margin:14px 0;overflow-wrap:anywhere;font-size:14px;line-height:1.55}
header,.deadline>div{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
h3{margin:0;font-size:16px}
header span,li>span{font-weight:600;color:#00675f;background:#e3f5f0;border-radius:20px;font-size:13px}
header span{padding:4px 10px}
.deadline{background:#f0f8f6;border-radius:12px;margin:12px 0 6px;padding:12px 14px;color:#285a53}
.deadline strong{display:block;font-size:17px;line-height:1.4;margin-top:4px;color:#005b53}
summary{cursor:pointer;padding:10px 0 3px}
blockquote{margin:8px 0;white-space:pre-wrap}
ol{padding:0;margin:0;list-style:none}
li{display:flex;gap:10px;align-items:flex-start;padding:10px 0}
li+li{border-top:1px solid var(--color-border)}
li>span{flex:none;width:23px;line-height:23px;text-align:center}
small,p{display:block;font-size:13px;color:var(--color-text-secondary)}
li small{margin-top:4px;color:#805211}
p{margin:6px 0}
</style>
