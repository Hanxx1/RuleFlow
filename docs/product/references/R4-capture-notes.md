# CampusWeave 第四轮页面截图

> 采集说明摘自原始截图包；仅适配本参考包图片链接，未附图片不构成失效链接。

采集日期为 2026-12-05。源码为 `feat/campusweave-public-ux` 第四轮未提交工作树，基线 `c306c7790b7e71bae73155e7bd664bdd634b120c`。Web 生产构建的离线清单 ID 为 `aad845194eeaa56cfeb1e5dfbdb9e7eb78721cd1e32c6296655db1c451cba163`。

Web 截图来自 Edge 的 390×844 CSS px 移动触控视口，DPR 1。账户使用真实本地 FastAPI 和临时合成数据；诊断失败通过浏览器拦截本机健康检查模拟。深链状态的首屏保留自动定位后的视图，完整页从页面顶部采集，并将固定底栏留在文档末尾。其余状态的首屏从页面顶部采集。

| 序号 | 页面 | 状态 | 路由 | 首屏 | 完整页 | 页面高度 |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | 使用指南 | 访客，默认折叠 | `/guide?from=/me` | [首屏](R4-01-guide-default-first.png) | `01-guide-default-full.png`（未随包附带） | 844 px |
| 02 | 使用指南 | 访客，快速上手已展开 | `/guide?from=/me` | `02-guide-quick-start-first.png`（未随包附带） | `02-guide-quick-start-full.png`（未随包附带） | 1074 px |
| 03 | 使用指南 | 访客，定位到结果核对章节 | `/guide?from=/me&topic=analysis` | `03-guide-deep-link-first.png`（未随包附带） | [完整页](R4-03-guide-deep-link-full.png) | 2643 px |
| 04 | 使用指南 | 访客，搜索定位到常见问题 | `/guide?from=/me&topic=analysis` | `04-guide-search-first.png`（未随包附带） | `04-guide-search-full.png`（未随包附带） | 844 px |
| 05 | 帮助与反馈 | 访客，默认折叠 | `/help` | [首屏](R4-05-help-default-first.png) | `05-help-default-full.png`（未随包附带） | 844 px |
| 06 | 帮助与反馈 | 访客，AI 问答已展开 | `/help` | `06-help-faq-first.png`（未随包附带） | `06-help-faq-full.png`（未随包附带） | 844 px |
| 07 | 帮助与反馈 | 访客，连接诊断成功 | `/help` | [首屏](R4-07-help-connected-first.png) | `07-help-connected-full.png`（未随包附带） | 844 px |
| 08 | 帮助与反馈 | 访客，模拟服务连接失败 | `/help` | `08-help-unavailable-first.png`（未随包附带） | `08-help-unavailable-full.png`（未随包附带） | 844 px |
| 09 | 关于有绪 | 访客 | `/about` | [首屏](R4-09-about-first.png) | `09-about-full.png`（未随包附带） | 844 px |
| 10 | 隐私与数据保护 | 访客，从关于页进入 | `/settings/privacy?from=about` | `10-privacy-guest-first.png`（未随包附带） | `10-privacy-guest-full.png`（未随包附带） | 844 px |
| 11 | 账户与安全 | 已登录，合成账户，核对新图标 | `/settings/account` | [首屏](R4-11-account-first.png) | `11-account-full.png`（未随包附带） | 844 px |
| 12 | 隐私与数据保护 | 已登录，从账户与安全进入 | `/settings/privacy` | [首屏](R4-12-privacy-signed-first.png) | `12-privacy-signed-full.png`（未随包附带） | 844 px |

## Android

Local Debug APK 已构建并通过签名及资源解包核对。隔离的 API 37 模拟器在重启及 ADB 重连后仍未上线，因此本索引只提供已实际采集的 Web 截图。Android 桌面、不同遮罩、主题图标及 WebView 的运行画面待设备检查。
