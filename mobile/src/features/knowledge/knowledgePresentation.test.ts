import {createSSRApp,h} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {expect,it} from 'vitest';
import {documentTone,highlightedText} from './knowledgePresentation';
import KnowledgeSource from './KnowledgeSource.vue';

it('marks exact original words without interpreting punctuation, markup or inferred matches',async()=>{
  const quote='考勤 (A+)：请假申请 <script>考勤</script>';
  const parts=highlightedText(quote,'考勤 (A+) 请假 申请表');
  expect(parts.filter(p=>p.hit).map(p=>p.text)).toEqual(['考勤','(A+)','请假','考勤']);
  expect(parts.map(p=>p.text).join('')).toBe(quote);
  expect(highlightedText('课前签到','考勤')).toEqual([{text:'课前签到',hit:false}]);
  const item={id:'a',title:'课程大纲',quote,reference:{locator:'片段 2',page:3},match_score:0.9182};
  const html=await renderToString(createSSRApp({render:()=>h(KnowledgeSource,{item,query:'考勤'})}));
  expect(html).toContain('片段 2');expect(html).toContain('页码');
  expect(html).toContain('&lt;script&gt;');expect(html).not.toContain('<script>');
  expect(html).not.toContain('0.9182');expect(html).toMatch(/<mark[^>]*>考勤<\/mark>/);
});

it('uses a stable document colour across result order and fragments',()=>{
  const reference={document_id:'doc'};
  expect(documentTone({id:'first',reference})).toBe(documentTone({id:'second',reference}));
});
