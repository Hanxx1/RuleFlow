import {afterEach,describe,expect,it,vi} from 'vitest'
import {applyDraftOperation,DraftRevisionConflict,DraftSessionExpired,draftRetentionMs,
  openDraftSession,readDraftReference,readFormDrafts,recoverableFields,revokeDraftSessions,saveFormDraft,
  type DraftOperation,type DraftState} from './savedFormDrafts'
import {clearOwnerFormDrafts,savedDraftReturnPath} from './savedDraftSession'
import {scenarios,type FormValues} from './scenarios'

const form = scenarios.find(scenario=>scenario.id==='photo')!
const reference = (batch='batch-a',source='form-a',revision=0,hash='a') =>
  JSON.stringify([batch,source,'document-a',revision,hash.repeat(64)])
const key = reference()
const start = 1_800_000_000_000
const save = (values:FormValues,revision=0,change:Partial<Extract<DraftOperation,{type:'save'}>> = {}):DraftOperation =>
  ({type:'save',epoch:0,batch:'batch-a',key,scenarioId:form.id,values,revision,...change})
const read = (state:DraftState,batch='batch-a',epoch=0,now=start) =>
  applyDraftOperation(state,{type:'read',epoch,batch},now).drafts

function draftStorage() {
  const records = new Map<string,string>()
  const local = {
    getItem: (key:string)=>records.get(key) ?? null,
    setItem: (key:string,value:string)=>{records.set(key,value)},
    removeItem: (key:string)=>{records.delete(key)},
  }
  const drafts = new Map<string,DraftState>()
  let failWrite = false
  let pauseNextOpen: Promise<void> | undefined
  const database = {
    close:()=>{},
    transaction(){
      const request:{result?:DraftState;onsuccess?:()=>void} = {}
      let aborted = false
      const tx:{
        oncomplete?:()=>void; onabort?:()=>void;
        abort:()=>void; objectStore:()=>{get:(owner:string)=>typeof request;put:(state:DraftState,owner:string)=>void}
      } = {
        abort:()=>{aborted=true;queueMicrotask(()=>tx.onabort?.())},
        objectStore:()=>({
          get(owner){request.result=drafts.get(owner);return request},
          put(state,owner){
            if(failWrite)throw Error('test write failure')
            drafts.set(owner,state)
          },
        }),
      }
      queueMicrotask(()=>{request.onsuccess?.();if(!aborted)tx.oncomplete?.()})
      return tx
    },
  }
  vi.stubGlobal('localStorage',local)
  vi.stubGlobal('BroadcastChannel',undefined)
  vi.stubGlobal('indexedDB',{open(){
    const request:{result:typeof database;onsuccess?:()=>void} = {result:database}
    const pause = pauseNextOpen
    pauseNextOpen = undefined
    if (pause) void pause.then(()=>request.onsuccess?.())
    else queueMicrotask(()=>request.onsuccess?.())
    return request
  }})
  return {
    failWrites(value:boolean){failWrite=value},records,local,
    delayNextOpen(){
      let resume!:()=>void
      pauseNextOpen = new Promise(resolve=>{resume=resolve})
      return resume
    },
  }
}

