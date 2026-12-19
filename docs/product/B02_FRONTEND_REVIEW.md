# B02 智能填表体验评审

基线：`origin/main` 6ea0691；来源为成员 B 工作树 `codex/b-frontend-improvements` 72d8c57 的已确认页面差异。范围是 8 个 `formDemo` Vue 组件、两个既有浏览器脚本及 B02 移动端脚本。

成员 B 已确认已采集状态的视觉收尾：准备与核对、填写表单、预览与导出三阶段；映射逐项展开，真实门禁原因和原件/预览回看保留。离线演示与正式服务分离，不改变导出、授权、owner 或原件写入契约。

390px 真实运行截图：[通知核对](evidence/b-frontend/notice-review-first-390.png)、[字段映射](evidence/b-frontend/field-mapping-first-390.png)、[填写](evidence/b-frontend/form-editor-first-390.png)、[受限预览](evidence/b-frontend/export-preview-first-390.png)、[离线演示预览](evidence/b-frontend/demo-preview-first-390.png)。既有证据：`scripts/test-b02-mobile-layout.cjs` 320/390/430px 通过；11 个离线场景实际预览/下载；`src/features/formDemo` 11 文件、101 项单测通过。合成通知/DOCX 正式流程进入受限预览，不能据此声称正式原格式导出成功。

待验：正式 DOCX/XLSX 导出、登录态画像/奖项带入、AI 候选、材料库归档回执、PDF 完整编辑、Android 真机。APK 无。
