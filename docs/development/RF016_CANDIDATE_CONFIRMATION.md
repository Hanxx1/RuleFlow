# 有绪 CampusWeave｜RF-016 单候选确认接入

2026-12-04 更新，C；基线 main `d2ba5ec`（含 #75、#86），分支 `feat/RF-016-candidate-confirmation`。既有确认实现及升级演练已推送至 #89 `7a48eba`；本轮用户要求“开始推进”，按 A 在 #92 确定的编号完成正式 v23 注册，随后授权将增量提交推送至同一分支及PR，结果以Git回执及C记录为准。下方历史测试保留原阶段边界，RF-016～018 整卡尚未验收。

## HTTP 与事务

- `POST /api/v1/notice-candidate-sets/{set_id}/candidates/{candidate_id}/confirm`：一个已保存核对决策的候选，执行 create_case、link_case 或 ignore。
- `GET /api/v1/notice-candidate-confirmations/{operation_key}`：认证账户查询成功回执，其他账户或不存在的键返回 404。
- 操作键写入和查询统一使用 `^[A-Za-z0-9_-]{1,200}$`（1～200位 ASCII 字母、数字、下划线或连字符），不裁剪、替换或重新生成调用方原键。非法 POST 在事务前拒绝；非法查询段返回 422，无法匹配路由的空/斜杠/点路径返回 404。请求及查询 OpenAPI 同步声明长度与格式。
- 保留 data/request_id 封装，成功及认证/参数失败均 no-store。请求字段沿用[既定契约](shared-migration-review/README.md#3-rf-016-最小确认契约)。结果未知时保留原操作键及请求，查询或同键重试。

BEGIN IMMEDIATE 内先查成功回执，同键同规范化请求复放，后续来源或 Review 变化不影响复放；同键异摘要冲突。首次执行重核 owner、最新集合、批次/决策/快照版本、原件字节及真实文档行。写入 Case/Evidence/Review/历史、回执、映射同一事务；任何失败回滚。ignore 只写回执，不创建正式资源。映射不产生 Task，行动仍由旧 Review 确认。

新 Case 分类 other、状态 review、资格 UNKNOWN。同原件跨 Case 使用不同 Evidence ID；本入口只按同 Case 的稳定来源身份和真实内容/行绑定复用 Evidence。旧批次 case_id/result_json 不变。来源短引别名按索引转换，普通文本不替换；多短引合到同一正式 Evidence 时使用经核验的完整来源文本作短引。

link_case 仅接受 draft/review/in_progress 的同 owner Case，锁内检查目标 Review revision；保留原动作/日期/依赖并追加待确认内容，不改 Case 字段或已有 Task。无 Review 但已有 Task 的旧 Case 返回 CASE_REVIEW_STALE，先通过原有旧事项 Review 恢复入口核对。规则、材料及其他解析内容保留在 Review analysis 并转换引用，本切片不编译到 rules/materials 表。

错误：422 为 CONFIRMATION_INVALID、CONFIRMATION_CONSENT_REQUIRED、CONFIRMATION_SOURCE_SELECTION_INVALID、CANDIDATE_KIND_UNSUPPORTED；404 为 CANDIDATE_NOT_FOUND、CONFIRMATION_NOT_FOUND；409 为 OPERATION_KEY_CONFLICT、CANDIDATE_STALE、SOURCE_STALE、CASE_REVIEW_STALE、CASE_NOT_WRITABLE、CANDIDATE_ALREADY_FINAL。

## v23 正式注册（2026-12-04）

新增 `server/app/schema_upgrades/v023_confirmation_mapping.py`，由正式自动发现加载 `Migration(requires=(21,22), statements=STATEMENTS)`。沿用 A 在 [#92](https://github.com/Hanxx1/RuleFlow/pull/92) 确定的 v23 候选确认、v24 AI账本顺序；文档 PR #92 已合入最新 main `fcbd7ca`；本轮复用既有 v23 注册，不重做迁移。默认 bootstrap 现在经共享运行器安装三张确认表、索引及终态触发器，并在同一事务登记实际 v23 checksum。v21/v22 的源码与已发布摘要保持。

`server/app/db_migrations/024_confirmation_mapping.sql` 及 `v024_confirmation_mapping.py` 保留原评审载荷身份和内容；这里的 024 是归档编号，不是正式发现版本。运行器仅从 `schema_upgrades/v023_confirmation_mapping.py` 注册 v23，不安装 AI账本或占用正式 v24。新库内存/文件启动和非空 v20/v22 升级使用同一生产路径；调用方不得再次手动执行归档载荷。迁移失败由运行器回滚 DDL/台账，可排除故障后重试；已应用名称或摘要不符时拒绝启动，不自动重写。

确认服务及 API 的缺表保护仍保留，异常不完整部署返回 503 / CONFIRMATION_MIGRATION_REQUIRED。生产发现路径的8项升级用例保持新库/旧库、文件摘要、DDL及台账故障、重入、身份篡改和升级后真实认证确认/Review/Task/回执恢复断言；不再注入临时注册模块。普通确认用例直接使用默认初始化结果。仅在组装历史 v22 数据的 fixture 中暂时限制历史升级集合，随后恢复正式发现执行 v23，未删新表倒造旧库。

本轮两文件首轮 **40 passed**；确认/候选存储/启动/运行器/v22/Review 八文件回归 **131 passed、5项既有弃用警告，16.79秒**。这些是合成数据隔离验收，未执行真实用户数据库迁移、真实 Provider、浏览器或 Android。RF-017 正式按钮及生成保存链继续按下一切片接入。

## 首次实现验证与后续（历史：2026-12-03）

实际定向 pytest：**137 passed，5 warnings，26.44s**，命令见 C 工作记录。覆盖确认与旧 Review、回执、双连接竞争、来源/原件/版本过期零写入、故障回滚、跨 owner、忽略、别名、旧文本、跨 Case 依据、关联保留已完成 Task、Demo 清理及运行器。

OpenAPI 仅新增上述两条路径与 ConfirmationRequest。移除这三个增量后的 SHA-256 与原基线 `57fdbabc46aa98c2bac5380aab0ce2b9798c4451abea73fdc9ba0d7230e99546` 一致。按本次用户接口确认更新指纹后 `scripts/check-api-contract.py` 通过。

未执行完整后端、前端/浏览器、真实 Provider、Android、真实旧库升级，无 APK。RF-017 真实 UI、RF-018 重复提示、多项协调及课程/B/D执行器未实现。RF-015 生成/核对保存仍是内部服务，尚未形成用户可操作的完整导入链；页面接入复用 #86 后的公共 HTTP 并保留操作键。

本地日志 `.runtime/confirmation-regression.log` 被忽略、不提交；原始 Codex 会话链接待用户保存。

## 多候选及后续办理补测（2026-12-03）

实现已提交推送为 `c57198f`；上文“未提交”是首次开发快照。本轮沿同一分支新增两项集成测试，用户随后授权将补测增量提交推送至已有PR #89，最终提交状态以Git回执及C记录为准。两个已保存候选分别通过真实 FastAPI 确认后拥有不同 Case，各自依据只属于该 Case；事项确认不创建 Task，继续经原 Review HTTP 接口确认行动，再从原 plan 接口读取 Task。原 Document 行保持不变。

另在首项成功后，对第二项映射写入注入 SQLite 故障，验证仅第二项事务完整回滚，第一项回执保持不变；移除故障后按原操作键重试，两项后续复放均不新增资源。未选择候选保持无决策、无对应正式事项，不代表前端取消按钮已验收。

最终确认、存储、Review API/服务及v22五个文件合跑 **90 passed，5项既有弃用警告，12.92秒**，命令见C记录。使用隔离认证/SQLite及合成模型，不是公网端到端或生产迁移验收；v24仍由测试fixture应用既定载荷，自动上线与正式候选生成/恢复页面依赖保持不变。本轮无生产代码变更、APK或真实模型效果结论。

## 正式迁移前的隔离升级验收准备（历史：2026-12-04）

本轮再次 fetch，main 仍为 `d2ba5ec`，[#92 编号调整方案](https://github.com/Hanxx1/RuleFlow/pull/92)尚未合入。本节只准备并运行升级验收，不改正式发现目录、现有 v24 载荷身份或已发布迁移。本轮工作区基于 #89 `5956f26`，新增[隔离用例](../../server/tests/test_confirmation_migration_rehearsal.py)，其他生产代码保持原样。

用例在 pytest 临时目录写入拟议 v23 模块，复用原 v24 的精确 `STATEMENTS`，声明 `requires=(21,22)`，临时扩展发现路径后调用真实 loader、checksum、bootstrap 及 runner。结束后移除临时模块并清理加载缓存；不手写成功台账、不安装 AI 账本、不向真实数据库执行迁移。因此通过表示拟议接法在隔离样例可运行，不能写成正式 v23 已注册或 #92 已批准合并。

8项新增用例覆盖：内存/文件新库初始化及重复启动；非空合成 v20 经 v21/v22 到拟议 v23 后保留旧列、ID、完成状态、关系及两份原件文件摘要；中途 DDL 冲突和台账插入失败完整回滚、移除故障后可重试；已应用名称/checksum 被改后启动拒绝且不重写；已保存 v22 候选及决策在副本升级后恢复、通过真实认证 HTTP 确认/回执查询/同键复放、经原 Review 行动确认才生成 Task，重启保留 Task ID 与回执，源副本不被修改。

首次新增8项通过；补行动确认后，与既有确认/候选存储/迁移启动/运行器/v22/Review/来源移交共9文件合跑 **134 passed、5项既有弃用警告，14.02秒**。现有 OpenAPI 指纹保持 `307ab383e106988da281da7fedbcd088b965e69596a20017f8fa3b243dbc901e`。运行命令和范围见[C记录](records/C_notice_case.md)。

下一步：#92 按团队流程合入后，先同步最新 main，再将此次临时注册替换为正式模块、复核载荷身份及精确依赖，并用正式自动发现路径重新验收。新用例目前明确断言已发布目录只有 v21/v22，正式注册时须改为消费生产模块并保留相同业务/回滚断言，不能跳过用例。前端正式确认、联网生成/账本预算及真实用户旧库/设备验收另行推进；本轮无新 API、迁移上线或 APK。