describe('pending draft revocation',()=>{
  afterEach(()=>{vi.unstubAllGlobals()})

  it('preserves a new draft when another tab finishes the same pending logout late',async()=>{
    const storage = draftStorage()
    const old = {owner:'owner-e',epoch:await openDraftSession('owner-e')}
    await saveFormDraft(old,'batch-a',key,form.id,{name:'旧草稿'},0)

    const resume = storage.delayNextOpen()
    const late = revokeDraftSessions(old.owner)
    vi.resetModules()
    const otherTab = await import('./savedFormDrafts')
    const current = {owner:old.owner,epoch:await otherTab.openDraftSession(old.owner)}
    await otherTab.saveFormDraft(current,'batch-a',key,form.id,{name:'重登后的新草稿'},0)

    resume()
    await late
    expect(current.epoch).toBe(old.epoch+1)
    const afterLate = {owner:old.owner,epoch:await otherTab.openDraftSession(old.owner)}
    expect({epoch:afterLate.epoch,drafts:await otherTab.readFormDrafts(afterLate,'batch-a')}).toMatchObject({
      epoch:current.epoch,drafts:[{values:{name:'重登后的新草稿'}}],
    })

    await otherTab.revokeDraftSessions(old.owner)
    const nextEpoch = await otherTab.openDraftSession(old.owner)
    expect(nextEpoch).toBe(current.epoch+1)
    await expect(otherTab.readFormDrafts({owner:old.owner,epoch:nextEpoch},'batch-a')).resolves.toEqual([])
  })

  it('retries a failed logout after restart before opening the same owner’s drafts',async()=>{
    const storage = draftStorage()
    const old = {owner:'owner-a',epoch:await openDraftSession('owner-a')}
    await saveFormDraft(old,'batch-a',key,form.id,{name:'旧草稿'},0)
    storage.failWrites(true)
    await expect(revokeDraftSessions(old.owner)).rejects.toThrow()

    vi.resetModules()
    const restored = await import('./savedFormDrafts')
    storage.failWrites(false)
    const epoch = await restored.openDraftSession(old.owner)
    expect(epoch).toBe(old.epoch+1)
    await expect(restored.readFormDrafts({owner:old.owner,epoch},'batch-a')).resolves.toEqual([])
    await expect(restored.readFormDrafts(old,'batch-a')).rejects.toThrow('草稿会话已结束')
    expect(storage.records.size).toBe(0)
  })

  it('blocks open, read and save for the affected owner while revocation still fails',async()=>{
    const storage = draftStorage()
    const old = {owner:'owner-b',epoch:await openDraftSession('owner-b')}
    await saveFormDraft(old,'batch-a',key,form.id,{name:'旧草稿'},0)
    storage.failWrites(true)
    await expect(revokeDraftSessions(old.owner)).rejects.toThrow()

    const pending = [...storage.records]
    await expect(openDraftSession(old.owner)).rejects.toThrow('上次退出时未能清理本机草稿')
    expect([...storage.records]).toEqual(pending)
    await expect(readFormDrafts(old,'batch-a')).rejects.toThrow('上次退出时未能清理本机草稿')
    await expect(saveFormDraft(old,'batch-a',key,form.id,{name:'迟到写入'},1)).rejects.toThrow('上次退出时未能清理本机草稿')
    await expect(openDraftSession('owner-c')).resolves.toBe(0)
  })

  it('keeps the current runtime blocked when writing the pending marker also fails',async()=>{
    const storage = draftStorage()
    const old = {owner:'owner-d',epoch:await openDraftSession('owner-d')}
    await saveFormDraft(old,'batch-a',key,form.id,{name:'旧草稿'},0)
    const writeMarker = vi.spyOn(storage.local,'setItem').mockImplementationOnce(()=>{throw Error('test quota failure')})
    storage.failWrites(true)
    await expect(revokeDraftSessions(old.owner)).rejects.toThrow()
    expect(storage.records.size).toBe(0)
    await expect(readFormDrafts(old,'batch-a')).rejects.toThrow('上次退出时未能清理本机草稿')

    writeMarker.mockRestore()
    storage.failWrites(false)
    await expect(openDraftSession(old.owner)).resolves.toBe(old.epoch+1)
  })
})

