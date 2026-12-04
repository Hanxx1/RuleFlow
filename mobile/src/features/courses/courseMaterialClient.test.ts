import {describe, expect, it} from 'vitest';
import {createSampleCourseMaterialClient, inspectCourseMaterialReferences,
  inspectRestoreMaterialReferences} from './courseMaterialClient';

describe('course material adapter', () => {
  it('keeps equal course names in different terms independent and preserves shared material', async () => {
    const client = createSampleCourseMaterialClient();
    expect((await client.list('offline', 'sample-current')).some(item => item.documentId === 'guide')).toBe(true);
    expect((await client.list('offline', 'sample-previous')).some(item => item.documentId === 'guide')).toBe(true);
    await client.unlink('offline', 'sample-current', 'guide');
    expect((await client.list('offline', 'sample-current')).some(item => item.documentId === 'guide')).toBe(false);
    expect((await client.list('offline', 'sample-previous')).some(item => item.documentId === 'guide')).toBe(true);
    await client.link('offline', 'sample-current', 'guide');
    expect((await client.list('offline', 'sample-current')).filter(item => item.documentId === 'guide')).toHaveLength(1);
  });

  it('filters the current course before search and returns no invented result', async () => {
    const client = createSampleCourseMaterialClient();
    expect(await client.search('offline', 'sample-current', '课前阅读')).toEqual([]);
    expect(await client.search('offline', 'sample-current', '不存在的内容')).toEqual([]);
    expect(await client.search('offline', 'sample-previous', '课前阅读')).toMatchObject([
      {documentId:'seminar', status:'valid', evidence:'合成提纲第 1 行'},
    ]);
    expect(await client.search('offline', 'sample-current', '评分说明')).toEqual([]);
  });

  it('shows each invalid state and exposes references for delete and restore preview', async () => {
    const client = createSampleCourseMaterialClient();
    const rows = await inspectCourseMaterialReferences(client, 'offline', 'sample-current');
    expect(rows.map(row => row.status)).toEqual([
      'valid', 'document_changed', 'index_missing', 'original_missing',
      'index_version_unknown', 'pending_offline',
    ]);
    expect(await inspectRestoreMaterialReferences(client, 'offline', 'sample-current', ['guide', 'foreign'])).toMatchObject([
      {documentId:'guide', status:'valid'}, {documentId:'foreign', status:'unauthorized'},
    ]);
  });

  it('isolates accounts and leaves no prior-account result after switching owner', async () => {
    const client = createSampleCourseMaterialClient();
    expect(await client.search('offline', 'sample-current', '测试范围')).toHaveLength(1);
    expect(await client.list('different-owner', 'sample-current')).toEqual([]);
    expect(await client.search('different-owner', 'sample-current', '测试范围')).toEqual([]);
    await expect(client.link('different-owner', 'sample-current', 'guide')).rejects.toThrow('待核对');
    expect(await client.available('different-owner')).toEqual([]);
  });
});
