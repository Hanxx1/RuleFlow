<script setup lang="ts">
import {computed,onScopeDispose,ref,watch} from 'vue';
import {useRoute,useRouter} from 'vue-router';
import {ApiError,assertCurrentSession,auth,SessionChangedError} from '../core/http';
import {useAccountStore} from '../stores/account';
import {savedDraftReturnPath} from '../features/formDemo/savedDraftSession';
import AppHeader from '../components/AppHeader.vue';
import ConnectionDiagnostics from '../components/ConnectionDiagnostics.vue';

const route=useRoute(),router=useRouter(),account=useAccountStore();
const email=ref(route.path==='/auth/reset'?account.user?.email||'':'');
const password=ref(''),token=ref(''),showPassword=ref(false);
const busy=ref(false),error=ref(''),message=ref('');
const registered=ref(false),verified=ref(false);
const resetStep=ref<'request'|'confirm'|'done'>('request');
let verificationToken='',visit=0;

const login=computed(()=>route.path==='/auth/login');
const register=computed(()=>route.path==='/auth/register');
const verify=computed(()=>route.path==='/auth/verify');
const reset=computed(()=>route.path==='/auth/reset');
const confirmingReset=computed(()=>reset.value&&resetStep.value==='confirm');
const completed=computed(()=>registered.value||verified.value||resetStep.value==='done');
const title=computed(()=>login.value?'欢迎回来':register.value?'创建账户':verify.value?'验证邮箱':confirmingReset.value?'设置新密码':'重置密码');
const action=computed(()=>login.value?'登录':register.value?'注册':verify.value?'验证邮箱':confirmingReset.value?'重置密码':'申请重置');
const returnPath=computed(()=>savedDraftReturnPath(route.query.formBatch));
const fromAccount=computed(()=>reset.value&&route.query.from==='account'&&resetStep.value!=='done');
const showNewPasswordHint=computed(()=>register.value||confirmingReset.value);

function authLink(path:string){
  return {path,query:returnPath.value==='/home'?{}:{formBatch:route.query.formBatch}};
}

const backTo=computed(()=>fromAccount.value?'/settings/account':!login.value?authLink('/auth/login'):
  returnPath.value==='/home'?'/welcome':returnPath.value);
const backLabel=computed(()=>fromAccount.value?'返回账户与安全':!login.value?'返回登录':
  returnPath.value==='/home'?'返回欢迎页':'返回填表');

watch(()=>route.path,(path,previous)=>{
  visit++;
  busy.value=false;
  password.value='';
  showPassword.value=false;
  token.value=path==='/auth/verify'&&previous==='/auth/register'?verificationToken:'';
  verificationToken='';
  registered.value=false;
  verified.value=false;
  resetStep.value='request';
  error.value='';
  message.value='';
},{flush:'sync'});
onScopeDispose(()=>{visit++;verificationToken=''});

function authError(problem:unknown){
  if(problem instanceof ApiError){
    if(problem.status===403&&login.value)return '邮箱尚未验证，请先验证邮箱。';
    if(problem.status===401&&login.value)return '邮箱或密码错误。';
    if(problem.status===409&&register.value)return '该邮箱已注册，请直接登录。';
    if(problem.status===400&&(verify.value||confirmingReset.value))return '令牌无效或已过期，请核对后重试。';
    if(problem.status===422)return '请核对表单中的信息后重试。';
  }
  return '暂时无法完成操作，请重试或打开连接帮助。';
}

function openResetConfirmation(){
  resetStep.value='confirm';
  error.value='';
}

async function submit(){
  if(busy.value||completed.value)return;
  const currentVisit=visit;
  busy.value=true;
  message.value='';
  error.value='';
  try{
    if(login.value){
      const target=returnPath.value;
      const {generation,draftWarning}=await account.login(email.value,password.value);
      assertCurrentSession(generation);
      if(currentVisit!==visit)return;
      if(draftWarning)window.alert(draftWarning);
      await router.replace(target);
    }else if(register.value){
      const result=await auth.register(email.value,password.value);
      if(currentVisit!==visit)return;
      verificationToken=result.development_verification_token||'';
      password.value='';
      registered.value=true;
      message.value='账户已创建，请完成邮箱验证后再登录。';
    }else if(verify.value){
      await auth.verify(token.value.trim());
      if(currentVisit!==visit)return;
      token.value='';
      verified.value=true;
      message.value='邮箱已验证，可以登录。';
    }else if(resetStep.value==='request'){
      const result=await auth.resetRequest(email.value);
      if(currentVisit!==visit)return;
      if(result.development_reset_token){
        token.value=result.development_reset_token;
        openResetConfirmation();
      }
      message.value='请使用重置令牌继续。当前流程用于联调，页面不会发送邮件。';
    }else{
      await auth.reset(token.value.trim(),password.value);
      if(currentVisit!==visit)return;
      token.value='';
      password.value='';
      showPassword.value=false;
      resetStep.value='done';
      message.value='密码已重置，请重新登录。';
    }
  }catch(problem){
    if(currentVisit===visit&&!(problem instanceof SessionChangedError))error.value=authError(problem);
  }finally{
    if(currentVisit===visit)busy.value=false;
  }
}
</script>

