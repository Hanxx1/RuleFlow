export type MaterialStatus = 'valid' | 'document_changed' | 'index_missing' | 'original_missing' |
  'index_version_unknown' | 'unauthorized' | 'pending_offline' | 'pending_verification';

export type CourseMaterial = {
  documentId: string;
  title: string;
  status: MaterialStatus;
  excerpt?: string;
  evidence?: string;
};

export interface CourseMaterialClient {
  list(ownerId: string, courseId: string): Promise<CourseMaterial[]>;
  available(ownerId: string): Promise<CourseMaterial[]>;
  search(ownerId: string, courseId: string, query: string): Promise<CourseMaterial[]>;
  link(ownerId: string, courseId: string, documentId: string): Promise<void>;
  unlink(ownerId: string, courseId: string, documentId: string): Promise<void>;
}

export async function inspectCourseMaterialReferences(client: CourseMaterialClient, ownerId: string, courseId: string) {
  return client.list(ownerId, courseId);
}

export async function inspectRestoreMaterialReferences(client: CourseMaterialClient, ownerId: string,
                                                        courseId: string, documentIds: readonly string[]) {
  const available = await client.available(ownerId);
  return documentIds.map(documentId => available.find(item => item.documentId === documentId) ??
    {documentId, title: '待核对', status: 'unauthorized' as const});
}

const sampleMaterials: CourseMaterial[] = [
  {documentId: 'guide', title: '课程项目手册', status: 'valid', excerpt: '项目报告应说明测试范围和分工。', evidence: '合成项目手册第 2 行'},
  {documentId: 'seminar', title: '研讨课提纲', status: 'valid', excerpt: '课前阅读案例，课堂记录讨论要点。', evidence: '合成提纲第 1 行'},
  {documentId: 'changed', title: '项目评分说明', status: 'document_changed'},
  {documentId: 'unindexed', title: '课堂阅读目录', status: 'index_missing'},
  {documentId: 'missing', title: '往期讲义', status: 'original_missing'},
  {documentId: 'unknown', title: '旧版材料', status: 'index_version_unknown'},
  {documentId: 'offline', title: '离线资料', status: 'pending_offline'},
  {documentId: 'pending', title: '待核验资料', status: 'pending_verification'},
];

export function createSampleCourseMaterialClient(sampleOwner = 'offline'): CourseMaterialClient {
  const links = new Map<string, Set<string>>([
    [sampleOwner + ':sample-current', new Set(['guide', 'changed', 'unindexed', 'missing', 'unknown', 'offline', 'pending'])],
    [sampleOwner + ':sample-previous', new Set(['guide', 'seminar'])],
  ]);
  const listed = (ownerId: string, courseId: string) => sampleMaterials.filter(item =>
    links.get(ownerId + ':' + courseId)?.has(item.documentId));
  return {
    async list(ownerId, courseId) { return listed(ownerId, courseId); },
    async available(ownerId) { return ownerId === sampleOwner ? sampleMaterials : []; },
    async search(ownerId, courseId, query) {
      const term = query.trim().toLowerCase();
      return term ? listed(ownerId, courseId).filter(item => item.status === 'valid' &&
        [item.title, item.excerpt].some(value => value?.toLowerCase().includes(term))) : [];
    },
    async link(ownerId, courseId, documentId) {
      if (ownerId !== sampleOwner || !sampleMaterials.some(item => item.documentId === documentId && item.status === 'valid')) {
        throw Error('资料待核对');
      }
      const key = ownerId + ':' + courseId;
      const current = links.get(key) ?? new Set<string>();
      current.add(documentId);
      links.set(key, current);
    },
    async unlink(ownerId, courseId, documentId) {
      links.get(ownerId + ':' + courseId)?.delete(documentId);
    },
  };
}
