import {beforeEach,expect,it,vi} from 'vitest';
import {createRenderer,defineComponent,h} from 'vue';

import {requirePrivacyReview} from '../services/privacyGuard';
vi.mock('../services/privacyGuard',()=>({requirePrivacyReview:vi.fn()}));
import VaultView from './VaultView.vue';
import {api} from '../core/http';

vi.mock('vue-router',()=>({useRoute:()=>({query:{}})}));
vi.mock('../stores/account',()=>({useAccountStore:()=>({signedIn:true})}));
vi.mock('../core/http',()=>({api:vi.fn(),getSessionGeneration:()=>session}));

let session=0;
const linkedTwice={id:'file',name:'old',category:'other',case_ids:['case'],task_ids:['first','second']};

beforeEach(()=>{
  vi.resetAllMocks();
  vi.mocked(api).mockImplementation(async(path,request)=>{
    if(path.endsWith('/plan'))return {ordered_tasks:[{id:'first'},{id:'second'}]};
    return request?.method==='PATCH'?{}:[];
  });
});

async function setupVault(){
  // Exercise the same handlers as the mobile editor.
  let component:any;
  const app=createRenderer<any,any>({
    createElement:()=>({}),insert:()=>{},patchProp:()=>{},remove:()=>{},
    createText:()=>({}),createComment:()=>({}),setText:()=>{},setElementText:()=>{},
    parentNode:()=>null,nextSibling:()=>null
  }).createApp(defineComponent({setup(){
    component=(VaultView as any).setup({}, {expose:()=>{}});
    return ()=>h('div');
  }}));
  app.provide(Symbol.for('v-scx'),{});
  app.mount({});
  await Promise.resolve();
  await Promise.resolve();
  vi.mocked(api).mockClear();
  return component;
}
async function edit(item:typeof linkedTwice,changes:Record<string,string>){
  const component=await setupVault();
  await component.openEdit(item);
  Object.assign(component.form.value,changes);
  await component.save();
  const patch=vi.mocked(api).mock.calls.find(([,init])=>init?.method==='PATCH');
  return patch && JSON.parse(patch[1]!.body as string);
}

it('renames a file without sending its multiple task associations',async()=>{
  expect(await edit(linkedTwice,{name:'renamed'})).toEqual({name:'renamed'});
});

it('edits category independently even when there are multiple Case associations',async()=>{
  expect(await edit({...linkedTwice,case_ids:['case','other-case'],task_ids:[]},{category:'proof'}))
    .toEqual({category:'proof'});
});

it('only replaces associations after an explicit edit of a single selection',async()=>{
  const single={...linkedTwice,task_ids:['first']};
  expect(await edit(single,{task_id:'second'})).toEqual({case_ids:['case'],task_ids:['second']});
});

it('sends nothing when the editor is saved without changes',async()=>{
  expect(await edit(linkedTwice,{})).toBeUndefined();
});

it('keeps recovery controls until a cleared search is submitted',async()=>{
  const view=await setupVault();
  view.q.value='missing';
  await view.load();
  view.q.value='';
  expect(view.hasFilters.value).toBe(true);
  vi.mocked(api).mockResolvedValueOnce([linkedTwice]);
  await view.load();
  expect(view.hasFilters.value).toBe(false);
  expect(view.items.value).toEqual([linkedTwice]);
});

it.each(['file','consent','session','close'])('cancels review after a change to %s',async change=>{
  const view=await setupVault();
  view.openUpload();
  const file=new File(['a'],'a.txt');
  view.file.value=file;
  view.uploadConsent.value=true;
  vi.mocked(requirePrivacyReview).mockResolvedValue({unchecked_sources:[]} as any);
  const pending=view.save();
  expect(requirePrivacyReview).toHaveBeenCalledWith('',[file],'',true);
  if(change==='file')view.choose({target:{files:[new File(['b'],'b.txt')]}});
  if(change==='session')session++;
  if(change==='close')view.formOpen.value=false;
  if(change==='consent')view.uploadConsent.value=false;
  view.uploadConsent.value=true;
  await pending;
  expect(api).not.toHaveBeenCalled();
});

it('posts the reviewed file when authorization is unchanged',async()=>{
  const view=await setupVault();
  view.openUpload();
  const file=new File(['example'],'test.txt');
  view.file.value=file;
  view.uploadConsent.value=true;
  vi.mocked(requirePrivacyReview).mockResolvedValue({unchecked_sources:[]} as any);
  await view.save();
  const post=vi.mocked(api).mock.calls.find(([,init])=>init?.method==='POST');
  expect((post?.[1]?.body as FormData).get('file')).toBe(file);
});
