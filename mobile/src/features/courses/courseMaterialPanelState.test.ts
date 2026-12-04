import {describe, expect, it, vi} from 'vitest';
import {effectScope, reactive} from 'vue';
import {useCourseMaterialPanel} from './courseMaterialPanelState';
import {useCourseMaterialReadState} from './courseMaterialReadState';
import {createSampleCourseMaterialClient, type CourseMaterial, type CourseMaterialClient} from './courseMaterialClient';

const settle = async () => {for(let i=0;i<8;i++) await Promise.resolve();};
function setup(client = createSampleCourseMaterialClient('sample')) {
  const scope = effectScope();
  const props = reactive({ownerId:'sample', courseId:'sample-current', revision:0,
    enabled:true, unavailable:false, client});
  const state = scope.run(() => {
    const read = useCourseMaterialReadState(reactive({
      get ownerId(){return props.ownerId}, get courseId(){return props.courseId},
      get revision(){return props.revision}, get enabled(){return props.enabled},
      get unavailable(){return props.unavailable}, get reader(){return props.client},
    }));
    const write = useCourseMaterialPanel(props, {items:()=>read.items.value,
      ready:()=>read.phase.value==='ready', refresh:read.refresh});
    return {read, write};
  })!;
  return {scope, props, ...state};
}

describe('CM-004 writes composed with C reader', () => {
  it('refreshes the shared list/search after linking and preserves other course/original on unlink', async () => {
    const s=setup(); await settle();
    expect(s.write.choices.value.map(x=>x.documentId)).toEqual(['seminar']);
    await s.write.update(true,'seminar');
    expect(s.read.items.value.some(x=>x.documentId==='seminar')).toBe(true);
    s.read.query.value='讨论'; await s.read.search();
    expect(s.read.hits.value.map(x=>x.documentId)).toEqual(['seminar']);
    s.write.removing.value='guide'; await s.write.update(false,'guide');
    expect(s.read.items.value.some(x=>x.documentId==='guide')).toBe(false);
    expect(s.read.hits.value).toEqual([]);
    expect((await s.props.client.list('sample','sample-previous')).some(x=>x.documentId==='guide')).toBe(true);
    expect((await s.props.client.available('sample')).some(x=>x.documentId==='guide')).toBe(true);
    s.scope.stop();
  });
  it('drops delayed choices and write completion after switching accounts', async () => {
    let resolveChoices!:(rows:CourseMaterial[])=>void, resolveWrite!:()=>void;
    const client:CourseMaterialClient={list:async()=>[],search:async()=>[],
      available:owner=>owner==='sample'?new Promise(r=>resolveChoices=r):Promise.resolve([]),
      link:()=>new Promise(r=>resolveWrite=r),unlink:async()=>{}};
    const s=setup(client); await settle();
    resolveChoices([{documentId:'private',title:'old private',status:'valid'}]); await settle();
    const pending=s.write.update(true,'private');
    s.props.ownerId='new'; await settle();
    resolveWrite(); await pending;
    expect(s.write.choices.value).toEqual([]); expect(s.read.items.value).toEqual([]);
    expect(s.write.selected.value).toBe(''); expect(s.write.message.value).toBe('');
    s.props.ownerId='sample'; await settle(); s.props.ownerId='new'; await settle();
    resolveChoices([{documentId:'secret',title:'late secret',status:'valid'}]); await settle();
    expect(s.write.choices.value).toEqual([]); s.scope.stop();
  });
  it('blocks writes when course context is stale, hides denied choices, and clears confirmation', async () => {
    const client=createSampleCourseMaterialClient('sample');
    const available=client.available;
    client.available=async owner=>[...await available(owner), {documentId:'denied',title:'PRIVATE',status:'unauthorized'}];
    client.link=vi.fn(client.link);
    const s=setup(client); await settle();
    expect(s.write.choices.value.some(x=>x.title==='PRIVATE')).toBe(false);
    s.write.selected.value='seminar'; s.write.removing.value='guide';
    s.props.unavailable=true;
    expect(s.write.selected.value).toBe(''); expect(s.write.removing.value).toBe('');
    await s.write.update(true,'seminar'); expect(client.link).not.toHaveBeenCalled();
    expect(s.read.items.value).toEqual([]); s.scope.stop();
  });
  it('keeps reader usable after a write failure and ignores late choices after disposal', async () => {
    const client=createSampleCourseMaterialClient('sample'); client.link=async()=>{throw Error('PRIVATE')};
    const s=setup(client); await settle(); await s.write.update(true,'seminar');
    expect(s.write.message.value).toContain('暂未确认'); expect(s.write.message.value).not.toContain('PRIVATE');
    s.read.query.value='项目'; await s.read.search(); expect(s.read.hits.value.length).toBe(1);
    let resolve!:(rows:CourseMaterial[])=>void;
    client.available=()=>new Promise(r=>resolve=r);
    const pending=s.write.refreshChoices(); s.scope.stop();
    resolve([{documentId:'late',title:'late',status:'valid'}]); await pending;
    expect(s.write.choices.value).toEqual([]);
  });
});
