import type {AnalysisReview,ReviewSelection} from '../../services/review';

type Deadline={deadline_id?:string|null;manual_deadline?:string|null;no_deadline?:boolean};
type Decision=Deadline & {action_ids:string[];task_deadlines?:ReviewSelection['taskDeadlines']};

export function reviewSummary(review:AnalysisReview, value:unknown){
  if(!value||typeof value!=='object')return null;
  const data=value as Decision;
  const {actions,dates}=review.candidate;
  if(!Array.isArray(data.action_ids)||!data.action_ids.every(id=>actions.some(a=>a.id===id)))return null;
  const selected=actions.filter(a=>data.action_ids.includes(a.id));
  function date(choice:Deadline){
    if(choice.no_deadline)return '暂不设置';
    if(choice.manual_deadline)return choice.manual_deadline;
    if(choice.deadline_id)return dates.find(d=>d.id===choice.deadline_id)?.raw||'日期待核对';
    return '日期待选择';
  }
  return {
    deadline:date(data),
    source:data.manual_deadline?'人工填写':data.deadline_id?'通知原文':'',
    quote:data.deadline_id?dates.find(d=>d.id===data.deadline_id)?.quote:'',
    rows:selected.map(action=>{
      const override=data.task_deadlines?.[action.id];
      return {id:action.id,title:action.title,override:override?date(override):''};
    })
  };
}
