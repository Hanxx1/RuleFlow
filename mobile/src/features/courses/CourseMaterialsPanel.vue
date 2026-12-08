<script setup lang="ts">
import {computed, ref} from 'vue';
import CourseMaterialReadPanel from './CourseMaterialReadPanel.vue';
import type {CourseMaterialReader} from './courseMaterialReadState';
import type {CourseMaterialClient} from './courseMaterialClient';
import {useCourseMaterialPanel} from './courseMaterialPanelState';

const props = withDefaults(defineProps<{ownerId: string; courseId: string; revision?: number;
  enabled?: boolean; unavailable?: boolean; client?: CourseMaterialClient; reader?: CourseMaterialReader}>(),
  {revision:0, enabled:true, unavailable:false});
const panel = ref<InstanceType<typeof CourseMaterialReadPanel>>();
const reader = computed(() => props.client ?? props.reader);
const {choices, selected, removing, message, loading, choosing, writable, refreshChoices, update} =
  useCourseMaterialPanel(props, {items:() => panel.value?.items ?? [],
    ready:() => panel.value?.phase === 'ready', refresh:async () => {await panel.value?.refresh();}});
</script>

<template>
  <div class="material-management">
    <CourseMaterialReadPanel ref="panel" :owner-id="ownerId" :course-id="courseId" :revision="revision"
      :enabled="enabled" :unavailable="unavailable" :reader="reader">
      <template v-if="client" #item-actions="{item}">
        <div v-if="removing === item.documentId" class="material-unlink">
          <p>解除本课关联后，共享原件及其他课程关联仍保留。</p>
          <button class="button button--secondary" type="button" :disabled="loading" @click="removing = ''">取消</button>
          <button class="button button--danger" type="button" :disabled="!writable" @click="update(false, item.documentId)">确认解除</button>
        </div>
        <button v-else class="button button--secondary" type="button" :disabled="!writable" @click="removing = item.documentId">解除关联</button>
      </template>
      <template v-if="client" #actions>
        <p v-if="message" role="alert">{{message}}</p>
        <p v-if="choosing" role="status">正在读取可关联资料…</p>
        <form class="material-association" @submit.prevent="update(true, selected)">
          <label>选择资料<select v-model="selected" :disabled="!writable || choosing">
            <option value="">请选择</option>
            <option v-for="item in choices" :key="item.documentId" :value="item.documentId">{{item.title}}</option>
          </select></label>
          <button class="button button--primary" :disabled="!writable || choosing || !selected">关联到本课</button>
          <button class="button button--secondary" type="button" :disabled="!writable || choosing" @click="refreshChoices">刷新可关联资料</button>
        </form>
      </template>
    </CourseMaterialReadPanel>
  </div>
</template>

<style scoped>
.material-management{min-width:0;overflow-wrap:anywhere}
.material-management form{display:flex;gap:var(--space-3);align-items:end;flex-wrap:wrap}
.material-management label{display:grid;gap:6px;flex:1 1 160px;min-width:0}
.material-management select{width:100%;min-width:0;box-sizing:border-box;min-height:44px;padding:8px;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-surface);color:var(--color-text-primary);font:inherit}
.material-unlink{padding:var(--space-3);border-radius:var(--radius-sm);background:var(--color-danger-soft)}
.material-unlink p{margin:0 0 var(--space-2)}
.material-unlink .button+.button{margin-left:var(--space-2)}
</style>
