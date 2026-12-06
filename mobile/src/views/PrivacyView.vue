<script setup lang="ts">
import {computed} from 'vue';
import {useRoute} from 'vue-router';
import AppHeader from '../components/AppHeader.vue';

const route=useRoute();
const fromAbout=computed(()=>route.query.from==='about');
</script>

<template>
  <div class="page page--utility privacy-page">
    <AppHeader title="隐私与数据保护" :back-to="fromAbout?'/about':'/settings/account'"
               :back-label="fromAbout?'返回关于有绪':'返回账户与安全'"/>
    <section class="settings-group privacy-section">
      <h2>本机与离线样例</h2>
      <p class="settings-group__card">本机画像、完整课表和本机填表草稿保存在当前设备。访客本机资料与账户分开保存。离线样例仅用于演示，与账户数据隔离。</p>
    </section>
    <section class="settings-group privacy-section">
      <h2>服务端账户数据</h2>
      <div class="settings-group__card">
        <p>保存到服务端的导入批次、事项、上传材料、知识库和账户日程按账户隔离，登录后可访问。</p>
        <p>你同意使用本机课表生成排程预览时，课表占用时段、时段及证据标识和课表版本会发送到服务端，并保存在当前账户的排程草稿中。课程名称和原文件不会随该请求发送。</p>
      </div>
    </section>
    <section class="settings-group privacy-section">
      <h2>导入与授权</h2>
      <p class="settings-group__card">上传文件或获取链接前需要你确认。正文可在本机预览隐私提示，图片、PDF 和网页请人工核对。网页附件需单独确认获取。</p>
    </section>
    <section class="settings-group privacy-section">
      <h2>AI 数据处理</h2>
      <div class="settings-group__card">
        <p>启用 AI 时，通知分析会向配置的模型服务发送经脱敏检查的文本片段。</p>
        <p>使用智能填表的 AI 功能时，核对通知、原表和所选资料的摘录后，再确认本次发送。请移除无关敏感信息。</p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.privacy-page { min-height: 0; }
.privacy-section:first-of-type { margin-top: 0; }
.privacy-section .settings-group__card { margin: 0; padding: 12px 13px; font-size: 14px; line-height: 1.65; box-shadow: none; }
.privacy-section p+p { margin-top: 6px; }
</style>
