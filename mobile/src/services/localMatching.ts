import {evaluate,type Truth} from './rules';
import {resolvedFacts,type Workspace} from './clientWorkspace';
function fields(ast:any,depth=0):string[]{if(depth>32)return [];return ast?.field?[ast.field.replace('profile.','')]:Array.isArray(ast?.args)?ast.args.flatMap((x:any)=>fields(x,depth+1)):[]}
function unresolvedFields(ast:any,facts:Record<string,any>,depth=0):string[]{
 // A parent can be UNKNOWN while one of its nested alternatives is decided.
 // Reuse the evaluator at each node so those decided subtrees ask for nothing.
 if(evaluate(ast,facts,depth)!=='UNKNOWN')return [];
 if(Array.isArray(ast.args))return ast.args.flatMap((child:any)=>unresolvedFields(child,facts,depth+1));
 const field=ast.field.replace('profile.','');return field in facts?[]:[field];
}
export const factIssueLabels={missing:'尚未记录',unconfirmed:'已有资料待确认',expired:'已有资料已过期',out_of_scope:'已有资料不适用于当前事项',conflict:'存在冲突，需核对'} as const;
function factIssue(workspace:Workspace,field:string,scope:string,today:string,conflicts:string[]):keyof typeof factIssueLabels{
 if(conflicts.includes(field))return 'conflict';
 const rows=workspace.assertions.filter(a=>a.field===field);
 if(!rows.length)return 'missing';
 const scoped=rows.filter(a=>!a.scope||a.scope===scope);
 if(!scoped.length)return 'out_of_scope';
 const confirmed=scoped.filter(a=>a.confirmed);
 if(!confirmed.length)return 'unconfirmed';
 if(confirmed.every(a=>a.validUntil&&a.validUntil<today))return 'expired';
 return 'missing';
}
export function matchLocal(resources:any,workspace:Workspace,caseId:string,today=new Date(Date.now()+8*3600000).toISOString().slice(0,10)){
 const resolved=resolvedFacts(workspace,caseId,today),sourceRefs=new Set((resources.evidence||[]).map((e:any)=>e.id));
 const rows=(resources.rules||[]).filter((r:any)=>r.kind!=='action_trigger').map((rule:any)=>{
  const required=[...new Set(fields(rule.ast))];const refs=rule.evidence_ids||rule.ast?.evidence||[];let value:Truth='UNKNOWN',missing:string[]=[];
  const grounded=!!refs.length&&refs.every((id:string)=>sourceRefs.has(id));
  if(grounded){try{value=evaluate(rule.ast,resolved.facts);missing=[...new Set(unresolvedFields(rule.ast,resolved.facts))]}catch{value='UNKNOWN'}}
  // A satisfied alternative or a false condition needs no additional facts.
  // Missing notice evidence must not ask the user to disclose more profile data.
  return {id:rule.id,label:rule.label||rule.title||'条件',value,required,missing,grounded,
   factIssues:missing.map(field=>({field,reason:factIssue(workspace,field,caseId,today,resolved.conflicts)})),
   ruleEvidence:refs.filter((id:string)=>sourceRefs.has(id)),profileEvidence:required.flatMap(k=>resolved.evidence[k]||[])};
 });
 const unsupported=resources.evaluation?.unsupported_conditions||[];const missingAttachments=resources.attachments?.missing_count||0;
 const relevance:Truth=rows.some((r:any)=>r.value==='FALSE')?'FALSE':!rows.length||rows.some((r:any)=>r.value==='UNKNOWN')||unsupported.length||missingAttachments?'UNKNOWN':'TRUE';
 const needed=new Set(rows.flatMap((row:any)=>row.missing)),conflicts=resolved.conflicts.filter(field=>needed.has(field));
 return {relevance,missingAttachments,reason:missingAttachments?'missing_attachments':conflicts.length?'profile_conflict':unsupported.length?'unmodeled_conditions':!rows.length||rows.some((row:any)=>!row.grounded)?'insufficient_evidence':rows.some((r:any)=>r.missing.length)?'missing_profile_fact':rows.some((row:any)=>row.value==='UNKNOWN')?'rule_unknown':'supported_rules',rows,unsupported,conflicts,revision:workspace.revision,facts:resolved.facts};
}
