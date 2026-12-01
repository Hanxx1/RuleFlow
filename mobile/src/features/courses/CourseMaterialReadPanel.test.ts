import {describe, expect, it} from 'vitest';
import {createSSRApp, h} from 'vue';
import {renderToString} from '@vue/server-renderer';
import CourseMaterialReadPanel from './CourseMaterialReadPanel.vue';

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
});
