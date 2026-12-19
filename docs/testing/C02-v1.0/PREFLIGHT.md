# C02 v1.0 实施前核验

2026-12-07，成员 C。设计、实施、验收三份冻结文档从用户提供 ZIP 完整读取，原文同目录保存。本文记录源码核验及实施边界，不代表最终验收。

## 基线与协作

- `origin/main` 本次 `git fetch origin main` / FETCH_HEAD：`6ea069155c1f4d61a9cb31a052c90f5684476c74`。独立分支 `feat/C02-notice-import-ux`，基于该 main；没有混入 C01 的提交。
- 原 `RuleFlow`：RF-013 分支 `de7a493`，`docs/plans/SPRINT_01_TASKS.md` 原有修改保留。原 C01 工作树：`feat/C01-cases-frontend`，`1fc042f`，开工时干净，未修改。
- PR #95 的 merge commit `39df1b7` 实际存在，`git merge-base --is-ancestor 39df1b7 origin/main` 返回 0；已合入该基线。在线在途 PR 清单未核实：gh 不存在，GitHub 凭据读取失败。未把远端分支当作 PR 审批证据。
- 仓库 AGENTS/README、公共规范、责任表、流程、C 清单已读取。正式清单实际路径为 `docs/product/tasks/C_FRONTEND_TASKS.md`，冻结文档中的 `docs/tasks/` 不存在，沿用实际路径。
- 两轮资料位于仓库外 captures；第二轮 README、missing-pages 及状态索引已核对。基线文件/图片、成功网页附件、自然处理中、成功模型预览缺证据，不能复用旧图冒充改造后结果。

## 需求与源码映射

下列文件无前缀均位于 `mobile/src/features/imports/`。

| 需求 | 实际能力/字段 | 实施计划与边界 | 风险/验证 |
|---|---|---|---|
| D01/D02、R01-F01 | `ImportView.vue`，`draftStore.sources` 自动派生一条正文、一条链接和多文件；旧 URL 只检查非空 | C02 页面本地派生有效清单、三入口、编辑定位、显式移除确认；Store 不改 | 输入区切换、无效 URL 不计数且阻断；T01–T06/T21 |
| D03 | `redact` 同步正文规则；`requirePrivacyReview` 保存前检查 TXT，其余文件/网页人工核对 | 折叠已有正文预览，风险与未扫描提示始终可见；不新增扫描算法 | 输入/会保存的标题修改使授权失效；T05/T19 |
| D04、R04-F01 | `batchStore.saveSources` 依次创建、文字 POST、URL POST、文件 POST、GET，各请求独立提交；每文件独立存储，解析失败也可能已保存 | 在页面分阶段调用现有 Store；每段回读确认后只清该类输入，保留后续输入；未知结果查询已知批次且禁止重发 | 原协议无创建幂等键/丢失创建回执查询；不能保证未知请求自动恢复，单列阻塞；T07/T19 |
| D04/D09 登录恢复 | `draftStore` 监听 owner 清空草稿；File 只在内存；登录架构无可靠访客交接协议 | 保留安全隔离，登录前说明需自行保留文字/重选文件，不新增缓存或修改 Auth | 与自动访客恢复存在能力冲突；A 协调条件项；T07/T18/T21 |
| D05、R02-F01 | `ImportSourcesView.vue`；真实 `sources.status` 为 ready/completed/failed；`can_add_sources`；已生成证据的成功来源禁止删除，末项可删 | 统一摘要/清单；服务端成功后回读，确认/取消；空/全失败优先补充，正常/部分分析主操作 | 不把总数等同可分析；不改级联；T08–T11 |
| D06 | 后端 `metadata.error_code=url_dns_failed`；逐项附件 API 和 consent；无单来源重试 API | DNS 可读原因，代码详情，不显示原始内部错误；附件沿用逐项确认 | 无合法公开合成网页/附件不造成功；重试入口不新增；T09/T22 |
| D07、R03-F01 | `ImportProgressView.vue` GET轮询；state=draft/queued/processing/completed/partial_failure/failed；`case_id` 和 result；无百分比 | 真实终态及事项 ID 双条件，缺标识待确认；部分失败独立警告；GET异常不伪装任务失败 | 访问授权沿用目标 Case 页面，真实打开另验；不造瞬态；T12–T14/T19/T23 |
| D08、R02-F02 | `CandidatePreviewPanel.vue` 默认不选，最多20个ready/completed；revision/owner/source/selection监听；只有 POST预览，无查询API | 原组件放原生details内，折叠不卸载；独立授权/费用；与来源写操作互斥，变更失效 | 无开放能力查询；以主动请求真实响应为准。超时无查询接口，本页阻止重发，A协调；T15/T19/T24 |
| D09、R04-F02 | `captureOwner`/session generation、snapshot、AbortController、Store owner监听；AppHeader leading/backTo 已存在 | 只在C02局部加入Router离开/参数切换守卫、上下文返回与请求锁；不修改公共导航/原生返回 | 真实双账户、旧响应U、浏览器返回R；强制关闭/重启与Android不承诺恢复；T16–T20 |

## 公共组件与改动范围

复用 `AppHeader` 的 leading/backTo、`GuideLink`、`AppState`、真实 SVG、现有颜色/间距/按钮/notice Token。局部 scoped CSS 与 C02 内部展示 helper；不新增依赖或全局状态机。

`draftStore.ts`、`batchStore.ts`、`App.vue`、router、全局样式、account/http/privacyGuard/native share、后端接口/迁移/Provider/开关均受保护，本次不改。C01及延期D06、C03正式生成存储、C04–C07、B/D业务不纳入实现。

## 具体冲突及最小处理

1. 访客恢复与 owner 切换清空规则冲突：保留原隔离，页面预告文字自行保留/文件重选；完整恢复需 A 与 B 确认交接协议。
2. 保存非原子且无创建请求幂等/回执查询：局部分段确认、已知批次 GET、未知禁重发；创建回执丢失或来源级回执不明需 A/B 协调原协议，不能本轮擅改 Store/API。
3. 模型预览无查询接口：不发试探请求，不自动重试；超时本页锁定再请求并说明，状态恢复能力交 A 协调。
4. 自然瞬态可能不可见；后端 Demo 延时不用于正式证据。只采真实自然结果，不调延时或功能开关。

以上为能力限制，不构成擅自修改冻结设计或宣称条件项已完成；其他独立工作继续。
