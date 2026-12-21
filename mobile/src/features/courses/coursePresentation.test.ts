import {expect,it} from 'vitest';
import {byPriority,courseSymbol,courseTone,requirementSummary} from './coursePresentation';
import {createCourse} from './courseModel';

it('assigns local symbols and keeps the course colour independent of its title',()=>{
  const course=createCourse('stable-id','软件工程','2026 秋季');
  const tone=courseTone(course.id);
  expect(courseSymbol(course.name)).toBe('code');
  course.name='高等数学';
  expect(courseSymbol(course.name)).toBe('math');
  expect(courseTone(course.id)).toBe(tone);
  expect(['数据结构','计算机网络','人机交互','大学英语','任选课'].map(courseSymbol))
    .toEqual(['tree','network','layers','language','book']);
});

it('keeps missing, pending and explicitly waived requirements distinct',()=>{
  const rows=createCourse('test','课程','秋季').requirements;
  rows[1].state='已确认';rows[2].state='明确无要求';rows[3].state='待核对';
  expect(requirementSummary(rows)).toMatchObject({pending:1,missing:3,label:'1 项待核对 · 3 项未记录'});
  expect([...rows].sort(byPriority).map(r=>r.label)).toEqual(['分组','考勤','项目','作业','考试与评分','实验']);
  expect(requirementSummary(rows.slice(1,3)).label).toBe('已核对');
  expect(requirementSummary([rows[1]]).label).toBe('全部已确认');
  expect(requirementSummary([]).label).toBe('暂无要求');
});
