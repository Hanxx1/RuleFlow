import {describe,expect,it} from 'vitest';
import {importFileError,progressTitle,sourceItems,sourceProblem,validImportUrl} from './c02Presentation';
describe('C02 frozen state semantics (unit evidence only)',()=>{
  it('preserves file format, count and per-format size limits',()=>{
    expect(importFileError([{name:'notice.txt',size:10}])).toBe('');
    expect(importFileError([{name:'notice.exe',size:10}])).toContain('不是当前后端支持');
    expect(importFileError(Array.from({length:11},()=>({name:'notice.txt',size:10})))).toContain('最多');
    expect(importFileError([{name:'notice.png',size:10*1024*1024+1}])).toContain('超过');
    expect(importFileError([{name:'notice.pdf',size:20*1024*1024+1}])).toContain('超过');
  });
  it('does not count a malformed or unsafe-scheme URL as an effective source',()=>{
    for(const value of ['abc','https://','javascript:alert(1)','https://name:secret@example.invalid'])expect(validImportUrl(value)).toBe(false);
    for(const value of ['','  ','https://example.invalid/notice','http://example.invalid/'])expect(validImportUrl(value)).toBe(true);
  });
  it('requires a real case id before declaring a successful result',()=>{
    for(const state of ['completed','partial_failure'] as const){
      expect(progressTitle({state,case_id:null})).toBe('分析已结束，事项结果待确认');
      expect(progressTitle({state,case_id:'actual-id'})).toBe('已生成事项');
    }
    expect(progressTitle({state:'failed',case_id:null})).toBe('分析未完成');
    expect(progressTitle({state:'processing',case_id:null})).toBe('正在分析来源');
  });
  it('maps only known DNS codes and never exposes raw internal errors',()=>{
    expect(sourceProblem({metadata:{error_code:'url_dns_failed'},error:'internal secret'})).toContain('无法解析网页地址');
    const source:any={id:'s',kind:'url',name:'合成链接',status:'failed',metadata:{url:'https://example.invalid',error_code:'unknown'},error:'secret server path'};
    const item=sourceItems([source])[0];expect(item.error).not.toContain('secret');expect(item.technical).toBe('unknown');
  });
});
