# CampusWeave 第三轮页面截图

> 采集说明摘自原始截图包；仅适配本参考包图片链接，未附图片不构成失效链接。

采集日期为 2026-12-05。源码来自 `feat/campusweave-public-ux` 第三轮未提交工作树，基线为 `c306c7790b7e71bae73155e7bd664bdd634b120c`。生产构建的离线清单 ID 为 `f00800a6e6d0d16f87d172f06df38d5703f19910326aeb84575f5e9887abbe89`。

Edge 移动触控视口为 390×844 CSS px，DPR 1。联调使用本机真实 FastAPI、独立临时数据库及合成账户。邮箱使用示例域名，验证和重置令牌遮蔽，截图无真实用户数据。诊断失败场景由浏览器拦截健康检查请求模拟。

首屏保留固定底栏。完整页在文档末尾绘制底栏，避免盖住正文。一屏内可见的状态同时提供两份截图。计划采集的页面和状态均已采集。

| 序号 | 页面 | 状态 | 路由 | 首屏 | 完整页 | 页面高度 |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | 欢迎页 | 访客 | `/welcome` | [首屏](R3-01-welcome-first.png) | `01-welcome-full.png`（未随包附带） | 844 px |
| 02 | 登录 | 访客，默认 | `/auth/login` | [首屏](R3-02-login-first.png) | `02-login-full.png`（未随包附带） | 844 px |
| 03 | 登录 | 访客，连接帮助已展开、检测成功 | `/auth/login` | `03-login-diagnostics-first.png`（未随包附带） | `03-login-diagnostics-full.png`（未随包附带） | 844 px |
| 04 | 登录 | 访客，模拟连接失败 | `/auth/login` | `04-login-diagnostics-failed-first.png`（未随包附带） | `04-login-diagnostics-failed-full.png`（未随包附带） | 844 px |
| 05 | 注册 | 访客，默认 | `/auth/register` | [首屏](R3-05-register-first.png) | `05-register-full.png`（未随包附带） | 844 px |
| 06 | 注册 | 访客，账户创建成功 | `/auth/register` | `06-register-created-first.png`（未随包附带） | `06-register-created-full.png`（未随包附带） | 844 px |
| 07 | 邮箱验证 | 访客，隔离联调令牌已遮蔽 | `/auth/verify` | `07-verify-first.png`（未随包附带） | `07-verify-full.png`（未随包附带） | 844 px |
| 08 | 邮箱验证 | 访客，验证完成 | `/auth/verify` | `08-verify-done-first.png`（未随包附带） | `08-verify-done-full.png`（未随包附带） | 844 px |
| 09 | 登录 | 访客，错误密码提示 | `/auth/login` | `09-login-error-first.png`（未随包附带） | `09-login-error-full.png`（未随包附带） | 844 px |
| 10 | 账户与安全 | 访客 | `/settings/account` | `10-account-guest-first.png`（未随包附带） | `10-account-guest-full.png`（未随包附带） | 844 px |
| 11 | 隐私与数据保护 | 访客 | `/settings/privacy` | `11-privacy-guest-first.png`（未随包附带） | `11-privacy-guest-full.png`（未随包附带） | 844 px |
| 12 | 登录设备 | 访客，直接访问 | `/settings/devices` | `12-devices-guest-first.png`（未随包附带） | `12-devices-guest-full.png`（未随包附带） | 844 px |
| 13 | 账户与安全 | 已登录，合成账户 | `/settings/account` | `13-account-signed-first.png`（未随包附带） | `13-account-signed-full.png`（未随包附带） | 844 px |
| 14 | 账户与安全 | 已登录，昵称编辑弹窗 | `/settings/account` | [首屏](R3-14-account-nickname-first.png) | `14-account-nickname-full.png`（未随包附带） | 844 px |
| 15 | 隐私与数据保护 | 已登录 | `/settings/privacy` | `15-privacy-signed-first.png`（未随包附带） | `15-privacy-signed-full.png`（未随包附带） | 844 px |
| 16 | 登录设备 | 已登录，两条隔离联调会话 | `/settings/devices` | [首屏](R3-16-devices-signed-first.png) | `16-devices-signed-full.png`（未随包附带） | 844 px |
| 17 | 重置密码 | 从已登录设置进入，申请重置 | `/auth/reset?from=account` | `17-reset-request-first.png`（未随包附带） | `17-reset-request-full.png`（未随包附带） | 844 px |
| 18 | 设置新密码 | 隔离联调令牌已遮蔽 | `/auth/reset?from=account` | `18-reset-confirm-first.png`（未随包附带） | `18-reset-confirm-full.png`（未随包附带） | 844 px |
| 19 | 重置密码 | 密码已重置，提示重新登录 | `/auth/reset?from=account` | `19-reset-done-first.png`（未随包附带） | `19-reset-done-full.png`（未随包附带） | 844 px |
| 20 | 重置密码 | 访客，申请重置 | `/auth/reset` | `20-reset-guest-first.png`（未随包附带） | `20-reset-guest-full.png`（未随包附带） | 844 px |
