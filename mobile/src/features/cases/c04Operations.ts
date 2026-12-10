// In-memory, session/owner/case-scoped uncertainty. Nothing is persisted to disk.
// Context retains the decision/source needed for a later read, never credentials.
const locks=new Set<string>(),contexts=new Map<string,unknown>();
export const operationKey=(session:number|string,caseId:string,operation:string)=>JSON.stringify([session,caseId,operation]);
export const operationLocked=(key:string)=>locks.has(key);
export const lockOperation=(key:string,context?:unknown)=>{locks.add(key);if(context!==undefined)contexts.set(key,context)};
export const operationContext=<T>(key:string)=>contexts.get(key) as T|undefined;
export const unlockOperation=(key:string)=>{locks.delete(key);contexts.delete(key)};
