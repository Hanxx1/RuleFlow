import {createSSRApp} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {expect,it} from 'vitest';
import CoursePreview from './CoursePreview.vue';
import {createCourse} from './courseModel';

async function editor(){
 let page:any;
 await renderToString(createSSRApp({setup(){
  page=(CoursePreview as any).setup({integrated:false},{expose:()=>{}});
  return ()=>null;
 }}));
 const course=createCourse('course','原课程','秋季');
 page.courses.value=[course];page.open(course.id);
 return {page,latest:structuredClone(course)};
}

it('keeps the live draft for a course profile edited after conflict detection',async()=>{
 const {page,latest}=await editor();page.startProfile();page.profile.value.name='旧草稿';
 latest.name='其他页面';page.reconcileDraft([latest]);
 const conflict=page.conflicts.value[0];page.profile.value.name='最新输入';
 expect(conflict.draft).toBe('最新输入');page.chooseConflict(conflict,'draft');
 expect(page.profile.value.name).toBe('最新输入');expect(page.saveBlocked.value).toBe(false);
 await page.saveProfile();expect(page.course.value.name).toBe('最新输入');
});

it('keeps the live draft for requirement state, content and source after conflict detection',async()=>{
 const {page,latest}=await editor(),row=latest.requirements[0];
 page.startRequirement(row.id);page.requirement.value.value='旧草稿';
 row.value='其他页面';page.reconcileDraft([latest]);
 const conflict=page.conflicts.value[0],input={state:'已确认',value:'新要求',source:'新依据'};
 Object.assign(page.requirement.value,input);
 expect(conflict.draft).toBe('已确认\n新要求\n依据：新依据');page.chooseConflict(conflict,'draft');
 expect(page.requirement.value).toEqual(input);expect(page.saveBlocked.value).toBe(false);
 await page.saveRequirement();expect(page.course.value.requirements[0]).toMatchObject(input);
});
