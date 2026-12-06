<script setup lang="ts">
import StatusBadge from './StatusBadge.vue';
defineProps<{task:any;index:number;last:boolean;compact?:boolean}>();
const emit=defineEmits<{change:[id:string,status:string]}>();
function choose(event:Event,id:string,status:string){emit('change',id,status);(event.currentTarget as HTMLElement).closest('details')?.removeAttribute('open')}
</script>

<template>
  <article :class="['timeline-item',`timeline-item--${task.status||'todo'}`,{'timeline-item--compact':compact}]">
    <div v-if="!compact" class="timeline-item__rail"><span class="timeline-item__node">{{task.status==='done'?'✓':index+1}}</span><span v-if="!last" class="timeline-item__line"></span></div>
    <div class="timeline-item__card">
      <div class="timeline-item__heading">
        <h3 v-if="compact">{{task.title}}</h3>
        <details class="task-status-menu"><summary aria-label="修改任务状态"><StatusBadge :value="task.status"/><span aria-hidden="true">⌄</span></summary><div class="task-status-menu__options"><button type="button" @click="choose($event,task.id,'todo')">待完成</button><button type="button" @click="choose($event,task.id,'in_progress')">进行中</button><button type="button" @click="choose($event,task.id,'done')">已完成</button><button type="button" @click="choose($event,task.id,'skipped')">已跳过</button></div></details>
        <span v-if="!compact&&(task.display_time||task.deadline)" class="timeline-item__date">{{task.display_time||task.deadline}}</span>
      </div>
      <h3 v-if="!compact">{{task.title}}</h3>
      <span v-if="compact&&task.display_time" class="timeline-item__date">{{task.display_time}}</span>
      <p v-if="!compact&&task.description">{{task.description}}</p>
      <div class="task-detail-chips" v-if="!compact||(!task.is_actionable&&['todo','in_progress'].includes(task.status))">
        <span v-if="!compact&&task.duration_minutes">约 {{task.duration_minutes}} 分钟</span>
        <span v-if="!task.is_actionable&&['todo','in_progress'].includes(task.status)">等待前置步骤</span>
        <span v-else-if="!compact&&task.is_actionable">当前可执行</span>
      </div>
      <component :is="compact?'details':'div'" v-if="task.materials?.length||task.files?.length||(compact&&(task.description||task.duration_minutes))" class="timeline-item__details">
        <summary v-if="compact">任务详情</summary>
        <p v-if="compact&&task.description">{{task.description}}</p>
        <p v-if="compact&&task.duration_minutes">约 {{task.duration_minutes}} 分钟</p>
        <div v-if="task.materials?.length" class="task-linked-items"><b>所需材料</b><span v-for="item in task.materials" :key="item.id">{{item.title}}</span></div>
        <div v-if="task.files?.length" class="task-linked-items"><b>相关文件</b><span v-for="item in task.files" :key="item.id">{{item.name}}</span></div>
      </component>
    </div>
  </article>
</template>

<style scoped>
.timeline-item.timeline-item--compact { display: block; }
.timeline-item--compact .timeline-item__card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  margin: 0;
  padding: 7px 12px;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}
.timeline-item--compact h3 { min-width: 0; margin: 0; font-size: 15px; line-height: 1.4; }
.timeline-item--compact .task-status-menu summary { min-height: 30px; }
.timeline-item--compact .task-status-menu__options { right: 0; left: auto; }
.timeline-item--compact .timeline-item__date {
  grid-column: 1;
  grid-row: 2;
  justify-self: start;
  align-self: start;
  padding-block: 6px;
  font-size: 12px;
  line-height: 16px;
  text-align: left;
}
.timeline-item--compact .task-detail-chips { grid-row: 3; margin-top: 2px; }
.timeline-item--compact .timeline-item__details { grid-column: 1; grid-row: 2; }
.timeline-item--compact .timeline-item__details summary {
  display: flex;
  align-items: center;
  width: max-content;
  min-height: 28px;
  margin-left: auto;
  color: var(--color-primary-strong);
  font-size: 12px;
  cursor: pointer;
}
.timeline-item--compact .timeline-item__details summary::after { content: '⌄'; margin-left: 4px; }
.timeline-item--compact .timeline-item__details[open] summary::after { transform: rotate(180deg); }
</style>
