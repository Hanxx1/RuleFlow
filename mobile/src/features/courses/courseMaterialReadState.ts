import {computed, onScopeDispose, ref, watch} from 'vue';

// C's read-only consumer of B's CM-004 list/search surface (68b098a).
// This is not an HTTP DTO or permission check. The supplied client must use
// the authenticated session; ownerId is local context, never authorization.
export const courseMaterialLabels = {
  valid: '当前版本已核验', document_changed: '资料已更新，待核对',
  index_missing: '索引缺失，待核对', original_missing: '原件缺失，待核对',
  index_version_unknown: '索引版本未知，待核对', unauthorized: '无权读取',
  pending_offline: '离线，待核对',
} as const;
export type CourseMaterialReadItem = {
  documentId: string; title: string; status: keyof typeof courseMaterialLabels;
  excerpt?: string; evidence?: string;
};
export type CourseMaterialReader = {
  list(ownerId: string, courseId: string): Promise<CourseMaterialReadItem[]>;
  search(ownerId: string, courseId: string, query: string): Promise<CourseMaterialReadItem[]>;
};
type Context = {
  ownerId: string; courseId: string; revision: number; enabled: boolean;
  unavailable: boolean; reader?: CourseMaterialReader;
};

function checkedRows(rows: CourseMaterialReadItem[]) {
  if (!Array.isArray(rows) || rows.length > 1000) throw Error('invalid response');
  const seen = new Set<string>();
  return rows.map(row => {
    if (!row || typeof row.documentId !== 'string' || !row.documentId.trim() ||
        seen.has(row.documentId) || !Object.prototype.hasOwnProperty.call(courseMaterialLabels, row.status) ||
        typeof row.title !== 'string' ||
        (row.excerpt !== undefined && typeof row.excerpt !== 'string') ||
        (row.evidence !== undefined && typeof row.evidence !== 'string')) throw Error('invalid response');
    seen.add(row.documentId);
    // Invalid versions cannot retain excerpts or source text. Denied rows
    // additionally lose their title; readable metadata is not valid content.
    const metadata = {documentId: row.documentId,
      title: row.status === 'unauthorized' ? '受限资料' : row.title, status: row.status};
    return row.status === 'valid' ? {...metadata, excerpt: row.excerpt, evidence: row.evidence} : metadata;
  });
}

export function useCourseMaterialReadState(context: Context) {
  const items = ref<CourseMaterialReadItem[]>([]), hits = ref<CourseMaterialReadItem[]>([]);
  const query = ref(''), error = ref('');
  const phase = ref<'unavailable'|'loading'|'ready'|'error'>('unavailable');
  const searching = ref(false), searched = ref(false);
  let generation = 0, searchGeneration = 0, alive = true;
  const available = computed(() => context.enabled && !context.unavailable &&
    !!context.reader && !!context.ownerId && context.ownerId !== 'offline' && !!context.courseId);
  const notice = computed(() => !context.enabled || context.ownerId === 'offline'
    ? '登录并接入课程资料服务后可查询；当前未查询资料。'
    : context.unavailable ? '课程记录已变化或正在读取，请先核对最新课程记录。'
    : '课程资料服务待接入，当前未查询资料。');

  async function refresh() {
    const request = ++generation;
    ++searchGeneration;
    items.value = []; hits.value = []; query.value = ''; error.value = '';
    searching.value = false; searched.value = false;
    phase.value = 'unavailable';
    if (!alive || !available.value) return;
    const {reader, ownerId, courseId} = context;
    phase.value = 'loading';
    try {
      const rows = await reader!.list(ownerId, courseId);
      if (!alive || request !== generation) return;
      items.value = checkedRows(rows);
      phase.value = 'ready';
    } catch {
      if (!alive || request !== generation) return;
      phase.value = 'error'; error.value = '资料暂时无法核验，请重试。';
    }
  }

  async function search() {
    const request = ++searchGeneration, listRequest = generation;
    const term = query.value.trim();
    hits.value = []; error.value = ''; searched.value = false; searching.value = false;
    if (!alive || phase.value !== 'ready' || !available.value || !term || term.length > 200) return;
    const {reader, ownerId, courseId} = context;
    searching.value = true;
    try {
      const rows = await reader!.search(ownerId, courseId, term);
      if (!alive || request !== searchGeneration || listRequest !== generation) return;
      // Restrict hits to the readable course list; the service still owns
      // authorization and Document/index version verification on each call.
      const next = checkedRows(rows);
      // Apply known invalidations before rejecting an unverified response, so
      // the list cannot keep calling a changed/missing/offline document valid.
      // Never add out-of-course rows or promote an invalid row from search.
      const invalid = new Map(next.filter(item => item.status !== 'valid')
        .map(item => [item.documentId, item]));
      if (invalid.size) items.value = items.value.map(item => invalid.get(item.documentId) ?? item);
      const allowed = new Set(items.value.filter(item => item.status === 'valid').map(item => item.documentId));
      if (next.some(item => item.status !== 'valid' || !allowed.has(item.documentId))) {
        throw Error('search scope changed');
      }
      hits.value = next; searched.value = true;
    } catch {
      if (alive && request === searchGeneration && listRequest === generation) {
        error.value = '检索结果无法核验，请刷新资料后重试。';
      }
    } finally {
      if (alive && request === searchGeneration) searching.value = false;
    }
  }

  watch(() => [context.ownerId, context.courseId, context.revision, context.enabled,
    context.unavailable, context.reader], () => { void refresh(); }, {immediate: true, flush: 'sync'});
  watch(query, () => {
    ++searchGeneration; hits.value = []; searched.value = false;
    searching.value = false; error.value = '';
  }, {flush: 'sync'});
  onScopeDispose(() => {alive = false; ++generation; ++searchGeneration;
    items.value = []; hits.value = []; query.value = '';});
  return {items, hits, query, error, phase, searching, searched, available, notice, refresh, search};
}