<template>
  <div class="page auth-page">
    <AppHeader :title="title" :back-to="backTo" :back-label="backLabel"/>
    <div class="auth-page__body">
      <div class="auth-brand">
        <img src="/assets/brand/campusweave-logo.svg" alt="">
        <span>有绪 CampusWeave</span>
      </div>
      <p v-if="verify&&!verified" class="auth-note">使用验证令牌激活账户。</p>
      <p v-if="reset&&resetStep==='request'" class="auth-note">使用重置令牌设置新密码。</p>
      <p v-if="error" class="notice notice--danger" role="alert">{{error}}</p>
      <p v-if="message" class="notice notice--success" role="status">{{message}}</p>

      <RouterLink v-if="registered" class="button button--primary button--block" :to="authLink('/auth/verify')">去验证邮箱</RouterLink>
      <RouterLink v-else-if="verified||resetStep==='done'" class="button button--primary button--block" :to="authLink('/auth/login')">去登录</RouterLink>
      <form v-else class="auth-form" @submit.prevent="submit">
        <label v-if="login||register||(reset&&resetStep==='request')" class="auth-field" for="auth-email">
          邮箱
          <input id="auth-email" v-model="email" type="email" autocomplete="email" placeholder="name@example.com" required>
        </label>
        <label v-if="verify||confirmingReset" class="auth-field" for="auth-token">
          {{verify?'验证令牌':'重置令牌'}}
          <input id="auth-token" v-model="token" type="password" autocomplete="one-time-code" placeholder="输入一次性令牌" minlength="20" maxlength="512" required>
        </label>
        <div v-if="login||register||confirmingReset" class="auth-field">
          <label for="auth-password">{{confirmingReset?'新密码':'密码'}}</label>
          <div class="auth-password">
            <input id="auth-password" v-model="password" :type="showPassword?'text':'password'" :autocomplete="login?'current-password':'new-password'"
                   :aria-describedby="showNewPasswordHint?'auth-password-hint':undefined" minlength="12" maxlength="128" required>
            <button type="button" class="auth-password__toggle" :aria-label="showPassword?'隐藏密码':'显示密码'" @click="showPassword=!showPassword">
              {{showPassword?'隐藏':'显示'}}
            </button>
          </div>
          <p v-if="showNewPasswordHint" id="auth-password-hint" class="auth-note">12–128 个字符</p>
          <RouterLink v-if="login" class="text-link auth-forgot" :to="authLink('/auth/reset')">忘记密码</RouterLink>
        </div>
        <button class="button button--primary button--block" type="submit" :disabled="busy">{{busy?'处理中…':action}}</button>
      </form>

      <div v-if="!completed" class="auth-secondary">
        <p v-if="login">还没有账户？<RouterLink class="text-link" :to="authLink('/auth/register')">立即注册</RouterLink></p>
        <p v-if="register">已有账户？<RouterLink class="text-link" :to="authLink('/auth/login')">立即登录</RouterLink></p>
        <RouterLink v-if="login||register" class="text-link" :to="authLink('/auth/verify')">验证邮箱</RouterLink>
        <button v-if="reset&&resetStep==='request'" class="text-button" type="button" :disabled="busy" @click="openResetConfirmation">已有重置令牌</button>
      </div>

      <details :key="route.path" class="auth-help">
        <summary>连接帮助 <img src="/assets/icons/status/icon_chevron.svg" alt=""></summary>
        <ConnectionDiagnostics/>
      </details>
    </div>
  </div>
</template>

<style scoped>
.auth-page { background: linear-gradient(180deg,#effbf8 0%,var(--color-background) 72%); }
.auth-page :deep(.app-header) { margin-bottom: 12px; }
.auth-page__body { max-width: 360px; margin: 0 auto; padding: 4px 4px 16px; }
.auth-brand { display: flex; align-items: center; gap: 10px; margin-bottom: 20px; font-size: 15px; font-weight: 750; }
.auth-brand img { width: 44px; height: 44px; border-radius: 12px; background: #e8f8f4; }
.auth-form { display: grid; gap: 14px; }
.auth-field { display: block; min-width: 0; font-size: 14px; font-weight: 650; }
.auth-field input { min-height: 46px; background: #fff; font-size: 16px; }
.auth-password { position: relative; }
.auth-password input { padding-inline-end: 70px; }
.auth-password__toggle { position: absolute; inset: 7px 1px 1px auto; min-width: 60px; padding: 0 10px; border: 0; border-radius: 8px; background: transparent; color: var(--color-primary-strong); font: inherit; cursor: pointer; }
.auth-note { color: var(--color-text-secondary); font-size: 13px; margin-bottom: 12px; font-weight: 400; }
.auth-field .auth-note { margin: 5px 0 0; font-size: 12px; }
.auth-forgot { display: flex; justify-content: flex-end; align-items: center; min-height: 36px; }
.auth-secondary { display: grid; gap: 5px; justify-items: center; margin-top: 12px; }
.auth-secondary p, .auth-secondary a, .auth-secondary button { font-size: 13px; }
.auth-secondary > a, .auth-secondary > button { display: inline-flex; align-items: center; min-height: 34px; }
.auth-help { margin-top: 14px; padding-inline: 12px; border: 1px solid var(--color-border); border-radius: 12px; background: white; }
.auth-help summary { display: flex; justify-content: space-between; align-items: center; min-height: 44px; font-size: 14px; font-weight: 650; cursor: pointer; }
.auth-help summary img { width: 14px; height: 14px; transform: rotate(90deg); }
.auth-help[open] summary img { transform: rotate(-90deg); }
.auth-help[open] { padding-bottom: 12px; }
</style>
