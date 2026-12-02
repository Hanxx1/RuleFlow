import {scenarioFields,scenarios,type Field,type FormValues,type Scenario} from './scenarios'
import {validPositions,type StoredPositions} from './genericDraftMapping'
import {beginDraftRevocation,completeDraftRevocation,draftIdentity,getPendingDraftRevocation} from './savedDraftSession'

export const draftRetentionDays = 7
export const draftRetentionMs = draftRetentionDays * 24 * 60 * 60 * 1000
const genericDraftFields: Field[] = [
  {id:'name',label:'姓名'},
  {id:'studentId',label:'学号'},
  {id:'college',label:'院系'},
  {id:'major',label:'专业'},
  {id:'className',label:'班级'},
  {id:'gender',label:'性别'},
]
const allowedFields = new Set(genericDraftFields.map(field=>field.id))
const storeName = 'accounts'
const channelName = 'campusweave-form-draft-logout'

export type SavedFormDraft = {
  key:string; scenarioId:string; revision:number; values:FormValues; savedAt:number
}
export type DraftReference = {batchId:string; sourceId:string; documentId:string; documentRevision:number; sha256:string; positions?:StoredPositions}
export type DraftState = {epoch:number; revision:number; records:SavedFormDraft[]; completedRevocations?:string[]}
export type DraftSession = {owner:string; epoch:number}
export type DraftOperation = {type:'open'} | {type:'logout'; revocationId:string} | ({epoch:number; batch:string} & (
  {type:'read'|'clear'} |
  {type:'save'; key:string; scenarioId:string; values:FormValues; revision:number}
))

export class DraftRevisionConflict extends Error {
  constructor() { super('草稿已被其他页面更新、清除或已到期。当前输入仍在，请重新读取保存状态。') }
}
export class DraftSessionExpired extends Error {
  constructor(message='该账号的草稿会话已结束。请重新登录后再保存或读取草稿。') { super(message) }
}

export class DraftRevocationPending extends DraftSessionExpired {
  constructor(message='上次退出时未能清理本机草稿，草稿暂不可用。请检查浏览器存储后重新登录。') { super(message) }
}

function pendingRevocation(owner:string) {
  try { return getPendingDraftRevocation(owner) }
  catch { throw new DraftRevocationPending('本机草稿清理状态无法确认，草稿暂不可用。请检查浏览器存储后重新登录。') }
}

export function readDraftReference(key:string): DraftReference | undefined {
  try {
    const data: unknown = JSON.parse(key)
    if (!Array.isArray(data) || (data.length!==5 && (data.length!==6 || !validPositions(data[5])))) return
    const [batchId,sourceId,documentId,documentRevision,sha256] = data
    if ([batchId,sourceId,documentId].some(value=>typeof value!=='string' || !draftIdentity.test(value)) ||
        !Number.isSafeInteger(documentRevision) || documentRevision<0 ||
        typeof sha256!=='string' || !/^[0-9a-f]{64}$/.test(sha256)) return
    return {batchId,sourceId,documentId,documentRevision,sha256,...(data.length===6 ? {positions:data[5]} : {})}
  } catch { return undefined }
}

export function recoverableFields(scenario:Scenario) {
  return scenarioFields(scenario).filter(field=>allowedFields.has(field.id) && !field.sensitive &&
    (scenario.id==='imported-template' ? field.export!==false : field.reusable))
}

function isValidDraftValue(field:Field,value:unknown): value is string {
  if (typeof value!=='string') return false
  const length = [...value].length
  return length<=(field.max ?? 40) && length>=(field.min ?? 0) &&
    (!field.choices || field.choices.includes(value))
}

export function allowedValues(scenario:Scenario,values:FormValues): FormValues {
  return Object.fromEntries(recoverableFields(scenario).flatMap(field=>{
    const value = values[field.id]
    return isValidDraftValue(field,value) && value.trim() ? [[field.id,value]] : []
  }))
}

export function validateDraftValues(scenario:Scenario | undefined,values:FormValues): FormValues {
  const validated: FormValues = {}
  const fields = scenario ? recoverableFields(scenario) : genericDraftFields
  for (const field of fields) {
    const value = values[field.id]
    if (value===undefined || (typeof value==='string' && !value.trim())) continue
    if (!isValidDraftValue(field,value)) {
      throw Error('保存草稿失败：'+field.label+'不符合模板要求。请更正或清空后再保存。')
    }
    validated[field.id] = value
  }
  return validated
}

