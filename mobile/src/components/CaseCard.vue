<script setup lang="ts">
import {computed} from 'vue';
import StatusBadge from './StatusBadge.vue';
const props=defineProps<{item:any;compact?:boolean;deadlineLabel?:string}>();
const category=computed(()=>({academic:'教务',award:'奖助评优',exam:'考试',competition:'竞赛',career:'就业实习',research:'科研申报',other:'其他'} as Record<string,string>)[props.item?.category]||props.item?.category||'其他');
const date=computed(()=>props.deadlineLabel||props.item?.deadline||'截止时间待核对');
</script>

<template>
  <RouterLink :to="`/cases/${item.id}`" class="case-card-new" :class="{'case-card-new--compact':compact}">
    <div class="case-card-new__top"><span v-if="!compact" class="category-pill">{{category}}</span><StatusBadge :value="item.relevance"/></div>
    <h3>{{item.title}}</h3>
    <div class="case-card-new__meta"><img src="/assets/icons/actions/icon_calendar.svg" alt=""><span>{{date}}</span></div>
    <div v-if="!compact && typeof item.progress==='number'" class="case-card-new__progress"><span><i :style="{width:`${item.progress}%`}"></i></span><small>{{item.done_task_count||0}} / {{item.task_count||0}} 步 · {{item.progress}}%</small></div>
    <div v-if="!compact" class="case-card-new__footer"><span>{{item.status==='demo'?'仅用于离线体验':'查看事项详情'}}</span><img src="/assets/icons/status/icon_chevron.svg" alt="" aria-hidden="true"></div>
    <img v-if="compact" class="case-card-new__arrow" src="/assets/icons/status/icon_chevron.svg" alt="">
  </RouterLink>
</template>

<style scoped>
.case-card-new.case-card-new--compact {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 12px;
  grid-template-areas: "title status arrow" "date status arrow";
  align-items: center;
  column-gap: 8px;
  row-gap: 3px;
  border-radius: 0;
  padding: 12px;
  background: transparent;
  box-shadow: none;
}
.case-card-new--compact:hover { background: var(--color-primary-soft); }
.case-card-new--compact h3 { grid-area: title; margin: 0; font-size: 14px; line-height: 1.45; }
.case-card-new--compact .case-card-new__top { grid-area: status; }
.case-card-new--compact .case-card-new__meta { grid-area: date; margin: 0; color: var(--color-text-secondary); }
.case-card-new--compact .case-card-new__arrow { grid-area: arrow; width: 12px; }
</style>
