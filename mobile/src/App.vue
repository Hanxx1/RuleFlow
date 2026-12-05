<script setup lang="ts">
import {reconcileReminders} from './core/native/reminders';
import {ref,computed,onMounted,onBeforeUnmount,watch} from 'vue';
import {RouterView,useRoute,useRouter} from 'vue-router';
import {useAccountStore} from './stores/account';
import {useCasesStore} from './features/cases/store';
import {useDashboardStore} from './stores/dashboard';
import BottomNav from './components/BottomNav.vue';
import {subscribeShared} from './core/native/share';
import {useImportDraftStore} from './features/imports/draftStore';

const account=useAccountStore(),cases=useCasesStore(),dashboard=useDashboardStore();watch(()=>account.user?.id,()=>{cases.$reset();dashboard.$reset()});
const reminderNotice=ref('');
watch(()=>account.user?.id,async(owner,previous)=>{reminderNotice.value=await reconcileReminders(owner||'',previous)},{immediate:true});
const route=useRoute();
const importDraft=useImportDraftStore();
const router=useRouter();let sharedListener:{remove:()=>Promise<void>}|undefined,closed=false;
async function showShared(){
  const isCurrent=importDraft.captureOwner();
  try{
    await importDraft.loadShares();
    if(importDraft.shareCount&&!closed&&isCurrent()){
      await router.push({path:'/imports/new',query:{share:String(Date.now())}});
    }
  }catch{/* Import screen exposes read errors when opened manually. */}
}
onMounted(async()=>{sharedListener=await subscribeShared(showShared);if(closed){await sharedListener.remove();return}await router.isReady();await showShared()});
onBeforeUnmount(()=>{closed=true;sharedListener?.remove()});
const showNav=computed(()=>!route.path.startsWith('/auth/')&&route.path!=='/welcome');
</script>

<template>
  <main :class="['app-shell',{'app-shell--with-nav':showNav}]">
    <p v-if="reminderNotice" role="status">{{reminderNotice}}</p>
    <RouterView v-slot="{Component}"><Transition name="page-fade" mode="out-in"><component :is="Component"/></Transition></RouterView>
    <BottomNav v-if="showNav"/>
  </main>
</template>
