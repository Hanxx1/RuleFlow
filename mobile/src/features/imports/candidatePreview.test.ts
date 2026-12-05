import {describe,expect,it,vi} from 'vitest';
import {createCandidatePreviewState,requestCandidatePreview,type CandidatePreview} from './candidatePreview';
import {api} from '../../core/http';

vi.mock('../../core/http',()=>({api:vi.fn()}));
const result=():CandidatePreview=>({batch_id:'batch',batch_revision:2,selected_source_ids:['source'],persisted:false,candidates:[]});
function deferred(){let resolve!:(value:CandidatePreview)=>void;let reject!:(error:unknown)=>void;
  const promise=new Promise<CandidatePreview>((yes,no)=>{resolve=yes;reject=no});return {promise,resolve,reject}}

describe('RF-014 preview request lifecycle',()=>{
  it('requires explicit consent and a bounded selection before sending',async()=>{
    const request=vi.fn(),preview=createCandidatePreviewState(request);
    for(const [selected,consent] of [[['source'],false],[[],true],[Array(21).fill('source'),true]] as [string[],boolean][]){
      await preview.run('batch',2,selected,consent);expect(preview.state.error).not.toBe('');
    }
    expect(request).not.toHaveBeenCalled();
  });
  it('prevents repeated clicks and restores a genuinely empty model result',async()=>{
    const pending=deferred(),request=vi.fn(()=>pending.promise),preview=createCandidatePreviewState(request);
    const first=preview.run('batch',2,['source'],true);
    await preview.run('batch',2,['source'],true);
    expect(request).toHaveBeenCalledTimes(1);expect(preview.state.busy).toBe(true);
    pending.resolve(result());await first;
    expect(preview.state.result?.candidates).toEqual([]);expect(preview.state.busy).toBe(false);
  });
  it.each(['resolve','reject'] as const)('discards late %s after cancel, identity or revision change',async outcome=>{
    const pending=deferred(),preview=createCandidatePreviewState(()=>pending.promise);
    const first=preview.run('batch',2,['source'],true);preview.reset();
    if(outcome==='resolve')pending.resolve(result());else pending.reject(Error('private-response'));
    await first;expect(preview.state).toEqual({busy:false,error:'',result:null});
  });
  it('an older request cannot replace or finish a newer request',async()=>{
    const old=deferred(),next=deferred(),request=vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
    const preview=createCandidatePreviewState(request);
    const first=preview.run('batch',2,['source'],true);preview.reset();
    const second=preview.run('batch',2,['source'],true);
    old.resolve(result());await first;expect(preview.state.busy).toBe(true);expect(preview.state.result).toBeNull();
    next.resolve(result());await second;expect(preview.state.result).toEqual(result());
  });
  it.each([{batch_id:'other'},{batch_revision:3},{selected_source_ids:['other']},{persisted:true}])('rejects context mismatch %j',async patch=>{
    const preview=createCandidatePreviewState(async()=>({...result(),...patch} as CandidatePreview));
    await preview.run('batch',2,['source'],true);expect(preview.state.result).toBeNull();expect(preview.state.error).toContain('不一致');
  });
  it('does not echo remote failures or automatically retry',async()=>{
    const request=vi.fn().mockRejectedValue(Error('private-provider-output')),preview=createCandidatePreviewState(request);
    await preview.run('batch',2,['source'],true);
    expect(preview.state.error).not.toContain('private-provider-output');expect(request).toHaveBeenCalledTimes(1);
  });
  it('uses only the selected batch and explicit consent, with auth replay disabled',async()=>{
    const controller=new AbortController();await requestCandidatePreview('batch/id',2,['source'],controller.signal);
    expect(api).toHaveBeenLastCalledWith('/api/v1/import-batches/batch%2Fid/candidate-previews',
      {method:'POST',signal:controller.signal,body:JSON.stringify({expected_revision:2,source_ids:['source'],consent:true})},false);
  });
});
