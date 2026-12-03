import {defineStore} from 'pinia';
import {api,assertCurrentSession,auth,getSessionGeneration,SessionChangedError,setSession} from '../core/http';
import {indexedWorkspace} from '../services/clientWorkspace';
import {clearExperiences} from '../features/experience/archive';
import {beginDraftRevocation,clearOwnerFormDrafts} from '../features/formDemo/savedDraftSession';

export type AccountUser={id:string;email:string};
let latestLogin=0;
const localLogoutCleanup=new Map<string,Promise<void>>();

async function removeLocalAccountData(owner:string){
  const revocationId=beginDraftRevocation(owner);
  const draftsRevoked=await import('../features/formDemo/savedFormDrafts')
    .then(({revokeDraftSessions})=>revokeDraftSessions(owner,revocationId)).then(()=>true,()=>false);
  try{clearOwnerFormDrafts(owner)}
  finally{
    try{await indexedWorkspace.remove(owner)}
    finally{await clearExperiences(owner)}
  }
  if(!draftsRevoked)throw Error('本机草稿未能确认清理，请检查浏览器存储。下次登录时会重试。');
}

export const useAccountStore=defineStore('account',{
  state:()=>({user:null as AccountUser|null,formDraftEpoch:null as number|null,loading:false,error:'',devices:[] as any[],settings:null as any,completeness:null as any}),
  getters:{signedIn:s=>!!s.user},
  actions:{
    async login(email:string,password:string){
      const attempt=++latestLogin;
      const origin=getSessionGeneration();
      const assertLogin=()=>{
        if(attempt!==latestLogin)throw new SessionChangedError();
        assertCurrentSession(origin);
      };
      this.loading=true;
      this.error='';
      try{
        const d=await auth.login(email,password);
        assertLogin();
        const cleanup=localLogoutCleanup.get(d.user.id);
        if(cleanup)await cleanup.catch(()=>{});
        assertLogin();
        // Finish per-owner draft setup before publishing the credentials and identity together.
        let draftWarning='';
        const epoch=await import('../features/formDemo/savedFormDrafts')
          .then(async({openDraftSession,DraftRevocationPending})=>{
            try{return await openDraftSession(d.user.id)}
            catch(error){
              if(error instanceof DraftRevocationPending)draftWarning=error.message;
              return null;
            }
          }).catch(()=>null);
        assertLogin();
        try{clearOwnerFormDrafts(d.user.id)}catch{/* Legacy tab storage is no longer read. */}
        this.formDraftEpoch=epoch;
        this.devices=[];
        this.settings=null;
        this.completeness=null;
        const generation=setSession(d.access_token,d.refresh_token);
        this.user=d.user;
        return {...d,generation,draftWarning};
      }catch(e:any){
        assertLogin();
        this.error=e.message;
        throw e;
      }finally{
        if(attempt===latestLogin)this.loading=false;
      }
    },
    async loadDevices(){
      const generation=getSessionGeneration();
      const devices=await auth.sessions();
      assertCurrentSession(generation);
      this.devices=devices;
    },
    async revokeDevice(id:string){
      const generation=getSessionGeneration();
      await auth.revokeSession(id);
      assertCurrentSession(generation);
      this.devices=this.devices.filter(item=>item.id!==id);
    },
    async loadSettings(){
      const generation=getSessionGeneration();
      const settings=await api('/api/v1/account/settings');
      assertCurrentSession(generation);
      this.settings=settings;
      return settings;
    },
    async saveSettings(value:any){
      const generation=getSessionGeneration();
      const settings=await api('/api/v1/account/settings',{method:'PATCH',body:JSON.stringify(value)});
      assertCurrentSession(generation);
      this.settings=settings;
      return settings;
    },
    async loadCompleteness(){
      const generation=getSessionGeneration();
      const completeness=await api('/api/v1/profile/completeness');
      assertCurrentSession(generation);
      this.completeness=completeness;
      return completeness;
    },
    async logout(){
      const owner=this.user?.id;
      ++latestLogin;
      const remote=auth.logout();
      const generation=getSessionGeneration();
      const cleanup=owner && removeLocalAccountData(owner).finally(()=>localLogoutCleanup.delete(owner));
      if(owner&&cleanup)localLogoutCleanup.set(owner,cleanup);
      this.formDraftEpoch=null;
      this.loading=false;
      this.error='';
      this.devices=[];
      this.settings=null;
      this.completeness=null;
      this.user=null;

      const [localResult,remoteResult]=await Promise.allSettled([cleanup,remote]);
      if(getSessionGeneration()!==generation)return;
      if(typeof window!=='undefined')window.dispatchEvent(new Event('zhishi-client-changed'));
      if(localResult.status==='rejected')throw localResult.reason;
      if(remoteResult.status==='rejected')throw Error('本机已退出，服务端会话暂未确认退出，请核对网络。');
    },
  },
});
