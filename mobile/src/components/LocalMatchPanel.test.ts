import {describe,it,expect} from 'vitest';
import {createSSRApp,h} from 'vue';
import {renderToString} from '@vue/server-renderer';
import {createPinia} from 'pinia';
import {createRouter,createMemoryHistory} from 'vue-router';
import LocalMatchPanel from './LocalMatchPanel.vue';

describe('RF-023 initial local profile load',()=>{
 it.each([true,false])('does not ask for missing facts before storage was read (compact=%s)',async compact=>{
  const router=createRouter({history:createMemoryHistory(),routes:[{path:'/',component:{render:()=>null}}]});
  await router.push('/');await router.isReady();
  const resources={rules:[{id:'r',label:'排名要求',ast:{op:'lte',field:'profile.rank_percent',value:20},evidence_ids:['block:notice']}],
   evidence:[{id:'block:notice',text:'专业排名前20%'}]};
  const html=await renderToString(createSSRApp({render:()=>h(LocalMatchPanel,{resources,caseId:'case-one',compact})}).use(createPinia()).use(router));
  expect(html).toContain('正在读取本机资料');
  expect(html).not.toContain('待补充资料');expect(html).not.toContain('请补充或核对');
  expect(html).not.toContain('读取资料版本 0');
 });
});
