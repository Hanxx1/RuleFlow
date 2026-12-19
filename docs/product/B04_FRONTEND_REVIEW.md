# B04 课程资料受限态体验评审

基线：`origin/main` 6ea0691；来源为成员 B 工作树 `codex/b-frontend-improvements` 72d8c57。仅修改 `CourseMaterialsPanel.vue`、`CourseMaterialReadPanel.vue` 与 B04 移动端脚本。

子组件列表、检索、关联/解除操作的视觉层级及受限提示已整理。正式 `/courses` 路由未注入 `materialReader` 或 `materialClient`，因此正式资料读取、检索、关联和解除均未接通；组件样例测试不能充当正式功能验收。

证据：[正式受限态](evidence/b-frontend/B04-formal-restricted-round2-390.png) 是此前真实页面截图；既有 B04 脚本在 320/390/430px 核查受限提示，组件状态测试覆盖注入样例。截图不证明最新主线正式服务接入。

待 C 在课程外壳/路由注入经授权 reader/client，B/C 联验 owner、revision、课程范围、两课共享原件、EvidenceRef、失效和失败。Android 真机未验；APK 无。
