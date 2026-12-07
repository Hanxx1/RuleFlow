<script setup lang="ts">
import {computed} from 'vue';
import StatusBadge from './StatusBadge.vue';
const props=defineProps<{item:any;compact?:boolean;deadlineLabel?:string;layout?:'list'}>();
const listLayout=computed(()=>props.layout==='list'&&!props.compact);
const category=computed(()=>({academic:'教务',award:'奖助评优',exam:'考试',competition:'竞赛',career:'就业实习',research:'科研申报',other:'其他'} as Record<string,string>)[props.item?.category]||props.item?.category||'其他');
const date=computed(()=>props.deadlineLabel||props.item?.deadline||'截止时间待核对');
</script>

<template>
  <RouterLink :to="`/cases/${item.id}`" class="case-card-new" :class="{'case-card-new--compact':compact,'case-card-new--list':listLayout}">
    <template v-if="listLayout">
      <div class="case-card-new__heading"><h3>{{item.title}}</h3><img src="/assets/icons/status/icon_chevron.svg" alt="" aria-hidden="true"></div>
      <div class="case-card-new__labels"><span class="category-pill">{{category}}</span><StatusBadge :value="item.relevance"/></div>
      <div class="case-card-new__meta" :class="{'case-card-new__meta--unverified':!item.deadline&&!deadlineLabel}"><img src="/assets/icons/actions/icon_calendar.svg" alt=""><span>{{date}}</span></div>
      <div v-if="typeof item.progress==='number'" class="case-card-new__progress"><span><i :style="{width:`${item.progress}%`}"></i></span><small>{{item.done_task_count||0}} / {{item.task_count||0}} 步 · {{item.progress}}%</small></div>
      <span v-if="item.status==='demo'" class="case-card-new__demo">仅用于离线体验</span>
    </template>
    <template v-else>
    <div class="case-card-new__top"><span v-if="!compact" class="category-pill">{{category}}</span><StatusBadge :value="item.relevance"/></div>
    <h3>{{item.title}}</h3>
    <div class="case-card-new__meta"><img src="/assets/icons/actions/icon_calendar.svg" alt=""><span>{{date}}</span></div>
    <div v-if="!compact && typeof item.progress==='number'" class="case-card-new__progress"><span><i :style="{width:`${item.progress}%`}"></i></span><small>{{item.done_task_count||0}} / {{item.task_count||0}} 步 · {{item.progress}}%</small></div>
    <div v-if="!compact" class="case-card-new__footer"><span>{{item.status==='demo'?'仅用于离线体验':'查看事项详情'}}</span><img src="/assets/icons/status/icon_chevron.svg" alt="" aria-hidden="true"></div>
    <img v-if="compact" class="case-card-new__arrow" src="/assets/icons/status/icon_chevron.svg" alt="">
    </template>
  </RouterLink>
</template>

<style scoped>
.case-card-new--list { display: grid; gap: 9px; }
.case-card-new__heading { display: flex; align-items: flex-start; gap: 12px; min-width: 0; }
.case-card-new--list h3 { flex: 1; min-width: 0; margin: 0; font-size: var(--text-card); line-height: 1.5; overflow-wrap: anywhere; }
.case-card-new__heading > img { width: 14px; height: 14px; flex-shrink: 0; margin-top: 5px; }
.case-card-new__labels { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.case-card-new--list .category-pill { max-width: 100%; overflow-wrap: anywhere; color: var(--color-info); }
.case-card-new--list .case-card-new__meta { min-width: 0; color: var(--color-text-secondary); font-size: var(--text-caption); }
.case-card-new--list .case-card-new__meta span { min-width: 0; overflow-wrap: anywhere; }
.case-card-new--list .case-card-new__meta img { flex-shrink: 0; }
.case-card-new--list .case-card-new__meta--unverified { color: var(--color-warning); }
.case-card-new--list .case-card-new__progress { margin: 0; flex-wrap: wrap; }
.case-card-new--list .case-card-new__progress > span { min-width: 50px; }
.case-card-new--list .case-card-new__progress small { font-size: var(--text-caption); }
.case-card-new__demo { color: var(--color-text-secondary); font-size: var(--text-caption); }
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
