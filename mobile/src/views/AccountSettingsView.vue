<script setup lang="ts">
import {onMounted,onScopeDispose,ref,watch} from 'vue';
import {useAccountStore} from '../stores/account';
import {getSessionGeneration,SessionChangedError} from '../core/http';
import AppHeader from '../components/AppHeader.vue';
import AppState from '../components/AppState.vue';
import SettingsGroup from '../components/SettingsGroup.vue';
import SettingsRow from '../components/SettingsRow.vue';

const account=useAccountStore();
const loading=ref(false), loadError=ref(false), message=ref('');
const dialog=ref<HTMLDialogElement>(), nickname=ref('');
const saving=ref(false), saveError=ref('');
let active=true;

watch(()=>account.user?.id,()=>{
  dialog.value?.close();
  nickname.value='';
  message.value='';
  saveError.value='';
  saving.value=false;
  void load();
});
onMounted(load);
onScopeDispose(()=>{active=false});

async function load(){
  loadError.value=false;
  loading.value=Boolean(account.user);
  if(!account.user)return;
  const generation=getSessionGeneration();
  try{
    await account.loadSettings();
  }catch(problem){
    if(active&&generation===getSessionGeneration()&&!(problem instanceof SessionChangedError))loadError.value=true;
  }finally{
    if(active&&generation===getSessionGeneration())loading.value=false;
  }
}

function startEdit(){
  nickname.value=account.settings.display_name||'';
  saveError.value='';
  message.value='';
  dialog.value?.showModal();
}

async function saveNickname(){
  if(!account.user||saving.value)return;
  const generation=getSessionGeneration();
  saving.value=true;
  saveError.value='';
  try{
    await account.saveSettings({display_name:nickname.value.trim()||null});
    if(!active||generation!==getSessionGeneration())return;
    dialog.value?.close();
    message.value='昵称已保存。';
  }catch(problem){
    if(active&&generation===getSessionGeneration()&&!(problem instanceof SessionChangedError)){
      saveError.value='暂时无法保存昵称，请重试。';
    }
  }finally{
    if(active&&generation===getSessionGeneration())saving.value=false;
  }
}
</script>

<template>
  <div class="page page--utility account-page">
    <AppHeader title="账户与安全" back-to="/me" back-label="返回我的"/>
    <p v-if="message" class="notice notice--success" role="status">{{message}}</p>
    <AppState v-if="!account.signedIn" title="登录后管理账户设置">
      <RouterLink class="button button--primary" to="/auth/login">登录</RouterLink>
    </AppState>
    <AppState v-else-if="loading" kind="loading" title="正在读取账户设置"/>
    <AppState v-else-if="loadError" kind="offline" title="暂时无法读取账户设置">
      <button type="button" class="button button--secondary" @click="load">重试</button>
    </AppState>
    <SettingsGroup v-else-if="account.settings" title="账户信息">
      <div class="settings-row account-email">
        <span class="settings-row__icon"><img src="/assets/icons/features/icon_邮箱.svg" alt=""></span>
        <div class="settings-row__copy"><b>邮箱</b><small>{{account.settings.email||account.user?.email}}</small></div>
        <span v-if="account.settings.email_verified!==undefined" class="account-email__status">{{account.settings.email_verified?'已验证':'待验证'}}</span>
      </div>
      <SettingsRow label="昵称" icon="/assets/icons/features/icon_个人画像.svg" :value="account.settings.display_name||'未设置'"
                   action aria-haspopup="dialog" @activate="startEdit"/>
    </SettingsGroup>
    <SettingsGroup title="安全管理">
      <SettingsRow v-if="account.signedIn" label="重置密码" icon="/assets/icons/features/icon_重置密码.svg" to="/auth/reset?from=account"/>
      <SettingsRow v-if="account.signedIn" label="登录设备" icon="/assets/icons/features/icon_登录设备.svg" to="/settings/devices"/>
      <SettingsRow label="隐私与数据保护" icon="/assets/icons/features/icon_隐私设置.svg" to="/settings/privacy"/>
    </SettingsGroup>

    <dialog ref="dialog" class="nickname-dialog" aria-labelledby="nickname-heading" @cancel="saving&&$event.preventDefault()">
      <form @submit.prevent="saveNickname">
        <h2 id="nickname-heading">编辑昵称</h2>
        <label for="account-nickname">昵称</label>
        <input id="account-nickname" v-model="nickname" maxlength="100" placeholder="如何称呼你" autocomplete="nickname" :disabled="saving" autofocus>
        <p v-if="saveError" class="notice notice--danger" role="alert">{{saveError}}</p>
        <div class="nickname-dialog__actions">
          <button type="button" class="button button--secondary" :disabled="saving" @click="dialog?.close()">取消</button>
          <button type="submit" class="button button--primary" :disabled="saving">{{saving?'保存中…':'保存'}}</button>
        </div>
      </form>
    </dialog>
  </div>
</template>

<style scoped>
.account-page { min-height: 0; }
.account-page :deep(.settings-group:first-of-type) { margin-top: 0; }
.account-page :deep(.settings-row) { min-height: 56px; }
.account-email small { font-size: 12px; overflow-wrap: anywhere; }
.account-email__status { flex: none; color: var(--color-text-secondary); font-size: 12px; }
.nickname-dialog { box-sizing: border-box; width: calc(100% - 40px); max-width: 360px; max-height: calc(100% - 32px); padding: 20px; overflow: auto; border: 1px solid var(--color-border); border-radius: 18px; background: #fff; color: var(--color-text-primary); box-shadow: var(--shadow-card); }
.nickname-dialog::backdrop { background: rgb(23 43 42 / 40%); }
.nickname-dialog h2 { margin-bottom: 16px; font-size: 20px; }
.nickname-dialog label { font-size: 14px; font-weight: 650; }
.nickname-dialog input { font-size: 16px; }
.nickname-dialog__actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
</style>
