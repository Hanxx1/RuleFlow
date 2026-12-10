import {describe, expect, it, vi} from 'vitest';
import {effectScope, reactive} from 'vue';
import {useCourseMaterialReadState, type CourseMaterialReader, type CourseMaterialReadItem} from './courseMaterialReadState';

const row = (documentId='doc-one'): CourseMaterialReadItem => ({documentId, title:'合成课程讲义', status:'valid'});
const flush = async () => {await Promise.resolve(); await Promise.resolve();};
const invalidStatuses=['document_changed','original_missing','index_missing','index_version_unknown','pending_offline'] as const;
function deferred<T>() {let resolve!: (value:T)=>void, reject!: (reason?:unknown)=>void;
  const promise=new Promise<T>((yes,no)=>{resolve=yes;reject=no;}); return {promise,resolve,reject};}
function setup(reader?:CourseMaterialReader, enabled=true) {
  const context=reactive({ownerId:'owner-one',courseId:'course-fall',revision:1,enabled,unavailable:false,reader});
  const scope=effectScope();const state=scope.run(()=>useCourseMaterialReadState(context))!;
  return {context,state,stop:()=>scope.stop()};
}
function client(list:CourseMaterialReadItem[]=[row()]) {
  return {list:vi.fn(async()=>list),search:vi.fn(async()=>[row()])};
}

