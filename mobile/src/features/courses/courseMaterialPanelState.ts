import {ref, watch} from 'vue';
import type {CourseMaterial, CourseMaterialClient, MaterialStatus} from './courseMaterialClient';

export const materialStatusLabels: Record<MaterialStatus, string> = {
  valid: '有效', document_changed: '已更新 · 待核对', index_missing: '索引缺失 · 待核对',
  original_missing: '原件缺失 · 待核对', index_version_unknown: '旧索引版本未知 · 待核对',
  unauthorized: '无权读取', pending_offline: '离线 · 待核对',
};

export function useCourseMaterialPanel(props: {ownerId: string; courseId: string; client?: CourseMaterialClient}) {
  const items = ref<CourseMaterial[]>([]);
  const choices = ref<CourseMaterial[]>([]);
  const hits = ref<CourseMaterial[]>([]);
  const query = ref('');
  const selected = ref('');
  const removing = ref('');
  const message = ref('');
  const loading = ref(false);
  let generation = 0;

  async function refresh() {
    const request = ++generation;
    items.value = []; choices.value = []; hits.value = [];
    selected.value = ''; removing.value = ''; query.value = ''; message.value = '';
    if (!props.client) { message.value = '课程资料待接入账户服务，当前待核对。'; return; }
    loading.value = true;
    try {
      const [nextItems, nextChoices] = await Promise.all([
        props.client.list(props.ownerId, props.courseId), props.client.available(props.ownerId),
      ]);
      if (request !== generation) return;
      items.value = nextItems;
      choices.value = nextChoices.filter(choice => choice.status === 'valid' &&
        !nextItems.some(item => item.documentId === choice.documentId));
    } catch {
      if (request === generation) message.value = '课程资料暂不能核验，请稍后重试。';
    } finally {
      if (request === generation) loading.value = false;
    }
  }

  async function search() {
    const request = ++generation;
    const term = query.value.trim();
    hits.value = [];
    if (!term || !props.client) return;
    loading.value = true;
    try {
      const result = await props.client.search(props.ownerId, props.courseId, term);
      if (request === generation) hits.value = result;
    } catch {
      if (request === generation) message.value = '检索暂不能核验，请稍后重试。';
    } finally {
      if (request === generation) loading.value = false;
    }
  }

  async function update(link: boolean, documentId: string) {
    if (!props.client) return;
    const request = ++generation;
    loading.value = true;
    try {
      if (link) await props.client.link(props.ownerId, props.courseId, documentId);
      else await props.client.unlink(props.ownerId, props.courseId, documentId);
      if (request === generation) await refresh();
    } catch {
      if (request === generation) message.value = '资料关联未完成，请核对后重试。';
    } finally {
      if (request === generation) loading.value = false;
    }
  }

  watch(() => [props.ownerId, props.courseId, props.client], refresh, {immediate: true});
  return {items, choices, hits, query, selected, removing, message, loading, search, update};
}
