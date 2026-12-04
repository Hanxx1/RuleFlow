import {afterEach,expect,it,vi} from 'vitest';
import {createSSRApp,defineComponent,h} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {createMemoryHistory,createRouter} from 'vue-router';
import {useAccountStore} from '../stores/account';
import MeView from './MeView.vue';

vi.mock('../stores/account',()=>({useAccountStore:vi.fn()}));

afterEach(()=>vi.unstubAllGlobals());

async function startLogout(){
 let finish!:()=>void;
 let fail!:(error:Error)=>void;
 const pending=new Promise<void>((resolve,reject)=>{finish=resolve;fail=reject});
 vi.mocked(useAccountStore).mockReturnValue({logout:()=>pending} as ReturnType<typeof useAccountStore>);
 const alert=vi.fn();
 vi.stubGlobal('window',{confirm:()=>true,alert});
 const router=createRouter({history:createMemoryHistory(),routes:
  ['/me','/auth/login','/demo/forms'].map(path=>({path,component:{render:()=>null}})),
 });
 await router.push('/me');
 let logout!:()=>Promise<void>;
 const app=createSSRApp(defineComponent({setup(){
  const setup=(MeView as unknown as {setup:(props:object,context:object)=>{logout:()=>Promise<void>}}).setup;
  logout=setup({}, {expose:()=>{}}).logout;
  return ()=>h('div');
 }})).use(router);
 await renderToString(app);
 return {router,logout,finish,fail,alert};
}

it.each(['success','failure'])('keeps the offline demo open after a late logout %s',async outcome=>{
 const {router,logout,finish,fail,alert}=await startLogout();
 const pending=logout();
 await router.push('/demo/forms');
 if(outcome==='success')finish();
 else fail(Error('退出暂未确认'));
 await pending;
 expect(router.currentRoute.value.path).toBe('/demo/forms');
 expect(alert).not.toHaveBeenCalled();
});

it('opens login before remote completion and keeps the failure message on the original login visit',async()=>{
 const {router,logout,fail,alert}=await startLogout();
 const reachedLogin=new Promise<void>(resolve=>{
  const stop=router.afterEach((to,_from,failure)=>{
   if(to.path==='/auth/login'&&!failure){stop();resolve()}
  });
 });
 const pending=logout();
 await reachedLogin;
 expect(router.currentRoute.value.path).toBe('/auth/login');
 fail(Error('退出暂未确认'));
 await pending;
 expect(alert).toHaveBeenCalledWith('退出暂未确认');
});
