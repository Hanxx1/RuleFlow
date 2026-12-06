<script setup lang="ts">
import {onMounted,onScopeDispose,ref,watch} from 'vue';
import {useAccountStore} from '../stores/account';
import {getSessionGeneration,SessionChangedError} from '../core/http';
import AppHeader from '../components/AppHeader.vue';
import AppState from '../components/AppState.vue';

const account=useAccountStore();
const loading=ref(false), loadError=ref(false), revokeError=ref(''), message=ref(''), revoking=ref('');
const activityFormat=new Intl.DateTimeFormat('zh-CN',{
  year:'numeric',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Shanghai',
});
let active=true;

watch(()=>account.user?.id,()=>{
  message.value='';
  revokeError.value='';
  revoking.value='';
  void load();
});
onMounted(load);
onScopeDispose(()=>{active=false});

function displayActivity(value:string){
  const date=new Date(value);
  return Number.isFinite(date.getTime())?activityFormat.format(date):null;
}

async function load(){
  loadError.value=false;
  loading.value=Boolean(account.user);
  if(!account.user)return;
  const generation=getSessionGeneration();
  try{
    await account.loadDevices();
  }catch(problem){
    if(active&&generation===getSessionGeneration()&&!(problem instanceof SessionChangedError))loadError.value=true;
  }finally{
    if(active&&generation===getSessionGeneration())loading.value=false;
  }
}

async function revoke(id:string){
  if(revoking.value)return;
  const generation=getSessionGeneration();
  revoking.value=id;
  revokeError.value='';
  message.value='';
  try{
    await account.revokeDevice(id);
    if(active&&generation===getSessionGeneration())message.value='设备会话已撤销。当前设备的会话撤销后需要重新登录。';
  }catch(problem){
    if(active&&generation===getSessionGeneration()&&!(problem instanceof SessionChangedError))revokeError.value='暂时无法撤销设备，请重试。';
  }finally{
    if(active&&generation===getSessionGeneration())revoking.value='';
  }
}
</script>

<template>
  <div class="page page--utility devices-page">
    <AppHeader title="登录设备" back-to="/settings/account" back-label="返回账户与安全"/>
    <p v-if="revokeError" class="notice notice--danger" role="alert">{{revokeError}}</p>
    <p v-if="message" class="notice notice--success" role="status">{{message}}</p>
    <AppState v-if="!account.signedIn" title="登录后查看设备">
      <RouterLink class="button button--primary" to="/auth/login">登录</RouterLink>
    </AppState>
    <AppState v-else-if="loading" kind="loading" title="正在读取登录设备"/>
    <AppState v-else-if="loadError" kind="offline" title="暂时无法读取登录设备">
      <button type="button" class="button button--secondary" @click="load">重试</button>
    </AppState>
    <AppState v-else-if="!account.devices.length" title="没有可管理的设备会话"/>
    <section v-else class="settings-group devices-group" aria-labelledby="device-list-heading">
      <h2 id="device-list-heading">设备会话</h2>
      <div class="settings-group__card">
        <article v-for="item in account.devices" :key="item.id" class="settings-row">
          <span class="settings-row__icon"><img src="/assets/icons/features/icon_登录设备.svg" alt=""></span>
          <div class="settings-row__copy">
            <b>{{item.device_name||'未命名设备'}}</b>
            <small v-if="displayActivity(item.last_used_at||item.created_at)">最近活动 <time :datetime="item.last_used_at||item.created_at">{{displayActivity(item.last_used_at||item.created_at)}}</time></small>
          </div>
          <button class="button button--small button--danger device-revoke" type="button" :disabled="!!revoking" @click="revoke(item.id)">{{revoking===item.id?'撤销中…':'撤销'}}</button>
        </article>
      </div>
      <p class="devices-group__note">活动时间以北京时间显示。</p>
    </section>
  </div>
</template>

<style scoped>
.devices-page { min-height: 0; }
.devices-group { margin-top: 0; }
.devices-group .settings-row__copy { overflow-wrap: anywhere; }
.devices-group .settings-row__copy small { font-size: 12px; }
.device-revoke { flex: none; min-height: 40px; }
.devices-group__note { margin: 8px 3px 0; color: var(--color-text-secondary); font-size: 12px; }
</style>
