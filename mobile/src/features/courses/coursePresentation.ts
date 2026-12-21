import type {CoursePreview, Requirement, RequirementState} from './courseModel';

export function courseSymbol(name:string){
  if (/数据结构|算法/.test(name)) return 'tree';
  if (/网络|通信/.test(name)) return 'network';
  if (/交互|设计基础|艺术/.test(name)) return 'layers';
  if (/数学|高数|代数|微积分|概率/.test(name)) return 'math';
  if (/外语|英语|日语|法语|德语/.test(name)) return 'language';
  if (/编程|软件工程|程序设计|Python|Java|C\+\+/i.test(name)) return 'code';
  return 'book';
}

export function courseTone(id:string){
  let value=0;
  for(const char of id) value=(Math.imul(31,value)+char.charCodeAt(0))>>>0;
  return ['teal','blue','purple','clay'][value%4];
}

const priority:Record<RequirementState,number>={'待核对':0,'未记录':1,'已确认':2,'明确无要求':3};
export function byPriority(a:Requirement,b:Requirement){
  return priority[a.state]-priority[b.state];
}

export function requirementSummary(rows:CoursePreview['requirements']){
  const pending=rows.filter(r=>r.state==='待核对').length;
  const missing=rows.filter(r=>r.state==='未记录').length;
  const remaining=[pending && pending+' 项待核对',missing && missing+' 项未记录'].filter(Boolean);
  const label=remaining.join(' · ') || (rows.length===0?'暂无要求':
    rows.every(r=>r.state==='已确认')?'全部已确认':'已核对');
  return {label,pending,missing};
}