export function applyDraftOperation(previous:DraftState | undefined,operation:DraftOperation,now:number) {
  const original:DraftState = previous ?? {epoch:0,revision:0,records:[]}
  if (operation.type==='logout') {
    const completed = original.completedRevocations ?? []
    if (completed.includes(operation.revocationId)) return {state:original}
    // Keep older IDs too: a delayed retry can arrive after another independent logout.
    return {state:{epoch:original.epoch+1,revision:0,records:[],
      completedRevocations:[...completed,operation.revocationId]},revoked:true}
  }
  const active = original.records.filter(draft=>now<draft.savedAt+draftRetentionMs)
  const state = active.length===original.records.length ? original : {...original,records:active}
  if (!('epoch' in operation)) return {state}
  if (operation.epoch!==state.epoch) throw new DraftSessionExpired()
  if (!draftIdentity.test(operation.batch)) throw Error('表单批次无效，请重新打开通知。')
  const batchRecords = state.records.filter(draft=>readDraftReference(draft.key)?.batchId===operation.batch)
  if (operation.type==='read') return {state,drafts:batchRecords}
  if (operation.type==='clear') {
    return {state:{...state,records:state.records.filter(draft=>!batchRecords.includes(draft))}}
  }
  if (operation.type!=='save') throw Error('无法核对草稿操作。')
  const scenario = scenarios.find(item=>item.id===operation.scenarioId)
  const reference = readDraftReference(operation.key)
  const generic = operation.scenarioId==='imported-template' && Boolean(reference?.positions)
  if ((!scenario && !generic) || Boolean(reference?.positions)!==generic || reference?.batchId!==operation.batch) {
    throw Error('原件版本待核对，请重新打开表单。')
  }
  const matching = batchRecords.find(draft=>draft.key===operation.key)
  if ((matching?.revision ?? 0)!==operation.revision) throw new DraftRevisionConflict()
  const values = validateDraftValues(scenario,operation.values)
  const saved = {key:operation.key,scenarioId:operation.scenarioId,revision:state.revision+1,
    values,savedAt:now}
  return {state:{...state,revision:saved.revision,records:[...state.records.filter(draft=>draft!==matching),saved]},
    saved, drafts:[...batchRecords.filter(draft=>draft!==matching),saved]}
}

function openDraftDatabase() {
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request = indexedDB.open('campusweave-form-drafts',1)
    request.onupgradeneeded = ()=>request.result.createObjectStore(storeName)
    request.onsuccess = ()=>resolve(request.result)
    request.onerror = ()=>reject(Error('本机草稿库无法打开，请检查浏览器存储设置。'))
  })
}

async function transact(owner:string,operation:DraftOperation) {
  if (!draftIdentity.test(owner)) throw Error('请使用当前登录账户保存草稿。')
  const db = await openDraftDatabase()
  try {
    // Every account operation shares one transaction queue across tabs.
    return await new Promise<ReturnType<typeof applyDraftOperation>>((resolve,reject)=>{
      const tx = db.transaction(storeName,'readwrite')
      const store = tx.objectStore(storeName)
      const read = store.get(owner)
      let result: ReturnType<typeof applyDraftOperation>
      let failure: unknown
      read.onsuccess = ()=>{
        try {
          if (operation.type!=='logout' && pendingRevocation(owner)!==null) throw new DraftRevocationPending()
          result = applyDraftOperation(read.result,operation,Date.now())
          if (read.result!==result.state && (read.result || result.state.epoch || result.state.records.length)) {
            store.put(result.state,owner)
          }
        } catch (error) {
          failure = error
          tx.abort()
        }
      }
      tx.oncomplete = ()=>resolve(result)
      tx.onabort = ()=>reject(failure || Error('本机草稿操作失败，当前填写内容仍在。'))
    })
  } finally { db.close() }
}

export async function openDraftSession(owner:string) {
  const revocationId = pendingRevocation(owner)
  if (revocationId!==null) {
    try { await revokeDraftSessions(owner,revocationId) }
    catch { throw new DraftRevocationPending() }
  }
  return (await transact(owner,{type:'open'})).state.epoch
}

export async function readFormDrafts(session:DraftSession,batch:string) {
  return (await transact(session.owner,{type:'read',epoch:session.epoch,batch})).drafts!
}

export async function saveFormDraft(session:DraftSession,batch:string,key:string,scenarioId:string,
                                    values:FormValues,revision:number) {
  const result = await transact(session.owner,{type:'save',epoch:session.epoch,batch,key,scenarioId,values,revision})
  return {saved:result.saved!,drafts:result.drafts!}
}

export async function clearFormDrafts(session:DraftSession,batch:string) {
  await transact(session.owner,{type:'clear',epoch:session.epoch,batch})
}

export async function revokeDraftSessions(owner:string,revocationId=beginDraftRevocation(owner)) {
  const {state,revoked} = await transact(owner,{type:'logout',revocationId})
  completeDraftRevocation(owner,revocationId)
  if (!revoked || typeof BroadcastChannel==='undefined') return
  // The transaction guards old tabs even if they miss this notification.
  try {
    const channel = new BroadcastChannel(channelName)
    try { channel.postMessage({owner,epoch:state.epoch}) }
    finally { channel.close() }
  } catch { /* The durable revocation has already committed. */ }
}

export function observeDraftSessionRevocation(onRevoke:(owner:string,epoch:number)=>void) {
  if (typeof BroadcastChannel==='undefined') return
  const channel = new BroadcastChannel(channelName)
  channel.onmessage = ({data})=>{
    if (typeof data?.owner==='string' && draftIdentity.test(data.owner) && Number.isSafeInteger(data.epoch)) {
      onRevoke(data.owner,data.epoch)
    }
  }
  return ()=>channel.close()
}
