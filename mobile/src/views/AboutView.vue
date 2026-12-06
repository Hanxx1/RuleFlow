<script setup lang="ts">
import {version} from '../../package.json';
import AppHeader from '../components/AppHeader.vue';
import SettingsRow from '../components/SettingsRow.vue';
</script>

<template>
  <div class="page page--utility about-page">
    <AppHeader title="关于有绪" back-to="/me" back-label="返回我的"/>
    <section class="about-brand" aria-labelledby="about-product">
      <img src="/assets/brand/campusweave-logo.svg" width="72" height="72" alt="">
      <h2 id="about-product">有绪 CampusWeave</h2>
      <p>前端版本 {{version}}</p>
      <p class="about-brand__tagline">让校园事务，井然有序</p>
    </section>
    <div class="settings-group__card">
      <SettingsRow label="隐私与数据保护" icon="/assets/icons/features/icon_隐私设置.svg" to="/settings/privacy?from=about"/>
    </div>
  </div>
</template>

<style scoped>
.about-page { min-height: 0; }
.about-brand { display: grid; justify-items: center; gap: 6px; margin: 0 0 18px; padding: 27px 14px 23px; text-align: center; }
.about-brand img { border-radius: 19px; background: #e8f8f4; }
.about-brand h2 { margin-top: 7px; font-size: 21px; }
.about-brand p { font-size: 13px; }
.about-brand .about-brand__tagline { margin-top: 4px; color: var(--color-text-primary); font-size: 15px; }
.about-page :deep(.settings-row) { min-height: 53px; }
</style>
