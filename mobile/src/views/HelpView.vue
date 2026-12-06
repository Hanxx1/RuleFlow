<script setup lang="ts">
import {computed} from 'vue';
import {useRoute,useRouter} from 'vue-router';
import AppHeader from '../components/AppHeader.vue';
import ConnectionDiagnostics from '../components/ConnectionDiagnostics.vue';
import SettingsDisclosure from '../components/SettingsDisclosure.vue';
import SettingsGroup from '../components/SettingsGroup.vue';
import SettingsRow from '../components/SettingsRow.vue';
import {guideFaqs} from '../content/guide';

const route=useRoute(),router=useRouter();
const backTo=computed(()=>{
  const from=route.query.from;
  return typeof from==='string'&&/^\/(?!\/)/.test(from)&&router.resolve(from).path==='/guide'?from:'/me';
});
const faqs=guideFaqs.filter(faq=>['offline','partial','unknown','ai'].includes(faq.id));
</script>

<template>
  <div class="page page--utility help-page">
    <AppHeader title="帮助与反馈" :back-to="backTo" :back-label="backTo==='/me'?'返回我的':'返回使用指南'"/>
    <div class="settings-group__card">
      <SettingsRow label="使用指南" icon="/assets/icons/features/icon_使用指南.svg" :to="{path:'/guide',query:{from:route.fullPath}}"/>
    </div>
    <SettingsGroup title="常见问题">
      <SettingsDisclosure v-for="faq in faqs" :key="faq.id" :label="faq.question">
        <p>{{faq.answer}}</p>
        <RouterLink class="text-link help-page__link" :to="{path:'/guide',query:{topic:faq.topic,from:route.fullPath}}">查看对应操作</RouterLink>
      </SettingsDisclosure>
    </SettingsGroup>
    <SettingsGroup title="问题反馈">
      <SettingsDisclosure label="连接诊断" icon="/assets/icons/features/icon_帮助反馈.svg">
        <ConnectionDiagnostics/>
        <p class="help-page__feedback">可将诊断信息和复现步骤一并提供给项目支持人员。</p>
      </SettingsDisclosure>
    </SettingsGroup>
  </div>
</template>

<style scoped>
.help-page { min-height: 0; }
.help-page :deep(.settings-row) { min-height: 51px; }
.help-page :deep(.settings-disclosure__body) { font-size: 13px; }
.help-page__link { display: inline-flex; align-items: center; min-height: 38px; margin-top: 4px; }
.help-page__feedback { margin-top: 8px; }
</style>