describe('CM-002 read-only CM-004 consumption',()=>{
  it('does not query when the service is absent or the user is offline',async()=>{
    const first=setup();expect(first.state.phase.value).toBe('unavailable');first.stop();
    const reader=client(),s=setup(reader,false);await flush();expect(reader.list).not.toHaveBeenCalled();
    s.context.enabled=true;await flush();expect(reader.list).toHaveBeenCalledWith('owner-one','course-fall');
    s.context.ownerId='offline';expect(s.state.items.value).toEqual([]);
    expect(s.state.phase.value).toBe('unavailable');expect(reader.list).toHaveBeenCalledTimes(1);s.stop();
  });
  it('distinguishes an authorized empty list from an unqueried or failed list',async()=>{
    const reader=client([]),s=setup(reader);await flush();expect(s.state.phase.value).toBe('ready');
    reader.list.mockRejectedValueOnce(Error('private server detail'));await s.state.refresh();
    expect(s.state.phase.value).toBe('error');expect(s.state.error.value).not.toContain('private');
    expect(s.state.items.value).toEqual([]);s.stop();
  });
  it.each(['ownerId','courseId','revision'] as const)('discards a pending list after %s changes',async key=>{
    const pending=deferred<CourseMaterialReadItem[]>(),reader=client();reader.list.mockReturnValueOnce(pending.promise);
    const s=setup(reader);if(key==='revision')s.context.revision=2;else s.context[key]='another';
    await flush();pending.resolve([row('stale-private')]);await flush();
    expect(s.state.items.value.map(item=>item.documentId)).toEqual(['doc-one']);s.stop();
  });
  it('invalidates cached results immediately when local course records are stale',async()=>{
    const reader=client(),s=setup(reader);await flush();s.context.unavailable=true;
    expect(s.state.items.value).toEqual([]);expect(s.state.phase.value).toBe('unavailable');
    s.context.unavailable=false;await flush();expect(reader.list).toHaveBeenCalledTimes(2);s.stop();
  });
  it('drops late results after disposal and does not perform further reads',async()=>{
    const pending=deferred<CourseMaterialReadItem[]>(),reader=client();reader.list.mockReturnValueOnce(pending.promise);
    const s=setup(reader);s.stop();pending.resolve([row()]);await flush();await s.state.refresh();
    expect(s.state.items.value).toEqual([]);expect(reader.list).toHaveBeenCalledTimes(1);
  });
  it('keeps all version/failure labels and strips denied content before retaining it',async()=>{
    const reader=client([{...row(),status:'unauthorized',title:'PRIVATE',excerpt:'SECRET',evidence:'SECRET'},
      {...row('changed'),status:'document_changed'},{...row('unknown'),status:'index_version_unknown'}]);
    const s=setup(reader);await flush();expect(JSON.stringify(s.state.items.value)).not.toMatch(/PRIVATE|SECRET/);
    expect(s.state.items.value.map(item=>item.status)).toEqual(['unauthorized','document_changed','index_version_unknown']);s.stop();
  });
  it.each([
    [row(),row()], [{...row(),status:'invented'}], [{...row(),excerpt:42}],
  ])('rejects malformed or ambiguous service rows',async(...rows)=>{
    const s=setup(client(rows as CourseMaterialReadItem[]));await flush();expect(s.state.phase.value).toBe('error');
    expect(s.state.items.value).toEqual([]);s.stop();
  });
  it('searches only the explicit course and distinguishes an empty result',async()=>{
    const reader=client(),s=setup(reader);await flush();reader.search.mockResolvedValue([]);
    s.state.query.value='  评分标准  ';await s.state.search();
    expect(reader.search).toHaveBeenCalledWith('owner-one','course-fall','评分标准');
    expect(s.state.searched.value).toBe(true);expect(s.state.hits.value).toEqual([]);s.stop();
  });
  it.each([row('other-course'),{...row(),status:'document_changed'} as CourseMaterialReadItem])('refuses search hits outside the verified course list/version',async hit=>{
    const reader=client(),s=setup(reader);await flush();reader.search.mockResolvedValue([hit]);
    s.state.query.value='评分';await s.state.search();expect(s.state.error.value).toContain('无法核验');
    expect(s.state.hits.value).toEqual([]);expect(s.state.searched.value).toBe(false);s.stop();
  });
  it('clears a previously readable title and content as soon as search reports revoked access',async()=>{
    const reader=client([{...row(),excerpt:'缓存摘要',evidence:'缓存依据'},row('still-readable')]),s=setup(reader);
    await flush();s.state.query.value='评分';await s.state.search();
    expect(s.state.hits.value).toHaveLength(1);
    reader.search.mockResolvedValueOnce([{...row(),status:'unauthorized',title:'撤权响应标题',
      excerpt:'撤权响应摘要',evidence:'撤权响应依据'}]);
    await s.state.search();
    expect(s.state.items.value[0]).toEqual({documentId:'doc-one',title:'受限资料',status:'unauthorized'});
    expect(s.state.items.value[1]).toEqual(row('still-readable'));
    expect(JSON.stringify(s.state.items.value)).not.toMatch(/缓存|撤权响应/);
    expect(s.state.hits.value).toEqual([]);expect(s.state.searched.value).toBe(false);
    expect(s.state.error.value).toContain('无法核验');expect(reader.list).toHaveBeenCalledTimes(1);s.stop();
  });
  it.each(invalidStatuses)('replaces cached validity on %s and keeps other documents searchable',async status=>{
    const reader=client([{...row(),excerpt:'旧摘要',evidence:'旧依据'},row('still-readable')]),s=setup(reader);
    await flush();s.state.query.value='评分';await s.state.search();expect(s.state.hits.value).toHaveLength(1);
    reader.search.mockResolvedValueOnce([{...row(),status,excerpt:'失效响应摘要',evidence:'失效响应依据'}]);
    await s.state.search();
    expect(s.state.items.value[0]).toEqual({documentId:'doc-one',title:'合成课程讲义',status});
    expect(s.state.items.value[1]).toEqual(row('still-readable'));
    expect(JSON.stringify(s.state.items.value)).not.toMatch(/旧摘要|旧依据|失效响应/);
    expect(s.state.hits.value).toEqual([]);expect(s.state.searched.value).toBe(false);
    expect(s.state.error.value).toContain('无法核验');expect(reader.list).toHaveBeenCalledTimes(1);
    reader.search.mockResolvedValueOnce([row('still-readable')]);await s.state.search();
    expect(s.state.hits.value.map(item=>item.documentId)).toEqual(['still-readable']);
    // A later search cannot silently promote the invalid document; refresh must reverify it.
    reader.search.mockResolvedValueOnce([row()]);await s.state.search();
    expect(s.state.items.value[0].status).toBe(status);expect(s.state.hits.value).toEqual([]);s.stop();
  });
  it.each(invalidStatuses)('does not retain content supplied with an invalid list row (%s)',async status=>{
    const s=setup(client([{...row(),status,excerpt:'失效摘要',evidence:'失效依据'}]));await flush();
    expect(s.state.items.value).toEqual([{documentId:'doc-one',title:'合成课程讲义',status}]);s.stop();
  });
  it('does not add invalidation rows outside the known course list',async()=>{
    const s=setup(client());await flush();s.state.query.value='评分';
    s.context.reader!.search=async()=>[{...row('other-course'),status:'original_missing'}];
    await s.state.search();expect(s.state.items.value).toEqual([row()]);expect(s.state.hits.value).toEqual([]);s.stop();
  });
  it.each(['ownerId','courseId','revision'] as const)('ignores a late invalidation after %s changes',async key=>{
    const reader=client(),s=setup(reader);await flush();const pending=deferred<CourseMaterialReadItem[]>();
    reader.search.mockReturnValueOnce(pending.promise);s.state.query.value='评分';const old=s.state.search();
    if(key==='revision')s.context.revision=2;else s.context[key]='another';await flush();
    pending.resolve([{...row(),status:'document_changed'}]);await old;
    expect(s.state.items.value).toEqual([row()]);expect(s.state.error.value).toBe('');s.stop();
  });
  it('does not apply any invalidation from a malformed search response',async()=>{
    const reader=client(),s=setup(reader);await flush();s.state.query.value='评分';
    reader.search.mockResolvedValueOnce([{...row(),status:'original_missing'},{...row('bad'),status:'invented'} as any]);
    await s.state.search();expect(s.state.items.value).toEqual([row()]);expect(s.state.hits.value).toEqual([]);s.stop();
  });
  it('does not let earlier query results replace a later query or a cleared input',async()=>{
    const reader=client(),s=setup(reader);await flush();const pending=deferred<CourseMaterialReadItem[]>();
    reader.search.mockReturnValueOnce(pending.promise);s.state.query.value='旧查询';const old=s.state.search();
    s.state.query.value='新查询';await s.state.search();expect(s.state.hits.value).toHaveLength(1);
    s.state.query.value='';pending.resolve([{...row(),title:'旧查询私有内容'}]);await old;
    expect(s.state.hits.value).toEqual([]);expect(s.state.searching.value).toBe(false);s.stop();
  });
  it('drops pending search results on identity changes even when document IDs coincide',async()=>{
    const reader=client(),s=setup(reader);await flush();const pending=deferred<CourseMaterialReadItem[]>();
    reader.search.mockReturnValueOnce(pending.promise);s.state.query.value='成绩';const search=s.state.search();
    s.context.ownerId='owner-two';await flush();pending.resolve([{...row(),title:'前一账号'}]);await search;
    expect(s.state.hits.value).toEqual([]);expect(s.state.query.value).toBe('');s.stop();
  });
  it('a refresh cancels pending searches and a replaced client invalidates old responses',async()=>{
    const reader=client(),s=setup(reader);await flush();const pending=deferred<CourseMaterialReadItem[]>();
    reader.search.mockReturnValueOnce(pending.promise);s.state.query.value='任务';const search=s.state.search();
    s.context.reader=client([row('new-client')]);await flush();pending.resolve([row()]);await search;
    expect(s.state.items.value[0].documentId).toBe('new-client');expect(s.state.hits.value).toEqual([]);s.stop();
  });
  it('rejects blank and excessive queries without requests',async()=>{
    const reader=client(),s=setup(reader);await flush();s.state.query.value=' ';await s.state.search();
    s.state.query.value='字'.repeat(201);await s.state.search();expect(reader.search).not.toHaveBeenCalled();s.stop();
  });
});
