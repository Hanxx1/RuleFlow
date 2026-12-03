const prefix = 'campusweave:form-draft:v1:'
const revocationKey = (owner:string)=>'campusweave:form-draft-logout:'+owner
const pendingRevocations = new Map<string,string>()
export const draftIdentity = /^[A-Za-z0-9-]{1,128}$/
export type DraftStorage = Pick<Storage,'length'|'key'|'getItem'|'setItem'|'removeItem'>

function ownerPrefix(owner: string) {
  if (!draftIdentity.test(owner)) throw Error('请使用当前登录账户保存草稿。')
  return prefix+owner+':'
}

export function clearOwnerFormDrafts(owner: string,storage: DraftStorage = sessionStorage) {
  const start = ownerPrefix(owner)
  for (let index=storage.length-1;index>=0;index--) {
    const key = storage.key(index)
    if (key?.startsWith(start)) storage.removeItem(key)
  }
}

export function getPendingDraftRevocation(owner:string) {
  return pendingRevocations.get(owner) ?? localStorage.getItem(revocationKey(owner))
}

export function beginDraftRevocation(owner:string) {
  if (!draftIdentity.test(owner)) throw Error('请使用当前登录账户保存草稿。')
  const key = revocationKey(owner)
  const marker = Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)
  pendingRevocations.set(owner,marker)
  // Record the intent before loading the draft database or starting its transaction.
  try { localStorage.setItem(key,marker) } catch { /* The current runtime can still retry. */ }
  return marker
}

export function completeDraftRevocation(owner:string,marker:string) {
  const key = revocationKey(owner)
  if (pendingRevocations.get(owner)===marker) pendingRevocations.delete(owner)
  try {
    if (localStorage.getItem(key)===marker) localStorage.removeItem(key)
  } catch { /* Retry if the marker could not be cleared. */ }
}

export function savedDraftReturnPath(batch: unknown) {
  return typeof batch==='string' && draftIdentity.test(batch) ? '/imports/'+batch+'/forms' : '/home'
}
