import {beforeEach,describe,it,expect,vi} from 'vitest';
import {createPinia,setActivePinia} from 'pinia';
import {useCasesStore} from './store';
import {clearSession, setSession} from '../../core/http';
import {emptyWorkspace,formAssertions} from '../../services/clientWorkspace';
const mocks=vi.hoisted(()=>({api:vi.fn(),workspace:vi.fn(),account:{user:{id:'owner'} as {id:string}|null}}));
vi.mock('../account/request',()=>({accountApi:mocks.api}));
vi.mock('../../core/native/reminders', () => ({updateTaskReminders: async () => ''}));
vi.mock('../../stores/account',()=>({useAccountStore:()=>mocks.account}));
vi.mock('../../services/clientWorkspace',async importOriginal=>({...await importOriginal<any>(),loadWorkspace:mocks.workspace}));
function deferred(){let resolve!:(value:any)=>void;const promise=new Promise<any>(yes=>{resolve=yes});return {promise,resolve}}
const resources=(rank:number)=>({rules:[{id:'rank',label:'排名',ast:{op:'lte',field:'profile.rank_percent',value:rank},evidence_ids:['block:notice']}],evidence:[{id:'block:notice',text:'排名要求'}]});
beforeEach(()=>{setActivePinia(createPinia());vi.clearAllMocks();mocks.account.user={id:'owner'};mocks.workspace.mockImplementation(async()=>({...emptyWorkspace('owner'),assertions:formAssertions({rank_percent:10})}))});
describe('RF-023 selected case and evidence read isolation',()=>{
 it('does not apply old rules while the next case is still loading',async()=>{
  const store=useCasesStore();store.selected={id:'first',relevance:'TRUE'};store.resources=resources(20);
  const next=deferred();mocks.api.mockReturnValueOnce(next.promise);
  const loading=store.loadOne('second');expect(store.selected).toBeNull();expect(store.resources).toBeNull();
  next.resolve({id:'second',relevance:'TRUE'});await loading;
  expect(store.selected.relevance).toBe('UNKNOWN');expect(store.resources).toBeNull();
 });
 it('rejects a late case response after switching to another case',async()=>{
  const store=useCasesStore(),old=deferred();mocks.api.mockReturnValueOnce(old.promise).mockResolvedValueOnce({id:'second'});
  const first=store.loadOne('first');await store.loadOne('second');old.resolve({id:'first'});await first;
  expect(store.selected.id).toBe('second');expect(store.resources).toBeNull();
 });
 it('rejects late evidence from the old case and publishes only the current pair',async()=>{
  const store=useCasesStore();mocks.api.mockResolvedValueOnce({id:'first'});await store.loadOne('first');
  const old=deferred();mocks.api.mockReturnValueOnce(old.promise);const reading=store.loadResources('first');
  mocks.api.mockResolvedValueOnce({id:'second'}).mockResolvedValueOnce(resources(5));
  await store.loadOne('second');await store.loadResources('second');
  expect(store.selected.relevance).toBe('FALSE');old.resolve(resources(20));await reading;
  expect(store.selected.id).toBe('second');expect(store.selected.relevance).toBe('FALSE');
  expect(store.resources.rules[0].ast.value).toBe(5);
 });
 it('does not publish an old profile completion onto replaced evidence',async()=>{
  const store=useCasesStore();store.selected={id:'first',relevance:'UNKNOWN'};store.resources=resources(20);
  const old=deferred();mocks.workspace.mockReturnValueOnce(old.promise);const reading=store.applySelectionRelevance('first');
  store.resources=resources(5);old.resolve({...emptyWorkspace('owner'),assertions:formAssertions({rank_percent:10})});await reading;
  expect(store.selected.relevance).toBe('UNKNOWN');expect(store.resources.local_evaluation).toBeUndefined();
 });
 it('discards reads after owner changes',async()=>{
  const store=useCasesStore(),old=deferred();mocks.api.mockReturnValueOnce(old.promise);
  const loading=store.loadOne('first');mocks.account.user={id:'other'};old.resolve({id:'first'});await loading;
  expect(store.selected).toBeNull();expect(store.resources).toBeNull();
 });
});

it('keeps the new plan when a previous case finishes reading late', async () => {
  const store = useCasesStore();
  const previous = deferred();
  mocks.api.mockReturnValueOnce(previous.promise);
  const oldRead = store.loadPlan('first');
  mocks.api.mockResolvedValueOnce({id: 'second'});
  await store.loadOne('second');
  const current = {ordered_tasks: [{id: 'second-task'}]};
  mocks.api.mockResolvedValueOnce(current);
  await store.loadPlan('second');
  previous.resolve({ordered_tasks: [{id: 'first-task'}]});
  await oldRead;
  expect(store.plan).toEqual(current);
});

it.each(['task update', 'plan refresh'])('keeps the next case plan valid after a late %s', async pending => {
  const store = useCasesStore();
  store.selected = {id: 'first'};
  const late = deferred(), next = deferred();
  setSession('test-access', 'test-refresh');
  try {
    if (pending === 'plan refresh') mocks.api.mockResolvedValueOnce({});
    mocks.api.mockReturnValueOnce(late.promise);
    const updating = store.setTask('first-task', 'done');
    if (pending === 'plan refresh') {
      await vi.waitFor(() => expect(mocks.api).toHaveBeenCalledWith('/api/v1/cases/first/plan'));
    }

    mocks.api.mockResolvedValueOnce({id: 'second'}).mockReturnValueOnce(next.promise);
    await store.loadOne('second');
    const selection = store.selectionRequest;
    const reading = store.loadPlan('second');
    late.resolve({ordered_tasks: []});
    await updating;

    const plan = {ordered_tasks: [{id: 'second-task'}]};
    next.resolve(plan);
    expect(await reading).toEqual(plan);
    expect(store.plan).toEqual(plan);
    expect(store.selected.id).toBe('second');
    expect(store.selectionRequest).toBe(selection);
    expect(mocks.api.mock.calls.filter(([path]) => path.startsWith('/api/v1/cases/second'))).toHaveLength(2);
  } finally {
    clearSession();
  }
});
