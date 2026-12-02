import {describe, expect, it, vi} from 'vitest';
import {createSSRApp, effectScope, h, reactive} from 'vue';
import {renderToString} from '@vue/server-renderer';
import CourseMaterialReadPanel from './CourseMaterialReadPanel.vue';
import * as materialState from './courseMaterialReadState';

describe('CM-002 course materials availability text',()=>{
  it.each([false,true])('states no query was made when the account service is absent (enabled=%s)',async enabled=>{
    const html=await renderToString(createSSRApp({render:()=>h(CourseMaterialReadPanel,
      {ownerId:'owner',courseId:'fall',revision:1,enabled,unavailable:false})}));
    expect(html).toContain('未查询资料');expect(html).not.toContain('本次查询未返回已关联资料');
    expect(html).not.toContain('合成');expect(html).not.toContain('type="submit"');
  });
  it('asks for current records when a local update invalidates the course context',async()=>{
    const html=await renderToString(createSSRApp({render:()=>h(CourseMaterialReadPanel,
      {ownerId:'owner',courseId:'fall',revision:1,enabled:true,unavailable:true})}));
    expect(html).toContain('请先核对最新课程记录');
  });
  it.each(['document_changed','original_missing','index_missing','index_version_unknown','pending_offline'] as const)(
    'renders %s without an old hit while keeping the other document searchable',async status=>{
      const first={documentId:'first',title:'课程讲义',status:'valid' as const};
      const reader:materialState.CourseMaterialReader={list:async()=>[first,{...first,documentId:'second',title:'其他资料'}],
        search:vi.fn(async()=>[{...first,excerpt:'旧命中正文',evidence:'旧命中依据'}])};
      const props=reactive({ownerId:'owner',courseId:'fall',revision:1,enabled:true,unavailable:false,reader});
      const scope=effectScope(),state=scope.run(()=>materialState.useCourseMaterialReadState(props))!;
      await Promise.resolve();await Promise.resolve();state.query.value='评分';await state.search();
      const spy=vi.spyOn(materialState,'useCourseMaterialReadState').mockReturnValue(state);
      const render=()=>renderToString(createSSRApp({render:()=>h(CourseMaterialReadPanel,props)}));
      try {
        expect(await render()).toContain('旧命中正文');
        vi.mocked(reader.search).mockResolvedValueOnce([{...first,status,excerpt:'失效正文',evidence:'失效依据'}]);
        await state.search();const html=await render();
        expect(html).toContain(materialState.courseMaterialLabels[status]);
        expect(html).not.toMatch(/旧命中|失效正文|失效依据/);
        expect(html.match(/当前版本已核验/g)).toHaveLength(1);
        expect(html).toContain('其他资料');expect(html).not.toContain('disabled');
      } finally {spy.mockRestore();scope.stop();}
    });
  it('disables search when the last verified document becomes invalid',async()=>{
    const first={documentId:'first',title:'课程讲义',status:'valid' as const};
    const props=reactive({ownerId:'owner',courseId:'fall',revision:1,enabled:true,unavailable:false,
      reader:{list:async()=>[first],search:async()=>[{...first,status:'original_missing' as const}]}});
    const scope=effectScope(),state=scope.run(()=>materialState.useCourseMaterialReadState(props))!;
    await Promise.resolve();await Promise.resolve();state.query.value='评分';await state.search();
    const spy=vi.spyOn(materialState,'useCourseMaterialReadState').mockReturnValue(state);
    try {
      const html=await renderToString(createSSRApp({render:()=>h(CourseMaterialReadPanel,props)}));
      expect(html).toContain('原件缺失，待核对');expect(html).not.toContain('当前版本已核验');
      expect(html).toMatch(/<input[^>]*disabled/);expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
    } finally {spy.mockRestore();scope.stop();}
  });
});
