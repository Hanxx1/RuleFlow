import {describe,expect,it,vi} from 'vitest';
import {diagnosticDetails,diagnosticServiceOrigin} from './connectionDiagnostics';

vi.mock('../core/http',()=>({apiBase:'https://service.example.invalid/private-path?token=synthetic#fragment'}));

describe('copyable connection diagnostics',()=>{
  it('uses the origin and only the explicitly selected diagnostic fields',()=>{
    expect(diagnosticServiceOrigin).toBe('https://service.example.invalid');
    expect(diagnosticDetails('web','connected',new Date('2026-12-05T01:02:03Z')).split('\n')).toEqual([
      expect.stringMatching(/^有绪 CampusWeave · 前端版本 /),
      '使用平台：web',
      '服务地址：https://service.example.invalid',
      '连接结果：服务连接正常',
      '生成时间：2026-12-05T01:02:03.000Z',
    ]);
  });
});
