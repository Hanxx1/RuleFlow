<script setup lang="ts">
import {computed,onMounted} from 'vue';
import {RouterLink,useRouter} from 'vue-router';
import {useAccountStore} from '../stores/account';
import {getSessionGeneration} from '../core/http';
import AppHeader from '../components/AppHeader.vue';
import SettingsGroup from '../components/SettingsGroup.vue';
import SettingsRow from '../components/SettingsRow.vue';

const account=useAccountStore(),router=useRouter();
const email=computed(()=>account.user?.email||'');
const nickname=computed(()=>account.settings?.display_name?.trim()||'');
const identity=computed(()=>nickname.value||email.value||'本机访客');
const initial=computed(()=>identity.value.charAt(0).toUpperCase());
const completeness=computed(()=>typeof account.completeness?.score==='number'?`${account.completeness.score}%`:undefined);
onMounted(async()=>{
 if(account.signedIn)await Promise.allSettled([account.loadCompleteness(),account.loadSettings()]);
});
async function logout(){
 if(!window.confirm('退出登录会清除当前账户的本机画像、课表、课程档案和此设备此账号的全部可恢复表单草稿。可先到个人画像导出备份。表单草稿不在备份内。确认退出？'))return
 const pending=account.logout();
 const generation=getSessionGeneration();
 const navigation=router.push('/auth/login').then(failure=>failure?null:router.currentRoute.value);
 try{await pending}
 catch(error){
  const loginRoute=await navigation;
  if(loginRoute && router.currentRoute.value===loginRoute && getSessionGeneration()===generation){
   window.alert(error instanceof Error?error.message:'退出时未能确认完成，请重新核对。');
  }
 }
 await navigation;
}
</script>

<template>
  <div class="page page--me">
    <AppHeader title="我的"/>

    <component :is="account.signedIn?RouterLink:'section'" :to="account.signedIn?'/settings/account':undefined" class="profile-card me-account">
      <div class="profile-avatar" aria-hidden="true">{{initial}}</div>
      <div class="profile-card__copy">
        <h2>{{identity}}</h2>
        <p v-if="account.signedIn&&nickname">{{email}}</p>
        <p v-else-if="!account.signedIn">未登录</p>
      </div>
      <img v-if="account.signedIn" class="me-chevron" src="/assets/icons/status/icon_chevron.svg" alt="">
      <RouterLink v-else class="button button--small button--primary" to="/auth/login">登录</RouterLink>
    </component>

    <SettingsGroup title="我的资料">
      <SettingsRow label="个人画像" :value="completeness" icon="/assets/icons/features/icon_个人画像.svg" to="/profile"/>
      <SettingsRow label="材料库" icon="/assets/icons/features/icon_材料库.svg" to="/vault"/>
      <SettingsRow label="知识库" icon="/assets/icons/features/icon_知识库.svg" to="/knowledge"/>
      <SettingsRow v-if="!account.signedIn" label="智能填表演示" value="离线样例" icon="/assets/icons/actions/icon_attach.svg" to="/demo/forms"/>
    </SettingsGroup>

    <SettingsGroup title="设置与帮助">
      <SettingsRow label="账户与安全" icon="/assets/icons/features/icon_账户设置.svg" to="/settings/account"/>
      <SettingsRow label="使用指南" icon="/assets/icons/features/icon_使用指南.svg" to="/guide?from=/me"/>
      <SettingsRow label="帮助与反馈" icon="/assets/icons/features/icon_帮助反馈.svg" to="/help"/>
      <SettingsRow label="关于有绪" icon="/assets/icons/features/icon_关于.svg" to="/about"/>
    </SettingsGroup>

    <button v-if="account.signedIn" class="button button--block me-logout" type="button" @click="logout">退出登录</button>
  </div>
</template>

<style scoped>
.page--me { min-height: 0; }
.page--me :deep(.app-header) { margin-bottom: 12px; }
.me-account { border: 1px solid var(--color-border); box-shadow: none; }
.me-account .profile-avatar { width: 42px; height: 42px; font-size: 17px; }
.me-account h2 { margin: 0; white-space: normal; overflow-wrap: anywhere; }
.me-account p { margin: 3px 0 0; font-size: 12px; overflow-wrap: anywhere; }
.me-account .button { min-height: 36px; }
.me-chevron { width: 13px; }
.page--me :deep(.settings-group) { margin-top: 16px; }
.page--me :deep(.settings-group__card) { box-shadow: none; }
.page--me :deep(.settings-row) { min-height: 46px; padding: 6px 12px; }
.page--me :deep(.settings-row__icon) { width: 32px; height: 32px; }
.page--me :deep(.settings-row__icon img) { width: 23px; height: 23px; }
.me-logout { margin-top: 14px; background: white; border: 1px solid var(--color-border); color: #ad333a; }
</style>
