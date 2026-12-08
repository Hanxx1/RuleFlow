# B01 画像与经历体验评审

基线：`origin/main` 6ea0691；来源为成员 B 工作树 `codex/b-frontend-improvements` 72d8c57 的已确认页面差异。仅修改 `ClientProfileView.vue`、`ExperienceArchive.vue` 与 B01 定向移动端脚本。

成员 B 已确认第三轮视觉通过：资料总览优先、按需编辑、冲突/过期/待确认状态明确，经历列表与编辑分离。保存、来源、revision 和原有 Workspace 逻辑未作为视觉改动调整。

证据：[第二轮首屏](evidence/b-frontend/B01-profile-guest-round2-first.png)、[第三轮总览](evidence/b-frontend/B01-profile-guest-round3-refined-overview-390.png)、[核对状态](evidence/b-frontend/B01-profile-guest-round3-refined-review-states-390.png)。既有 `scripts/test-b01-mobile-layout.cjs` 在 320/390/430px 通过，相关单测和生产构建已记录于成员 B 决策文档。本 PR 基于最新主线另做生产构建检查。

待验：两账户切换、备份恢复与含课程拒绝、事项深链、C/D 画像消费、Android 真机。视觉通过不表示这些正式功能通过；APK 无。
