# CM-004 课程资料契约对齐回核

基线为 `origin/main` 的 `8be4c22`。本轮领域服务以注入的 SQLite 连接验证行为，客户端以可替换适配器呈现。正式路由、迁移编号和公共 DTO 由 A 协调后挂接。产品行为参见 [C 的交接](RF013_CM004_INTEGRATION_HANDOFF.md)及[公共决策表](records/D_public_interface_questions.md)。

## 已确认边界与 B 侧实现

| 对齐项 | 已确认的边界 | B 侧落实与待联调项 |
| --- | --- | --- |
| 身份与授权 | 课程使用 `Workspace.courseProfiles[].id`，服务端 `owner_id` 来自认证会话；同名跨学期课程仍为独立 ID。删课先预览，默认解除本课资料关系并保留其他课程及共享原件。恢复须用户确认。 | 范围按 `(owner_id, course_id)` 登记，独立 `scope_revision`。停用与解绑同事务，恢复使用新 `operation_key` 引用原删除回执，仅重验和补回原操作实际移除的关系。正式路由须由认证依赖注入 owner。 |
| 版本与失效 | 关联以 `document_id` 为准，Document 原件与知识索引分开判断。版本变化、失效、跨账户及离线必须分别反馈。 | 关系保存确认时的 Document revision 与字节 SHA-256。RF-050 提供索引建立时的版本及 SHA-256，旧索引无元数据时返回 `index_version_unknown`。状态包括 `valid`、`document_changed`、`index_missing`、`original_missing`、`index_version_unknown`、`unauthorized`、`pending_offline`。字节核验与索引元数据回调待正式接入。 |
| 事务与回执 | Workspace 和服务端不共用事务。C 汇总删课/恢复各模块结果，部分失败逐项提示。 | B 范围停用、解绑、`scope_revision` 更新与成功回执在一个服务端事务内。`operation_key` 按 owner 隔离，同键同请求复放原回执，同键异请求冲突；结果未知先按原键查询，不重复执行成功项。C 仍需管理本机步骤与 D 的结果。 |
| 混合导入 | CM-007 复用 RF-014～016 候选与确认链。预览不执行，用户逐项确认。 | B 执行器接候选 ID/版本、目标课程 ID、操作键、来源 `document_id` 和预期版本/hash。支持关联已有 Document，或将 RF-013 已保存且授权的 Document 建索引后关联。建索引与关系写入共享注入事务。C 负责来源和候选授权复核。 |

## 建议 DTO 与错误语义

请求建议包含 `course_id`、`expected_scope_revision`、`operation_key`。资料写入另含 `document_id`、`expected_document_revision`、`expected_document_sha256`。混合执行另含 `candidate_id`、`candidate_revision`、`mode`。恢复另含 `deleted_operation_key`。读响应建议含 `scope_revision`、逐项 `document_id`/`status`、核验时间和必要的授权 EvidenceRef；写回执含操作结果、实际变更的 Document ID 与待核对项。无权项不返回其他账户的标题、正文或原件路径。

建议错误码为 `COURSE_SCOPE_UNAVAILABLE`、`COURSE_SCOPE_STALE`、`COURSE_SCOPE_INACTIVE`、`MATERIAL_UNAVAILABLE`、`DOCUMENT_CHANGED`、`MATERIAL_ALREADY_LINKED`、`OPERATION_KEY_CONFLICT`、`DELETE_RECEIPT_UNAVAILABLE`、`INDEX_EXECUTOR_UNAVAILABLE`、`MATERIAL_PENDING_VERIFICATION`。传输失败时客户端先查原操作键。找不到回执且无法核验时展示结果未知，不推断成功或失败。

## 待 A 统一协调

1. 正式表迁移编号及与 RF-015、RF-038/039、RF-050 的顺序，旧库升级和索引版本元数据回填策略。
2. 课程登记、按课列表/检索、关联、解绑、停用、恢复、批量核验及回执查询的 URL、DTO 与认证注入位置。
3. C 的 Workspace 保存与 B 服务端事务之间的分步回执，D 的 Task、规则、日程影响汇总方式。
4. RF-050 的索引建立时 Document 版本/hash 接口。旧索引未知版本不得标记有效。

本轮的 `initialize_repository` 仅供注入连接的领域验证，尚未成为正式迁移。`CourseMaterials` 的原件状态、索引版本和已保存 Document 建索引通过回调注入，便于共同评审后接现有能力。
