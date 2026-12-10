import {createSSRApp,h,nextTick} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {createPinia} from 'pinia';
import {createMemoryHistory,createRouter} from 'vue-router';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {useAccountStore} from '../stores/account';
import {useCasesStore} from '../features/cases/store';
import CasesView from './CasesView.vue';
import CaseCard from '../components/CaseCard.vue';

afterEach(()=>{vi.restoreAllMocks()});
function deferred(){let resolve!:()=>void;return {promise:new Promise<void>(yes=>{resolve=yes}),resolve:()=>resolve()}}
async function routerFor(){
  const router=createRouter({history:createMemoryHistory(),routes:['/cases','/cases/new','/imports/new','/cases/:id'].map(path=>({path,component:{render:()=>null}}))});
  await router.push('/cases');return router;
}
async function open(signedIn=true){
  const pinia=createPinia(),store=useCasesStore(pinia),router=await routerFor();
  if(signedIn)useAccountStore(pinia).user={id:'synthetic-owner',email:'c01@example.invalid'};
  const read=vi.spyOn(store,'load').mockImplementation(async()=>{store.items=[];store.error=''});
  let page:any;
  await renderToString(createSSRApp({...CasesView,setup(props:any,context:any){page=(CasesView as any).setup(props,context);return page}}).use(pinia).use(router));
  const html=()=>renderToString(createSSRApp({...CasesView,setup:()=>page}).use(pinia).use(router));
  await page.load();return {page,store,read,html};
}

describe('C01 query and actual rendered states',()=>{
  it('keeps draft input out of queries, retains a submitted keyword when collapsed, and clears only the keyword',async()=>{
    const {page,read,html}=await open();read.mockClear();page.searchOpen.value=true;page.q.value='  合成事项  ';
    expect(read).not.toHaveBeenCalled();
    page.category.value='award';await page.load();
    expect(read).toHaveBeenLastCalledWith(expect.objectContaining({q:'',category:'award'}),expect.any(Function));
    await page.submitSearch();expect(read).toHaveBeenLastCalledWith(expect.objectContaining({q:'合成事项'}),expect.any(Function));
    page.searchOpen.value=false;const collapsed=await html();expect(collapsed).not.toContain('type="search"');expect(collapsed).toContain('合成事项</strong>');
    page.sort.value='title_asc';await page.chooseStatus('completed');
    expect(read).toHaveBeenLastCalledWith(expect.objectContaining({q:'合成事项',status:'completed',sort:'title_asc'}),expect.any(Function));
    await page.clearKeyword();
    expect(read).toHaveBeenLastCalledWith(expect.objectContaining({q:'',category:'award',status:'completed',sort:'title_asc'}),expect.any(Function));expect(page.q.value).toBe('');
  });
  it('distinguishes successful empty account, filtered empty result and visitor; reset keeps sorting',async()=>{
    const {page,read,html}=await open();expect(await html()).toContain('还没有事项');expect(await html()).not.toContain('没有符合条件');
    page.category.value='research';page.q.value='草稿';page.appliedQ.value='已提交';page.sort.value='deadline_asc';await page.chooseStatus('due_soon');
    expect(await html()).toContain('没有符合条件的事项');expect(await html()).not.toContain('还没有事项');
    await page.clearFilters();expect(read).toHaveBeenLastCalledWith({q:'',category:'',sort:'deadline_asc',limit:100},expect.any(Function));expect(page.q.value).toBe('');
    expect(await html()).toContain('还没有事项');
    const visitor=await open(false);expect(await visitor.html()).toContain('离线样例');expect(await visitor.html()).not.toContain('还没有事项');
  });
  it('keeps every category/sort option, status request semantics and both entry routes',async()=>{
    const {page,read,html}=await open();const result=await html();
    for(const value of ['academic','award','exam','competition','career','research','other','updated_at_desc','deadline_asc','title_asc'])expect(result).toContain('value="'+value+'"');
    for(const value of ['all','in_progress','completed','due_soon']){
      await page.chooseStatus(value);const query=read.mock.lastCall![0]!;
      expect(query.status).toBe(['in_progress','completed'].includes(value)?value:undefined);
      expect(Boolean(query.deadline_from)).toBe(value==='due_soon');expect(Boolean(query.deadline_to)).toBe(value==='due_soon');
      if(value==='due_soon'){
        const start=new Date(query.deadline_from+'T12:00:00'),end=new Date(query.deadline_to+'T12:00:00');
        expect((end.getTime()-start.getTime())/86400000).toBe(7);
      }
    }
    expect(result).toContain('href="/cases/new"');expect(result).toContain('href="/imports/new"');
  });
  it('invalidates rapid old queries and never displays an empty account during loading or failure; retry recovers',async()=>{
    const {page,store,read,html}=await open();const slow=deferred();read.mockImplementationOnce(async()=>{await slow.promise;store.items=[]});
    const first=page.chooseStatus('completed');await nextTick();expect(await html()).toContain('正在读取事项');expect(await html()).not.toContain('还没有事项');
    page.category.value='exam';const second=page.chooseStatus('in_progress');expect(read).toHaveBeenCalledTimes(3);expect(read.mock.calls[1][1]!()).toBe(false);expect(read.mock.calls[2][1]!()).toBe(true);
    slow.resolve();await Promise.all([first,second]);expect(read).toHaveBeenCalledTimes(3);
    expect(read).toHaveBeenLastCalledWith(expect.objectContaining({category:'exam',status:'in_progress'}),expect.any(Function));
    read.mockImplementationOnce(async()=>{store.error='合成请求失败'});await page.clearFilters();
    const failed=await html();expect(failed).toContain('合成请求失败');expect(failed).toContain('重试');expect(failed).not.toContain('还没有事项');expect(failed).not.toContain('没有符合条件的事项');
    await page.load();expect(await html()).toContain('还没有事项');
  });
});

describe('C01 opt-in card and existing callers',()=>{
  async function card(props:any){return renderToString(createSSRApp({render:()=>h(CaseCard,props)}).use(await routerFor()))}
  const item={id:'sample',title:'长标题合成事项',category:'academic',relevance:'UNKNOWN',status:'demo',progress:25,task_count:4,done_task_count:1};
  it('renders title first, real progress, unverified date and offline marker in the list variant',async()=>{
    const result=await card({item,layout:'list'});expect(result.indexOf(item.title)).toBeLessThan(result.indexOf('教务'));
    expect(result).toContain('1 / 4 步 · 25%');expect(result).toContain('截止时间待核对');expect(result).toContain('仅用于离线体验');
    expect(result).not.toContain('查看事项详情');expect(result).toContain('href="/cases/sample"');expect(result).toContain('case-card-new__meta--unverified');
    const normal=await card({item:{...item,deadline:'2026-12-10',progress:undefined},layout:'list'});
    expect(normal).not.toContain('步 ·');expect(normal).not.toContain('case-card-new__meta--unverified');
  });
  it('preserves the default footer and compact markup, even if compact receives the list prop',async()=>{
    expect(await card({item:{...item,status:'in_progress'}})).toContain('查看事项详情');
    const compact=await card({item,compact:true,layout:'list',deadlineLabel:'截止 2026年12月10日'});
    expect(compact).toContain('截止 2026年12月10日');expect(compact).not.toContain('教务');expect(compact).not.toContain('步 ·');expect(compact).not.toContain('case-card-new--list');
  });
});