describe('same-device form drafts',()=>{
  it('persists only explicitly allowed template fields',()=>{
    const result = applyDraftOperation(undefined,save({
      name:'测试姓名',studentId:'00004123',gender:'女',reason:'仅本次事由',phone:'联系方式',
      identity:'身份号码',address:'住址',photo:'照片',awardName1:'奖项',filename:'自定义文件名',confirm:'true',
    }),start)
    expect(result.saved).toEqual({key,scenarioId:'photo',revision:1,
      values:{name:'测试姓名',studentId:'00004123',gender:'女'},savedAt:start})
    expect(JSON.stringify(result.state)).not.toMatch(/原因|事由|身份号码|自定义文件名|奖项|照片|联系方式|confirm/)
    const unapproved = {...form,groups:[{title:'临时字段',fields:[
      {id:'reason',label:'自定义可复用字段',reusable:true},
      {id:'name',label:'敏感姓名',reusable:true,sensitive:true},
    ]}]}
    expect(recoverableFields(unapproved)).toEqual([])
  })

  it('round-trips leading zeros and rejects invalid template choices',()=>{
    const result = applyDraftOperation(undefined,save({studentId:'00001'}),start)
    expect(result.saved?.values).toEqual({studentId:'00001'})
    expect(()=>applyDraftOperation(result.state,save({gender:'未提供'},1),start+1))
      .toThrow('保存草稿失败：性别不符合模板要求')
  })

  it('rejects an overlong name without changing the saved value or revision',()=>{
    const {state} = applyDraftOperation(undefined,save({name:'原记录'}),start)
    expect(()=>applyDraftOperation(state,save({name:'字'.repeat(13)},1),start+1))
      .toThrow('保存草稿失败：姓名不符合模板要求')
    expect(state.revision).toBe(1)
    expect(read(state)?.[0]).toMatchObject({revision:1,values:{name:'原记录'},savedAt:start})
  })

  it('commits an explicit name clear and preserves the other manual fields',()=>{
    const {state} = applyDraftOperation(undefined,save({name:'原记录',studentId:'00004123'}),start)
    const next = applyDraftOperation(state,save({name:'',studentId:'00004123'},1),start+1)
    expect(next.saved).toMatchObject({revision:2,values:{studentId:'00004123'}})
    expect(next.saved?.values).not.toHaveProperty('name')
  })

  it('rejects a 41-character Office name without overwriting Ann and accepts a clear',()=>{
    const officeKey = JSON.stringify([...JSON.parse(key),{v:1,section:-1,choices:[0],hash:'b'.repeat(64)}])
    const officeSave = (name:string,revision=0)=>save({name},revision,{key:officeKey,scenarioId:'imported-template'})
    const {state} = applyDraftOperation(undefined,officeSave('Ann'),start)
    expect(read(state)).toEqual([{key:officeKey,scenarioId:'imported-template',revision:1,values:{name:'Ann'},savedAt:start}])
    expect(()=>applyDraftOperation(state,officeSave('A'.repeat(41),1),start+1))
      .toThrow('保存草稿失败：姓名不符合模板要求')
    expect(state.revision).toBe(1)
    expect(read(state)?.[0]).toMatchObject({revision:1,values:{name:'Ann'},savedAt:start})

    const cleared = applyDraftOperation(state,officeSave('',1),start+2)
    expect(cleared.state.revision).toBe(2)
    expect(cleared.saved).toMatchObject({revision:2,values:{}})
    expect(cleared.saved?.values).toEqual({})
  })

  it('allows recovery immediately before day seven, then prunes exactly at the deadline',()=>{
    const {state} = applyDraftOperation(undefined,save({name:'到期值'}),start)
    expect(read(state,'batch-a',0,start+draftRetentionMs-1)).toHaveLength(1)
    const expired = applyDraftOperation(state,{type:'read',epoch:0,batch:'batch-a'},start+draftRetentionMs)
    expect(expired.drafts).toEqual([])
    expect(expired.state.records).toEqual([])
  })

  it('renews only on another explicit save; reading does not slide the deadline',()=>{
    const {state} = applyDraftOperation(undefined,save({name:'第一次'}),start)
    const reopened = applyDraftOperation(state,{type:'open'},start+draftRetentionMs-1)
    expect(reopened.state).toBe(state)
    const renewedAt = start+60_000
    const renewed = applyDraftOperation(state,save({name:'第二次'},1),renewedAt)
    expect(read(renewed.state,'batch-a',0,start+draftRetentionMs)?.[0]?.values.name).toBe('第二次')
    expect(read(renewed.state,'batch-a',0,renewedAt+draftRetentionMs)).toEqual([])
  })

  it('prevents stale save after expiry or clear and keeps revisions distinct after recreation',()=>{
    const first = applyDraftOperation(undefined,save({name:'原记录'}),start)
    const expiredAt = start+draftRetentionMs
    expect(()=>applyDraftOperation(first.state,save({name:'过期页面'},1),expiredAt)).toThrow(DraftRevisionConflict)
    const cleared = applyDraftOperation(first.state,{type:'clear',epoch:0,batch:'batch-a'},start).state
    expect(read(cleared)).toEqual([])
    const recreated = applyDraftOperation(cleared,save({name:'新记录'}),start+1)
    expect(recreated.saved?.revision).toBe(2)
    expect(()=>applyDraftOperation(recreated.state,save({name:'过期页面'},1),start+1)).toThrow(DraftRevisionConflict)
  })

  it('separates batches, replacement source IDs, revisions and hashes',()=>{
    const alternates=[key,reference('batch-a','form-b'),reference('batch-a','form-a',1),reference('batch-a','form-a',0,'b')]
    const inOneBatch = alternates.reduce<DraftState | undefined>((state,referenceKey,index)=>
      applyDraftOperation(state,save({name:'测试'+index},0,{key:referenceKey}),start).state,undefined)!
    const {state} = applyDraftOperation(inOneBatch,
      save({name:'其他批次'},0,{batch:'batch-b',key:reference('batch-b')}),start)
    expect(read(state)?.map(draft=>draft.key)).toEqual(alternates)
    expect(read(state,'batch-b')).toHaveLength(1)
    const cleared = applyDraftOperation(state,{type:'clear',epoch:0,batch:'batch-a'},start).state
    expect(read(cleared,'batch-b')).toHaveLength(1)
    expect(()=>applyDraftOperation(state,save({},0,{batch:'batch-b'}),start)).toThrow('原件版本待核对')
  })

  it('rejects a stale revision and removes fields the user cleared before saving',()=>{
    const {state} = applyDraftOperation(undefined,save({name:'原记录',studentId:'00004123'}),start)
    const next = applyDraftOperation(state,save({name:'新记录',studentId:''},1),start+1)
    expect(()=>applyDraftOperation(next.state,save({name:'旧标签页'},1),start+1)).toThrow(DraftRevisionConflict)
    expect(read(next.state)?.[0].values).toEqual({name:'新记录'})
  })

  it('logout removes every batch and invalidates earlier account sessions including never-edited tabs',()=>{
    const initial = applyDraftOperation(undefined,save({name:'原记录'}),start).state
    const {state} = applyDraftOperation(initial,{type:'logout',revocationId:'logout-a'},start)
    expect(state).toEqual({epoch:1,revision:0,records:[],completedRevocations:['logout-a']})
    expect(()=>read(state)).toThrow(DraftSessionExpired)
    expect(()=>applyDraftOperation(state,save({name:'迟到的首次写入'},0),start)).toThrow(DraftSessionExpired)
    expect(read(state,'batch-a',1)).toEqual([])
    expect(applyDraftOperation(state,save({name:'重新登录的草稿'},0,{epoch:1}),start).saved?.values.name)
      .toBe('重新登录的草稿')
  })

  it('ignores a repeated revocation even after a later independent logout',()=>{
    const first = {type:'logout',revocationId:'logout-a'} as const
    const second = {type:'logout',revocationId:'logout-b'} as const
    const initial = applyDraftOperation(undefined,first,start).state
    expect(applyDraftOperation(initial,first,start).state).toBe(initial)

    const next = applyDraftOperation(initial,second,start).state
    expect(next.epoch).toBe(initial.epoch+1)
    const newDraft = applyDraftOperation(next,save({name:'新草稿'},0,{epoch:next.epoch}),start).state
    expect(applyDraftOperation(newDraft,first,start).state).toBe(newDraft)
    expect(applyDraftOperation(newDraft,second,start).state).toBe(newDraft)
  })

  it('keeps only owner-specific legacy cleanup and validates the internal login destination',()=>{
    const records = new Set(['campusweave:form-draft:v1:owner-a:batch-a',
      'campusweave:form-draft:v1:owner-a:batch-b','campusweave:form-draft:v1:owner-b:batch-a','unrelated'])
    clearOwnerFormDrafts('owner-a',{
      get length(){return records.size},
      key:index=>Array.from(records)[index] ?? null,
      getItem:()=>null,setItem:()=>{},removeItem:key=>{records.delete(key)},
    })
    expect([...records]).toEqual(['campusweave:form-draft:v1:owner-b:batch-a','unrelated'])
    expect(savedDraftReturnPath('a1-b2')).toBe('/imports/a1-b2/forms')
    for (const input of ['',null,['batch-a'],'../cases','//other.example','x'.repeat(129)]) {
      expect(savedDraftReturnPath(input)).toBe('/home')
    }
    expect(readDraftReference(reference('batch-a','form-a',-1))).toBeUndefined()
  })
})
