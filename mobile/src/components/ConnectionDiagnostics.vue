<script setup lang="ts">
import {onScopeDispose,ref} from 'vue';
import {Capacitor} from '@capacitor/core';
import {checkApiHealth} from '../core/http';
import {connectionLabel,diagnosticDetails,diagnosticServiceOrigin,type ConnectionState} from '../services/connectionDiagnostics';

const state=ref<ConnectionState>('idle');
const clipboardNotice=ref('');
let pending:AbortController|undefined;
onScopeDispose(()=>pending?.abort());

async function check(){
  if(pending)return;
  const request=new AbortController();
  pending=request;
  state.value='checking';
  clipboardNotice.value='';
  const timeout=setTimeout(()=>request.abort(),8000);
  try{
    const result=await checkApiHealth(request.signal);
    state.value=(result?.data??result)?.status==='ok'?'connected':'failed';
  }catch{
    state.value='failed';
  }finally{
    clearTimeout(timeout);
    pending=undefined;
  }
}

async function copy(){
  try{
    await navigator.clipboard.writeText(diagnosticDetails(Capacitor.getPlatform(),state.value));
    clipboardNotice.value='诊断信息已复制。';
  }catch{
    clipboardNotice.value='无法复制，请检查剪贴板权限。';
  }
}
</script>

<template>
  <div class="connection-diagnostics">
    <p class="connection-diagnostics__address">服务地址 <span>{{diagnosticServiceOrigin}}</span></p>
    <p v-if="state!=='idle'" class="connection-diagnostics__status" role="status"
       :class="{'connection-diagnostics__status--failed':state==='failed'}">{{connectionLabel[state]}}</p>
    <p v-if="state==='failed'">请检查网络后重试。</p>
    <div class="connection-diagnostics__actions">
      <button class="button button--secondary" type="button" :disabled="state==='checking'" @click="check">检查服务连接</button>
      <button class="button button--secondary" type="button" :disabled="state==='checking'" @click="copy">复制诊断信息</button>
    </div>
    <p v-if="clipboardNotice" role="status">{{clipboardNotice}}</p>
  </div>
</template>

<style scoped>
.connection-diagnostics { display: grid; gap: 8px; }
.connection-diagnostics p { margin: 0; font-size: 13px; }
.connection-diagnostics__address { color: var(--color-text-secondary); overflow-wrap: anywhere; }
.connection-diagnostics__status { color: var(--color-primary-strong); font-weight: 700; }
.connection-diagnostics__status--failed { color: #9a352e; }
.connection-diagnostics__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.connection-diagnostics__actions .button { min-height: 40px; font-size: 13px; }
</style>
