<template>
  <div class="welcome-page">
    <div class="welcome-page__brand">
      <img src="/assets/brand/campusweave-logo.svg" alt="">
      <b>有绪 CampusWeave</b>
    </div>
    <div class="welcome-page__intro">
      <div class="welcome-page__visual">
        <img src="/assets/illustrations/hero_notice_checklist.png" alt="">
      </div>
      <div class="welcome-page__copy">
        <h1><span>让校园事务，</span><wbr><span>井然有序</span></h1>
        <p>整理通知、智能填表、管理课程与日程。</p>
      </div>
    </div>
    <div class="welcome-page__actions">
      <RouterLink class="button button--primary button--block" to="/auth/login">登录账户</RouterLink>
      <RouterLink class="button button--secondary button--block" to="/home">先体验一下</RouterLink>
    </div>
    <small>离线样例与账户数据相互独立</small>
  </div>
</template>

<style scoped>
.welcome-page__brand img {
  width: 38px;
  height: 38px;
  flex: none;
  border-radius: 10px;
  background: #e8f8f4;
}
.welcome-page__intro { display: grid; align-content: center; gap: 14px; flex: 1; padding-block: 20px; }
.welcome-page__copy h1 {
  font-size: clamp(27px, 8vw, 36px);
  text-wrap: balance;
}
.welcome-page__copy h1 span { display: inline-block; }
.welcome-page > small { color: var(--color-text-secondary); }
</style>
