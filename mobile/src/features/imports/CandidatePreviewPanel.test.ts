import {createApp,effectScope,reactive,ssrContextKey} from 'vue';
import {renderToString} from '@vue/server-renderer';
import {createSSRApp,h} from 'vue';
import {expect,it,vi} from 'vitest';
import CandidatePreviewPanel from './CandidatePreviewPanel.vue';
import {api} from '../../core/http';

vi.mock('../../core/http',()=>({api:vi.fn()}));
const props=()=>({batchId:'batch',revision:1,ownerId:'owner',sources:[{id:'source',name:'通知',status:'ready'}]});

it('renders explicit consent and read-only boundary without execution controls',async()=>{
  const html=await renderToString(createSSRApp({render:()=>h(CandidatePreviewPanel,props())}));
  expect(html).toContain('不会创建事项或任务');expect(html).toContain('同意本次模型处理');
  expect(html).not.toContain('确认创建');expect(api).not.toHaveBeenCalled();
});

it('clears selection, consent and a pending result synchronously on account or version change',async()=>{
  let resolve!:(value:unknown)=>void;
  vi.mocked(api).mockImplementation(()=>new Promise(done=>{resolve=done}));
  const scope=effectScope(),app=createApp({});app.provide(ssrContextKey,{});
  const input=reactive(props());
  const page:any=app.runWithContext(()=>scope.run(()=>(CandidatePreviewPanel as any).setup(input,{expose:()=>{},emit:vi.fn()})));
  try{
    page.selected.value=['source'];page.consent.value=true;
    const request=page.preview();expect(page.state.busy).toBe(true);
    input.ownerId='other';expect(page.selected.value).toEqual([]);expect(page.consent.value).toBe(false);
    resolve({batch_id:'batch',batch_revision:1,selected_source_ids:['source'],persisted:false,candidates:[]});
    await request;expect(page.state.result).toBeNull();
    page.selected.value=['source'];page.consent.value=true;input.revision++;
    expect(page.selected.value).toEqual([]);expect(page.consent.value).toBe(false);
  }finally{scope.stop()}
});

it('does not retry a timeout when no preview status query exists',async()=>{
  vi.mocked(api).mockReset().mockRejectedValue({code:'CANDIDATE_DEADLINE_EXCEEDED'});
  const scope=effectScope(),app=createApp({});app.provide(ssrContextKey,{});
  const page:any=app.runWithContext(()=>scope.run(()=>(CandidatePreviewPanel as any).setup(reactive(props()),{expose:()=>{},emit:vi.fn()})));
  try{
    page.selected.value=['source'];page.consent.value=true;await page.preview();
    expect(page.uncertain.value).toBe(true);expect(page.consent.value).toBe(false);
    page.consent.value=true;await page.preview();expect(api).toHaveBeenCalledTimes(1);
    page.cancel();expect(page.uncertain.value).toBe(true);
  }finally{scope.stop()}
});
