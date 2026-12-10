import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPinia,disposePinia,setActivePinia} from 'pinia';
import {clearShared,readShared,takeSharedFiles} from '../../core/native/share';
import {useAccountStore} from '../../stores/account';
import {useImportDraftStore} from './draftStore';

vi.mock('../../core/native/share',()=>({clearShared:vi.fn(),readShared:vi.fn(),takeSharedFiles:vi.fn()}));

let state:ReturnType<typeof createPinia>;
const identity=(id:string)=>({id,email:id+'@example.invalid'});
const share=(id:string,text:string)=>({id,kind:'text' as const,text,state:'pending'});
const fileShare={id:'file',kind:'file' as const,state:'pending',local_path:'/synthetic/cache'};
const attachment=()=>new File(['sample'],'synthetic.txt',{type:'text/plain'});

describe('import draft ownership and shares',()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    state=createPinia();
    setActivePinia(state);
    vi.mocked(clearShared).mockResolvedValue(undefined);
  });
  afterEach(()=>disposePinia(state));

  it('clears all fields synchronously on logout and isolates login from guest inputs',()=>{
    const account=useAccountStore();
    account.user=identity('account-a');
    const draft=useImportDraftStore();
    draft.$patch({title:'A title',text:'A notice',url:'https://example.invalid/a',files:[attachment()],cameFromShare:true});
    expect(useImportDraftStore().sources).toHaveLength(3);
    account.user=null;
    expect(draft.$state).toMatchObject({title:'',text:'',url:'',files:[],cameFromShare:false,shareCount:0});
    draft.text='guest notice';
    draft.files=[attachment()];
    account.user=identity('account-b');
    expect(draft.sources).toEqual([]);
    draft.text='B notice';
    account.user=identity('account-a');
    expect(draft.text).toBe('');
  });

  it('keeps the same seen IDs on reentry and admits later IDs only once',async()=>{
    const draft=useImportDraftStore();
    const first=share('first','首次分享');
    const next=share('second','下一条分享');
    vi.mocked(readShared).mockResolvedValueOnce([first]).mockResolvedValue([first,next]);
    await draft.loadShares();
    await Promise.all([useImportDraftStore().loadShares(),useImportDraftStore().loadShares()]);
    expect(draft.text).toBe('首次分享\n下一条分享');
    expect(clearShared).not.toHaveBeenCalled();
  });

  it('clears only the draft snapshot and suppresses retained IDs after a failed native clear',async()=>{
    const draft=useImportDraftStore();
    const first=share('first','旧通知');
    const next=share('second','新通知');
    vi.mocked(readShared).mockResolvedValueOnce([first]).mockResolvedValue([first,next]);
    vi.mocked(clearShared).mockRejectedValueOnce(new Error('synthetic bridge failure'));
    await draft.loadShares();
    const snapshot=draft.captureDraft();
    const discarded=draft.runWithDraft(async()=>snapshot.finish()?.cleared);
    await Promise.all([discarded,draft.loadShares()]);
    expect(await discarded).toBe(false);
    expect(draft.text).toBe('新通知');
    expect(clearShared).toHaveBeenNthCalledWith(1,['first']);
    expect(clearShared).toHaveBeenNthCalledWith(2,['first']);
    await draft.captureDraft().finish()?.cleared;
    expect(clearShared).toHaveBeenLastCalledWith(['second']);
  });

  it('drops late file content and retires only claimed IDs on account handoff',async()=>{
    const account=useAccountStore();
    account.user=identity('account-a');
    const draft=useImportDraftStore();
    const first=share('first','A 通知');
    const next=share('second','B 新通知');
    vi.mocked(readShared).mockResolvedValueOnce([first,fileShare]).mockResolvedValue([first,fileShare,next]);
    vi.mocked(clearShared).mockRejectedValue(new Error('synthetic bridge failure'));
    let acceptFile!:(files:File[])=>void;
    let started!:()=>void;
    const reading=new Promise<void>(resolve=>{started=resolve});
    vi.mocked(takeSharedFiles).mockImplementationOnce(()=>new Promise(resolve=>{acceptFile=resolve;started()}));
    const stale=draft.loadShares();
    await reading;
    account.user=null;
    account.user=identity('account-b');
    await draft.loadShares();
    acceptFile([attachment()]);
    await stale;
    expect(draft.text).toBe('');
    expect(draft.unassignedShareCount).toBe(1);
    expect(draft.files).toEqual([]);
    expect(takeSharedFiles).toHaveBeenCalledTimes(1);
    expect(clearShared).toHaveBeenCalledWith(['first','file']);
    expect(clearShared).not.toHaveBeenCalledWith(expect.arrayContaining(['second']));
  });

  it.each(['before','after'] as const)('preserves unassigned shares when a stale native read takes its snapshot %s handoff',async timing=>{
    const account=useAccountStore();
    account.user=identity('account-a');
    const draft=useImportDraftStore();
    const known=share('known','A 的已带入通知');
    const old={...share('old','A 的未带入通知'),created_at:10};
    const fresh={...fileShare,id:'fresh',created_at:20};
    const queue:Awaited<ReturnType<typeof readShared>>=[known];
    const snapshot=()=>queue.slice();
    let release!:()=>void;
    let started!:()=>void;
    const reading=new Promise<void>(resolve=>{started=resolve});
    vi.mocked(readShared).mockImplementation(async()=>snapshot());
    vi.mocked(clearShared).mockImplementation(async ids=>{
      for(let i=queue.length-1;i>=0;i--)if(ids?.includes(queue[i].id))queue.splice(i,1);
    });
    await draft.loadShares();
    expect(draft.text).toBe(known.text);
    queue.push(old);
    const earlier=snapshot();
    vi.mocked(readShared).mockImplementationOnce(()=>new Promise(resolve=>{
      release=()=>resolve(timing==='before'?earlier:snapshot());
      started();
    }));
    const stale=draft.loadShares();
    await reading;
    account.user=identity('account-b');
    queue.push(fresh);
    await draft.loadShares();
    expect(draft.unassignedShareCount).toBe(2);
    release();
    await stale;
    await draft.loadShares();
    expect(draft.sources).toEqual([]);
    expect(takeSharedFiles).not.toHaveBeenCalled();
    expect(vi.mocked(clearShared).mock.calls).toEqual([[['known']]]);
    expect(queue.map(item=>item.id)).toEqual(['old','fresh']);
    draft.text='B 自己粘贴的通知';
    expect(draft.captureDraft().finish()).toBeDefined();
    expect(queue.map(item=>item.id)).toEqual(['old','fresh']);
    expect(draft.unassignedShareCount).toBe(2);
  });

  it('leaves a newer draft and its share IDs intact when a submitted snapshot finishes late',async()=>{
    const known=share('known','首次分享');
    vi.mocked(readShared).mockResolvedValue([known]);
    await useImportDraftStore().loadShares();
    const draft=useImportDraftStore();
    const submitted=draft.captureDraft();
    const newer=attachment();
    draft.$patch({title:'新标题',text:'新的正文',url:'https://example.invalid/new',files:[newer]});
    expect(submitted.inputs.text).toBe(known.text);
    expect(submitted.finish()).toBeUndefined();
    expect(draft.$state).toMatchObject({title:'新标题',text:'新的正文',url:'https://example.invalid/new',files:[newer]});
    expect(clearShared).not.toHaveBeenCalled();
    const completion=draft.captureDraft().finish();
    expect(await completion?.cleared).toBe(true);
    expect(vi.mocked(clearShared).mock.calls).toEqual([[['known']]]);
    expect(draft.sources).toEqual([]);
  });

  it('invalidates snapshots once a draft is edited, even if the values are restored',()=>{
    const draft=useImportDraftStore();
    draft.text='初始正文';
    const submitted=draft.captureDraft();
    draft.text='新正文';
    draft.text='初始正文';
    expect(submitted.isCurrent()).toBe(false);
    expect(submitted.finish()).toBeUndefined();
    expect(draft.text).toBe('初始正文');
  });

  it('invalidates post-save navigation when input starts while native cleanup is pending',async()=>{
    const draft=useImportDraftStore();
    vi.mocked(readShared).mockResolvedValue([share('old','已提交正文')]);
    await draft.loadShares();
    let release!:()=>void;
    vi.mocked(clearShared).mockImplementationOnce(()=>new Promise(resolve=>{release=resolve}));
    const completed=draft.captureDraft().finish()!;
    expect(completed.isCurrent()).toBe(true);
    draft.text='清理期间的新输入';
    release();
    expect(await completed.cleared).toBe(true);
    expect(completed.isCurrent()).toBe(false);
    expect(draft.text).toBe('清理期间的新输入');
  });

  it('retries unreadable files without replaying successful text',async()=>{
    const draft=useImportDraftStore();
    vi.mocked(readShared).mockResolvedValue([share('first','有效正文'),fileShare]);
    vi.mocked(takeSharedFiles).mockRejectedValueOnce(new Error('read failed')).mockResolvedValueOnce([attachment()]);
    expect(await draft.loadShares()).toContain('部分分享内容未读取成功');
    expect(draft.text).toBe('有效正文');
    expect(draft.files).toHaveLength(0);
    expect(await draft.loadShares()).toBeUndefined();
    expect(draft.text).toBe('有效正文');
    expect(draft.files.map(file=>file.name)).toEqual(['synthetic.txt']);
  });
});
