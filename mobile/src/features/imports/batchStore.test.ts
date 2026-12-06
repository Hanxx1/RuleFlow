import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPinia,setActivePinia} from 'pinia';
import {api,clearSession,setSession} from '../../core/http';
import {useAccountStore} from '../../stores/account';
import {useImportBatchStore} from './batchStore';

const batch={id:'batch-1',title:'混合通知',state:'draft',revision:2,created_at:'now',updated_at:'now',started_at:null,processing_at:null,completed_at:null,source_count:2,successful_source_count:0,failed_source_count:0,sources:[],can_add_sources:true,case_id:null,result:null};
const response=(data:unknown)=>new Response(JSON.stringify({data}));
function deferred<T>(){
  let release!:(value:T)=>void;
  const promise=new Promise<T>(resolve=>{release=resolve});
  return {promise,release};
}
function signIn(id:string){
  setSession(id+'-access',id+'-refresh');
  useAccountStore().user={id,email:id+'@example.invalid'};
}

describe('import batch store',()=>{
  beforeEach(()=>{setActivePinia(createPinia());signIn('account-a')});
  afterEach(()=>{clearSession();vi.unstubAllGlobals()});

  it('persists text and URL in one batch before analysis',async()=>{
    const fetchMock=vi.fn(async(input:any,init:any={})=>{
      const url=String(input);
      if(url.endsWith('/api/v1/import-batches')&&init.method==='POST')return new Response(JSON.stringify({data:{...batch,source_count:0}}),{status:200,headers:{'Content-Type':'application/json'}});
      if(url.endsWith('/sources/text'))return new Response(JSON.stringify({data:{id:'text-1',kind:'text'}}),{status:200,headers:{'Content-Type':'application/json'}});
      if(url.endsWith('/sources/url'))return new Response(JSON.stringify({data:{id:'url-1',kind:'url'}}),{status:200,headers:{'Content-Type':'application/json'}});
      return new Response(JSON.stringify({data:batch}),{status:200,headers:{'Content-Type':'application/json'}});
    });
    vi.stubGlobal('fetch',fetchMock);
    const store=useImportBatchStore();
    const saved=await store.saveSources(undefined,{title:'混合通知',text:'通知正文',url:'https://example.com/notice',files:[]});
    expect(saved?.id).toBe('batch-1');
    expect(fetchMock.mock.calls.map(call=>String(call[0]))).toEqual(expect.arrayContaining([expect.stringContaining('/sources/text'),expect.stringContaining('/sources/url')]));
  });

  it('loads a persisted batch and starts idempotent analysis through the batch API',async()=>{
    const queued={...batch,state:'queued',started_at:'now'};
    const fetchMock=vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({data:batch}),{status:200,headers:{'Content-Type':'application/json'}}))
      .mockResolvedValueOnce(new Response(JSON.stringify({data:queued}),{status:200,headers:{'Content-Type':'application/json'}}));
    vi.stubGlobal('fetch',fetchMock);
    const store=useImportBatchStore();
    await store.load('batch-1');await store.analyze('batch-1');
    expect(store.data?.state).toBe('queued');
    expect(fetchMock.mock.calls[1][1]).toEqual(expect.objectContaining({method:'POST'}));
  });

  it('does not send the remaining URL or files after an identity change during save',async()=>{
    const fetchMock=vi.fn(async()=>{
      signIn('account-b');
      return new Response(JSON.stringify({data:{id:'text-1'}}));
    });
    vi.stubGlobal('fetch',fetchMock);
    const store=useImportBatchStore();
    await expect(store.saveSources(batch.id,{
      title:'合成通知',text:'正文',url:'https://example.invalid/notice',
      files:[new File(['test'],'sample.txt')],
    })).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/sources/text'),expect.objectContaining({method:'POST'}));
  });

  it.each(['create','readback'] as const)('ignores late save %s and preserves the new account request state',async phase=>{
    const old=deferred<Response>(),started=deferred<void>(),next=deferred<Response>();
    const persisted=new Map<string,string>();
    vi.stubGlobal('localStorage',{
      getItem:(key:string)=>persisted.get(key)??null,
      setItem:(key:string,value:string)=>persisted.set(key,value),
      removeItem:(key:string)=>persisted.delete(key),
    });
    const fetchMock=vi.fn((input:RequestInfo|URL)=>{
      const path=String(input);
      if(path.endsWith('/batch-b'))return next.promise;
      if(path.endsWith('/sources/text'))return Promise.resolve(response({id:'source-a'}));
      started.release();
      return old.promise;
    });
    vi.stubGlobal('fetch',fetchMock);
    const store=useImportBatchStore();
    const stale=store.saveSources(phase==='create'?undefined:batch.id,{
      title:'A-only title',text:'A-only text',url:'',files:[],
    });
    await started.promise;
    signIn('account-b');
    expect(store.activeBatchId).toBe('');
    expect(store.data).toBeNull();
    const current=store.load('batch-b');
    old.release(response({...batch,title:'A-only title'}));
    await expect(stale).resolves.toBeUndefined();
    expect({data:store.data,id:store.activeBatchId,error:store.error,loading:store.loading})
      .toEqual({data:null,id:'',error:'',loading:true});
    expect(persisted.size).toBe(0);
    next.release(response({...batch,id:'batch-b',title:'B-title'}));
    await current;
    expect(store.data?.title).toBe('B-title');
    expect(store.activeBatchId).toBe('batch-b');
    expect([...persisted.values()]).toEqual(['batch-b']);
  });

  it('keeps the latest requested batch when an earlier load finishes later',async()=>{
    const old=deferred<Response>();
    vi.stubGlobal('fetch',vi.fn()
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(response({...batch,id:'batch-current'})));
    const store=useImportBatchStore();
    const stale=store.load('batch-old');
    await store.load('batch-current');
    old.release(response({...batch,id:'batch-old'}));
    await expect(stale).resolves.toBeUndefined();
    expect(store.data?.id).toBe('batch-current');
    expect(store.activeBatchId).toBe('batch-current');
    expect(store.loading).toBe(false);
  });

  it('drops old analyze failures and retains only the current account active pointer',async()=>{
    const old=deferred<Response>();
    const persisted=new Map([['zhishi-active-import-batch','legacy-unknown']]);
    vi.stubGlobal('localStorage',{
      getItem:(key:string)=>persisted.get(key)??null,
      setItem:(key:string,value:string)=>persisted.set(key,value),
      removeItem:(key:string)=>persisted.delete(key),
    });
    vi.stubGlobal('fetch',vi.fn((input:RequestInfo|URL)=>String(input).endsWith('/analyze')?old.promise:Promise.resolve(response(batch))));
    const store=useImportBatchStore();
    expect(store.activeBatchId).toBe('');
    await store.load(batch.id);
    const stale=store.analyze(batch.id);
    signIn('account-b');
    expect(store.activeBatchId).toBe('');
    old.release(new Response(JSON.stringify({detail:'A-only error'}),{status:500}));
    await expect(stale).resolves.toBeUndefined();
    expect({data:store.data,error:store.error,loading:store.loading}).toEqual({data:null,error:'',loading:false});
    signIn('account-a');
    expect(store.activeBatchId).toBe(batch.id);
    expect(store.data).toBeNull();
  });

  it('never retries an old import body with the new account after a 401',async()=>{
    const old=deferred<Response>();
    const fetchMock=vi.fn(()=>old.promise);
    vi.stubGlobal('fetch',fetchMock);
    const store=useImportBatchStore();
    const stale=store.saveSources(batch.id,{title:'A title',text:'A-only text',url:'',files:[]});
    signIn('account-b');
    old.release(new Response('{}',{status:401}));
    await expect(stale).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('isolates a late refresh and still retries requests within the same session',async()=>{
    const aRefresh=deferred<Response>(),started=deferred<void>();
    const sent:string[]=[];
    vi.stubGlobal('fetch',vi.fn((input:RequestInfo|URL,init?:RequestInit)=>{
      const headers=new Headers(init?.headers);
      if(String(input).endsWith('/auth/refresh')){
        if(init?.body===JSON.stringify({token:'account-a-refresh'})){started.release();return aRefresh.promise}
        return Promise.resolve(response({access_token:'b-renewed',refresh_token:'b-next'}));
      }
      const auth=headers.get('Authorization')||'';
      sent.push(auth);
      return Promise.resolve(auth==='Bearer b-renewed'?response(batch):new Response('{}',{status:401}));
    }));
    const stale=useImportBatchStore().load(batch.id);
    await started.promise;
    signIn('account-b');
    await expect(api('/api/v1/import-batches/batch-b')).resolves.toEqual(batch);
    aRefresh.release(response({access_token:'a-renewed',refresh_token:'a-next'}));
    await expect(stale).resolves.toBeUndefined();
    await api('/api/v1/import-batches/batch-b');
    expect(sent).toEqual(['Bearer account-a-access','Bearer account-b-access','Bearer b-renewed','Bearer b-renewed']);
  });
});
