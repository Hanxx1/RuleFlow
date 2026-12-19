# CampusWeave 第二轮 B 知识库定稿截图

> 采集说明摘自原始截图包；仅适配本参考包图片链接，未附图片不构成失效链接。

采集日期为 2026-12-05。前端来自 `feat/campusweave-public-ux` 的未提交第二轮 B 工作树，基线为 `c306c7790b7e71bae73155e7bd664bdd634b120c`。实际生产构建的离线清单 ID 为 `f73a9f3eb10f3d472f85992c74d925dc1c2a4270d97484fa5ba4d1d2298941f5`。

Edge 移动触控视口为 390×844 CSS px，DPR 1。访客页使用内置离线样例。登录态由本机真实 FastAPI 和隔离数据库生成，展示示例域名邮箱、5 条合成事项、2 条合成今日任务。首屏保留固定底栏。完整页在文档末尾展示底栏，避免盖住正文。个人中心的访客态和登录态均为一屏，仍提供首屏和完整页。

| 页面 | 状态 | 路由 | 首屏 | 完整页 | 调整前后文档高度 |
| --- | --- | --- | --- | --- | --- |
| 工作台 | 访客 | `/home` | [首屏](B-final-04-home-guest-first.png) | `04-home-guest-full.png`（未随包附带） | 930 → 930 px |
| 工作台 | 已登录 | `/home` | [首屏](B-final-05-home-signed-in-first.png) | [完整页](B-final-05-home-signed-in-full.png) | 1052 → 1052 px |
| 个人中心 | 访客 | `/me` | [首屏](B-final-06-me-guest-first.png) | `06-me-guest-full.png`（未随包附带） | 844 → 844 px |
| 个人中心 | 已登录 | `/me` | [首屏](B-final-07-me-signed-in-first.png) | `07-me-signed-in-full.png`（未随包附带） | 844 → 844 px |

采用与第二轮 B 相同的合成样本定义。高度用于对照采集时的布局。
