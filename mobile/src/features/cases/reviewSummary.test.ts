import {describe,it,expect} from 'vitest';
import {createSSRApp,h} from 'vue';
import {renderToString} from '@vue/server-renderer';
import type {AnalysisReview} from '../../services/review';
import ReviewSummaryCard from './ReviewSummaryCard.vue';
import {reviewSummary} from './reviewSummary';

const review:AnalysisReview={
  revision:2,status:'needs_confirmation',decision:null,
  candidate:{
    actions:['a','b','c'].map(id=>({id,title:'步骤'+id,evidence_ids:['e'],evidence_quotes:{e:'步骤'+id}})),
    dates:[{id:'d',raw:'12 月 30 日 20:00',value:'2026-12-30T20:00:00+08:00',role:'deadline',quote:'请在截止前提交报告',evidence_ids:['e'],review_reasons:[]}]
  }
};
describe('review summary',()=>{
  it('keeps submitted choices in candidate order and shows only explicit overrides',()=>{
    const data={action_ids:['c','a','b'],manual_deadline:'2026-12-30',task_deadlines:{b:{no_deadline:true},c:{deadline_id:'d'}}};
    expect(reviewSummary(review,data)?.rows.map(r=>[r.id,r.override])).toEqual([['a',''],['b','暂不设置'],['c','12 月 30 日 20:00']]);
  });
  it('distinguishes missing and explicitly declined dates',()=>{
    expect(reviewSummary(review,{action_ids:[]})?.deadline).toBe('日期待选择');
    expect(reviewSummary(review,{action_ids:[],no_deadline:true})?.deadline).toBe('暂不设置');
  });
  it('does not infer confirmed steps from unavailable decisions',()=>{
    for(const choice of [null,{}, {action_ids:['gone']}])expect(reviewSummary(review,choice)).toBeNull();
  });
  it('shows a confirmed date with the saved quote and no submission controls',async()=>{
    const choice={action_ids:['b'],deadline_id:'d'};
    const html=await renderToString(createSSRApp({render:()=>h(ReviewSummaryCard,{review:{...review,status:'confirmed',decision:choice},choice,confirmed:true})}));
    expect(html).toContain('已确认的日期与步骤');
    expect(html).toContain('请在截止前提交报告');
    expect(html).not.toContain('步骤a');
    expect(html).not.toContain('<button');
  });
  it('lists unsaved steps and their common date only once',async()=>{
    const choice={action_ids:['a','b'],manual_deadline:'2026-12-30'};
    const html=await renderToString(createSSRApp({render:()=>h(ReviewSummaryCard,{review,choice})}));
    expect(html).toContain('本次确认摘要');
    expect(html.match(/2026-12-30/g)).toHaveLength(1);
    expect(html).not.toContain('已确认的日期与步骤');
  });
});
