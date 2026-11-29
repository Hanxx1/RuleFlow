import {describe, expect, it} from 'vitest';
import {nextTick, reactive} from 'vue';
import {materialStatusLabels, useCourseMaterialPanel} from './courseMaterialPanelState';
import type {CourseMaterial, CourseMaterialClient} from './courseMaterialClient';

describe('course material panel state', () => {
  it('clears prior-account data and discards its delayed response', async () => {
    let resolveOld: (items: CourseMaterial[]) => void = () => {};
    const oldList = new Promise<CourseMaterial[]>(resolve => { resolveOld = resolve; });
    const client: CourseMaterialClient = {
      list: owner => owner === 'old' ? oldList : Promise.resolve([]),
      available: async () => [], search: async () => [],
      link: async () => {}, unlink: async () => {},
    };
    const props = reactive({ownerId:'old', courseId:'course', client});
    const state = useCourseMaterialPanel(props);
    props.ownerId = 'new';
    await nextTick();
    resolveOld([{documentId:'private', title:'旧账户私有资料', status:'valid'}]);
    await Promise.resolve();
    await nextTick();
    expect(state.items.value).toEqual([]);
    expect(state.hits.value).toEqual([]);
    expect(state.selected.value).toBe('');
  });

  it('keeps invalid states visible as distinct labels', () => {
    expect(materialStatusLabels.document_changed).toContain('已更新');
    expect(materialStatusLabels.index_missing).toContain('索引缺失');
    expect(materialStatusLabels.original_missing).toContain('原件缺失');
    expect(materialStatusLabels.unauthorized).toBe('无权读取');
    expect(materialStatusLabels.pending_offline).toContain('离线');
  });
});
