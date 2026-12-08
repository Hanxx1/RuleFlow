# B05 文件隐私与脱敏体验评审

基线：`origin/main` 6ea0691；来源为成员 B 工作树 `codex/b-frontend-improvements` 72d8c57。仅修改 `DocumentPrivacyView.vue` 与 B05 定向移动端脚本；未修改 EvidenceViewer、路由、服务协议或权限。

成员 B 确认已采集正常流程达到第三轮视觉目标：紧凑文件摘要、初扫主操作、重扫次操作、敏感项和整行影响、授权禁用原因、真实副本下载与人工复查。页面保留原件、扫描、revision、选择和确认契约；视觉结论不覆盖未采集的异常状态。

真实 Edge 390×844 截图：[第二轮扫描前](evidence/b-frontend/B05-document-before-scan-after-390.png)、[第三轮扫描前](evidence/b-frontend/B05-document-before-scan-round3-viewport-390x844.png)、[未选结果](evidence/b-frontend/B05-document-scan-round3-viewport-390x844.png)、[副本成功](evidence/b-frontend/B05-document-copy-round3-viewport-390x844.png)。既有脚本在 320/390/430px 通过：合成单页 PDF 导入、扫描、选择/授权、下载及重扫失效。一次文档 GET 503 由 Playwright 注入，随后未拦截的真实隔离 API 重试成功；不是实际服务故障。单页合成 PDF 副本复读未提取到原整行文字，不证明任意文件安全。

待 A/C 确认 EvidenceViewer 自循环、来源返回/直达回退和多页核对；另待验授权范围变化、过期 revision、跨 owner、真实服务故障、无命中/定位受限、PNG、Android 真机。APK 无。
