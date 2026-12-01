import {computed, onScopeDispose, ref, watch} from 'vue';
import type {CourseMaterial, CourseMaterialClient} from './courseMaterialClient';
export {courseMaterialLabels as materialStatusLabels} from './courseMaterialReadState';

type Context = {ownerId: string; courseId: string; revision: number; enabled: boolean;
  unavailable: boolean; client?: CourseMaterialClient};

// C's reader owns lists and search; this state only manages associations.
export function useCourseMaterialPanel(props: Context, read: {
  items: () => CourseMaterial[]; ready: () => boolean; refresh: () => Promise<void>;
}) {
  const candidates = ref<CourseMaterial[]>([]), selected = ref(''), removing = ref('');
  const message = ref(''), loading = ref(false), choosing = ref(false);
  let generation = 0, alive = true;
  const available = computed(() => !!props.client && props.enabled && !props.unavailable &&
    !!props.ownerId && props.ownerId !== 'offline' && !!props.courseId);
  const choices = computed(() => candidates.value.filter(item =>
    !read.items().some(link => link.documentId === item.documentId)));
  const writable = computed(() => available.value && read.ready() && !loading.value);

  async function refreshChoices() {
    const request = generation;
    candidates.value = []; selected.value = ''; choosing.value = false;
    if (!alive || !available.value) return;
    const {client, ownerId} = props;
    choosing.value = true; message.value = '';
    try {
      const rows = await client!.available(ownerId);
      if (!alive || request !== generation) return;
      if (!Array.isArray(rows)) throw Error('invalid choices');
      const seen = new Set<string>();
      candidates.value = rows.filter(item => item?.status === 'valid').map(item => {
        if (typeof item.documentId !== 'string' || !item.documentId.trim() ||
            typeof item.title !== 'string' || seen.has(item.documentId)) throw Error('invalid choice');
        seen.add(item.documentId);
        return {documentId:item.documentId, title:item.title, status:'valid' as const};
      });
    } catch {
      if (alive && request === generation) message.value = '可关联资料暂时无法读取，请重试。';
    } finally { if (alive && request === generation) choosing.value = false; }
  }

  async function update(link: boolean, documentId: string) {
    if (!writable.value || !props.client) return;
    if (link ? !choices.value.some(item => item.documentId === documentId) :
      removing.value !== documentId || !read.items().some(item => item.documentId === documentId)) return;
    const request = generation;
    const {client, ownerId, courseId} = props;
    loading.value = true; message.value = '';
    try {
      if (link) await client.link(ownerId, courseId, documentId);
      else await client.unlink(ownerId, courseId, documentId);
      if (!alive || request !== generation) return;
      removing.value = ''; selected.value = '';
      await read.refresh();
      if (alive && request === generation) await refreshChoices();
    } catch {
      if (alive && request === generation) message.value = '关联操作暂未确认完成，请刷新资料核对后再试。';
    } finally { if (alive && request === generation) loading.value = false; }
  }

  watch(() => [props.ownerId, props.courseId, props.client, props.enabled, props.unavailable, props.revision], () => {
    ++generation; candidates.value = []; selected.value = ''; removing.value = '';
    message.value = ''; loading.value = false; choosing.value = false;
    void refreshChoices();
  }, {immediate:true, flush:'sync'});
  onScopeDispose(() => {alive = false; ++generation; candidates.value = []; selected.value = ''; removing.value = '';});
  return {choices, selected, removing, message, loading, choosing, writable, refreshChoices, update};
}
