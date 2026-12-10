import {renderToString} from '@vue/server-renderer';
import {expect,it} from 'vitest';
import {createSSRApp,h} from 'vue';
import {createMemoryHistory,createRouter} from 'vue-router';
import BottomNav from './BottomNav.vue';

const tabs=['/home','/cases','/plan','/me'];

it.each([
  {location:'/home',tab:'/home',current:'page'},
  {location:'/courses',tab:'/home',current:'location'},
  {location:'/imports/new?share=received',tab:'/home',current:'location'},
  {location:'/imports/batch-one/sources',tab:'/home',current:'location'},
  {location:'/imports/batch-one/progress',tab:'/home',current:'location'},
  {location:'/imports/batch-one/forms',tab:'/home',current:'location'},
  {location:'/forms/import',tab:'/home',current:'location'},
  {location:'/cases/case-one/analysis',tab:'/cases',current:'location'},
  {location:'/plan?tab=schedule&case=case-one',tab:'/plan',current:'page'},
  {location:'/timetable',tab:'/plan',current:'location'},
  {location:'/knowledge',tab:'/me',current:'location'},
  {location:'/demo/forms',tab:'/me',current:'location'},
  {location:'/forms/imported',tab:undefined,current:undefined},
])('selects the applicable tab for $location',async ({location,tab,current})=>{
  const view={render:()=>null};
  const router=createRouter({history:createMemoryHistory(),routes:[
    ...tabs.map(path=>({path,component:view})),
    {path:'/:pathMatch(.*)*',component:view},
  ]});
  await router.push(location);
  const html=await renderToString(createSSRApp({render:()=>h(BottomNav)}).use(router));
  const links=html.match(/<a\b[^>]*>/g)??[];
  const selected=links.filter(link=>link.includes('aria-current='));
  expect(links).toHaveLength(tabs.length);
  expect(selected).toHaveLength(tab?1:0);
  expect(links.filter(link=>link.includes('bottom-nav__item active'))).toEqual(selected);
  if(tab){
    expect(selected[0]).toContain(`href="${tab}"`);
    expect(selected[0]).toContain(`aria-current="${current}"`);
  }
});
