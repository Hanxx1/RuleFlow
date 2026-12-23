import {beforeEach,expect,it,vi} from 'vitest';
import {createRenderer,defineComponent,h,reactive,nextTick} from 'vue';
import ClientProfileView from './ClientProfileView.vue';
import {indexedWorkspace,loadWorkspace,saveWorkspace,emptyWorkspace,resolvedFacts,formAssertions} from '../services/clientWorkspace';

const account=reactive({user:{id:'a'}});
vi.mock('../stores/account',()=>({useAccountStore:()=>account}));
vi.mock('../features/cases/store',()=>({useCasesStore:()=>({items:[]})}));
vi.mock('vue-router',()=>({useRoute:()=>({query:{}})}));
vi.mock('../core/http',()=>({getSessionGeneration:()=>1}));
vi.mock('../services/clientWorkspace',async original=>({
  ...await original<typeof import('../services/clientWorkspace')>(),
  loadWorkspace:vi.fn(),saveWorkspace:vi.fn()
}));

function mount(){
  let component:any;
  const app=createRenderer<any,any>({
    createElement:()=>({}),insert:()=>{},patchProp:()=>{},remove:()=>{},
    createText:()=>({}),createComment:()=>({}),setText:()=>{},setElementText:()=>{},
    parentNode:()=>null,nextSibling:()=>null
  }).createApp(defineComponent({setup(){
    component=(ClientProfileView as any).setup({}, {expose:()=>{}});
    return ()=>h('div');
  }}));
  app.provide(Symbol.for('v-scx'),{});
  app.mount({});
  return component;
}
beforeEach(()=>{
  vi.resetAllMocks();
  vi.stubGlobal('window',{scrollTo:vi.fn()});
  account.user={id:'a'};
  vi.mocked(loadWorkspace).mockImplementation(async owner=>emptyWorkspace(owner));
  vi.mocked(saveWorkspace).mockImplementation(async value=>value);
});

it('waits for first read and keeps unedited facts and edit revision',async()=>{
  const saved={...emptyWorkspace('a'),revision:7,form:{school:'示例大学',major:'数学'}};
  saved.assertions=formAssertions(saved.form);
  vi.mocked(loadWorkspace).mockResolvedValueOnce(saved);
  const view=mount();
  view.startEdit();
  expect(view.panel.value).toBe('overview');
  await nextTick();
  view.startEdit();
  view.data.value.revision=9;
  view.draft.value.major='物理';
  await view.saveForm();
  const next=vi.mocked(saveWorkspace).mock.calls[0][0];
  expect(next.revision).toBe(7);
  expect(next.form.school).toBe(saved.form.school);
  expect(resolvedFacts(next).facts).toMatchObject({school:'示例大学',major:'物理'});
});

it.each(['reopen','switch','failure'])('ignores stale save on %s',async mode=>{
  const view=mount();
  await nextTick();
  view.startEdit();
  view.draft.value.school='旧学校';
  let finish!:()=>void;
  vi.mocked(saveWorkspace).mockImplementationOnce(value=>new Promise((resolve,reject)=>{
    finish=()=>mode==='failure'?reject(Error('old')):resolve(value);
  }));
  const old=view.saveForm();
  if(mode==='reopen')view.back();
  else account.user={id:'b'};
  await nextTick();
  view.startEdit();
  view.draft.value.school='新学校';
  let complete!:()=>void;
  vi.mocked(saveWorkspace).mockImplementationOnce(value=>new Promise(resolve=>{
    complete=()=>resolve(value);
  }));
  const newer=view.saveForm();
  expect(view.busy.value).toBe(true);
  finish();
  await old;
  expect(view.panel.value).toBe('edit');
  expect(view.draft.value.school).toBe('新学校');
  expect(view.message.value+view.error.value).toBe('');
  expect(view.busy.value).toBe(true);
  complete();
  await newer;
  expect(view.busy.value).toBe(false);
});

it('excludes unrelated cards from current conflicts',async()=>{
  const view=mount();
  await nextTick();
  view.data.value.assertions=['甲','乙'].flatMap(school=>formAssertions({school}));
  expect(view.reviewStatus(view.data.value.assertions[0])).toBe('conflict');
  expect(view.reviewStatus(formAssertions({school:'丙'},'other')[0])).toBe('confirmed');
});

it('blocks editing on failure until retry succeeds',async()=>{
  vi.mocked(loadWorkspace).mockRejectedValueOnce(Error('read failed'));
  const view=mount();
  await vi.waitFor(()=>expect(view.error.value).toBe('read failed'));
  view.startEdit();
  expect(view.panel.value).toBe('overview');
  await view.reload();
  view.startEdit();
  expect(view.panel.value).toBe('edit');
});

it('preserves a separately confirmed school card when editing only major',async()=>{
  const saved={...emptyWorkspace('a'),form:{school:'Old',major:'Math'}};
  saved.assertions=formAssertions(saved.form);
  vi.mocked(loadWorkspace).mockResolvedValueOnce(saved);
  const view=mount();
  await nextTick();
  view.startCard(saved.assertions[0]);
  view.cardValue('New');
  view.cardDraft.value.validUntil='2099-12-31';
  await view.saveCard(true);
  const school={...view.data.value.assertions[0]};
  expect(school).toMatchObject({value:'New',confirmed:true,validUntil:'2099-12-31'});
  view.startEdit();
  view.draft.value.major='Physics';
  await view.saveForm();
  const next=vi.mocked(saveWorkspace).mock.calls[1][0];
  expect(next.assertions.filter(a=>a.field==='school')).toEqual([school]);
  expect(resolvedFacts(next).facts).toMatchObject({school:'New',major:'Physics'});
});

it('blocks a restore invalidated while reading the workspace',async()=>{
  const read=vi.spyOn(indexedWorkspace,'read').mockResolvedValue(null);
  const commit=vi.spyOn(indexedWorkspace as Required<typeof indexedWorkspace>,'commit').mockResolvedValue(undefined);
  try{
    const view=mount();
    await nextTick();
    const pending=view.restore({target:{files:[{text:async()=>JSON.stringify(emptyWorkspace('a'))}]}});
    await Promise.resolve();
    expect(read).toHaveBeenCalledWith('a');
    view.startEdit();
    await pending;
    expect(commit).not.toHaveBeenCalled();
  }finally{vi.restoreAllMocks()}
});

it.each([['draftScope','case-a'],['draftUntil','2099-12-31']])('skips settings-only saves for %s',async(key,value)=>{
  const saved={...emptyWorkspace('a'),form:{school:'示例大学'}};
  saved.assertions=formAssertions(saved.form);
  vi.mocked(loadWorkspace).mockResolvedValueOnce(saved);
  const view=mount();
  await nextTick();
  view.startEdit();
  view[key].value=value;
  await view.saveForm();
  expect(saveWorkspace).not.toHaveBeenCalled();
  expect(view.panel.value).toBe('edit');
  expect(view[key].value).toBe(value);
  expect(view.message.value).toBe('');
  expect(view.error.value).toContain('设置未保存');
  expect(view.error.value).toContain('资料核对');
});
