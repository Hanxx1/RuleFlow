# 有绪 CampusWeave｜共享数据库迁移编号与确认事务方案

2026-11-30 · A 侧评审稿，2026-12-01 归档并同步 v22 回执收口。专项核对与实验基线为 83074922a6a752218fe128353050f3d237b9a175。归档基线为 68ba794，旧迁移与业务初始化自专项基线以来无变化。给定的 f1248a3 CI 结果归该提交。其后截至专项基线，相关服务端增量只有 #60 内部候选预览，#66/#67 是移动端。#61/#62/#65 已合，本稿只核对与迁移直接有关的影响。实际初始化到 v20。v19 台账名为 schedule_draft_successors，v20 台账名为 schedule_item_completion，实表为 schedule_item_completions。B 的 CM-004 为 68b098a61ffa3ed6248f47cd74d88195cce4629a，D 的 Task/Vault 为 a87d0f784b5d38b0becc3ead25a75c2b7622967d。本目录的 v21–27 SQL 均为拟议迁移，正式签认状态沿用 Q01/Q02/Q05/Q10。

以上为原专项归档背景。第 1 节记录 A 最新确定的正式编号与顺序。原 SQL 文件按实验编号保存，正式迁移以主线注册模块及对应 PR 为准。各切片的接口、权限、DDL 和上线验收仍走各自的评审流程。

## 1. 编号、实施者和顺序

2026-12-03，A 确定在 v23/v24 发布前交换两者的编号。正式候选确认事务已由 C 在 PR #89 实现，AI 调用账本仍待开发。两者无直接结构依赖，候选确认先注册，解除核心确认链的迁移阻塞。

| 现行正式编号 | 实施者与切片 | 结构依赖和合入前置 |
|---|---|---|
| 21 | C · RF-015 候选存储 | 依赖既有批次及来源读取，已在主线注册。[原实验 DDL](21-candidate-storage.sql) |
| 22 | D · RF-038/039 Task/Evidence 公共结构 | 重建 tasks、evidence、task_edges，增加 independent_task_create_receipts。结构依赖 v20，和 v21 无直接结构依赖。旧消费者兼容与结构同 PR 或先合，C 核旧 Case，B 核资料与读取。已在主线注册。[原实验 DDL](22-task-evidence-scope.sql) |
| 23 | C · RF-015/016 正式候选确认映射及回执 | 依赖 v21 的候选键和 v22 的同 owner/Case Evidence 父键。由 C 在 [PR #89](https://github.com/Hanxx1/RuleFlow/pull/89) 注册并随确认事务验证。原 v24 载荷沿用为实施依据。[原 v24 实验 DDL](24-confirmation-mapping.sql) |
| 24 | C · RF-009/010 AI 调用账本，A 定预算，B 核复用 | ai_operations、ai_attempts 只依赖 users。可独立准备，按运行器连续编号要求在 v23 之后合入和应用。[原 v23 实验 DDL](23-ai-ledger.sql) |
| 25 | C · RF-050 索引版本 | knowledge_index_metadata，只依赖现有 knowledge_documents。旧索引无推断回填。[DDL](25-knowledge-index-metadata.sql) |
| 26 | B · CM-004 正式关系 | 复用三张领域表。DDL 可先行，认可索引有效须接 25 的元数据。原件保护与生效写入一起验收。[DDL](26-course-materials.sql) |
| 27 | C · 共享补充附件 | 重建关系表，原件及旧行不变。直接依赖 v22，与 v23 确认映射无额外结构依赖。[DDL](27-shared-case-attachments.sql) |

合入和应用顺序为 **v21 → v22 → v23 → v24 → v25 → v26 → v27**。v21/v22 已在基线 `d2ba5ec` 注册。下一步由 C 在 PR #89 添加 v23 正式注册，依赖声明为 `requires=(21,22)`，并补默认初始化、旧库升级、重复执行及回滚验证。v24 可并行准备，v25–v27 保持原实施安排，其中 v25/v26 按索引真实性联验。已发布迁移及其 checksum 保持原样。

## 2. RF-015 候选存储和映射

- 两张候选基础表和两张结果映射表沿用 C 的四表边界。上一轮的来源引用表改为内嵌在不可变的 source_snapshot_json。结构为 {schema:1, selected_source_ids:[…], sources:[…], refs:{source_ref:entry}}。每个 source 固定身份、种类、解析状态、父来源关系、当时 Document ID/revision/内容 SHA-256、所用文本摘要及真实行 ID。每条 ref 包含 kind、source_id、document_id、document_revision、document_sha256、line_id、text_sha256、analysis_content_hash。Document 或行不存在则字段为空；不可用来源仅留状态，不转 Evidence。
- 复用 #60 的鉴权范围、来源选择、脱敏输入及 source refs/content aliases。不会把预览 ID、脱敏别名或模型输出当正式 Evidence ID。引用由服务器按 src:+SHA256(canonical_json([source_id,kind,document_id,document_revision,document_sha256,line_id,text_sha256])) 产生。文档型候选引用若没有 line_id，要展开成经过核验的真实行，无法定位则拒绝相关依据。旧 import_sources.evidence_id 只保留首条含义。文本摘要用约定的原文本 UTF-8 表示，脱敏模型输入另有分析摘要；原件 SHA-256 来自独立的字节核验，现有 snapshot 的 present 只报告可见性。规范化 JSON 固定 UTF-8、键排序、紧凑分隔符、保留 null、禁止 NaN。来源及引用成员按稳定键排序，影响模型输入的选择顺序保留。集合摘要覆盖整份快照。
- 发布时在写锁内复核 owner、批次 revision 和取样摘要，选择同 owner/批次下一 analysis_version，一次插入完整集合与所有候选。发布后不追加成员，原始 candidate_json 和快照不可更新。人工核对单独写 decision_json/decision_revision，初始 null/0，按 owner/set/candidate/expected revision 一次 CAS，只给该批次最新可确认集合写入。历史可读；来源变化或缺失时标待核对。快照中的历史 Source/Document ID 无存活 FK，避免仅被预览引用就无法删除输入。
- 21 初始为空，确认前无正式 Case/Task/Evidence。保留旧单 Case 批次与 result_json，不回填假候选，也不任选一个新 Case 写回旧字段。v23 的 Case 映射由成功回执锚定，Evidence 映射同时约束 (owner,set,candidate,case)、集合内来源 ref 和 (owner,case,evidence)。同 Case 只有真实来源及内容一致才复用既有 Evidence；同原件跨 Case 使用各自的 Evidence ID，复用 Document 和原文行。[#60 预览服务](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/services/notice_candidate_service.py)

## 3. RF-016 最小确认契约

拟用 POST /api/v1/notice-candidate-sets/{set_id}/candidates/{candidate_id}/confirm。每次只确认一个候选。现有 data/request_id 封装及旧 analyze 接口保留，URL 和错误码在 Q10 签认。owner 只取认证会话。

| 请求字段 | 要求 |
|---|---|
| operation_key | 客户端生成并保留，按 (owner_id,operation_key) 唯一 |
| expected_analysis_version、expected_batch_revision、expected_snapshot_sha256 | 全部必填 |
| expected_decision_revision | 已保存人工核对的正整数版本 |
| action | create_case、link_case 或 ignore |
| target_case_id、expected_target_review_revision | link_case 必填。0 明确表示预期无 Review。其余动作留空 |
| source_refs、consent | 只能选已核对通过的引用，拒绝重复；ignore 使用空数组。成功需明确同意 |

成功回执保存 operation_key、set_id、candidate_id、analysis_version、decision_revision、action、case_id、evidence_map、review_revision、review_status、confirmed_at。忽略的 Case/Review 为空，evidence_map 为空数组。回执留结果 ID 与状态，正文和凭据不入回执。

1. 规范化请求并计入协议版本、候选/预期版本、选择和目标 Case 产生请求摘要。BEGIN IMMEDIATE 后先按 owner/key 查成功回执。同键同摘要返回原回执，后续批次、决策或 Review 变更不影响复放。同键异摘要报冲突。
2. 无回执才复核真实 owner、候选和所选集合是否当前、人工决策版本及内容是否一致、快照及实际来源是否仍有效。原件必须核字节哈希，且实际 Document 和行匹配。可先做文件检查再加锁并重查数据库版本，前提是原件在受控目录中不可带外覆盖；如果部署不满足该前提，则在事务中读可验证的稳定文件版本。关联旧 Case 时锁内核目标 owner、可写状态和当前 Review 版本。
3. ignore 写成功回执并锁定候选终态。create_case 或 link_case 在同一连接插入/选定 Case，生成该 Case 的 Evidence 和真实行关系，准备 Review，再写回执和两个映射，一次提交。候选已有另一键的终态时拒绝二次执行。映射不产生正式 Task；保留原行动 Review 门禁。旧 Case 若因依据改变需重新核对，使用连接级 save_review 或明确失效重建，不覆写无关 Case 字段，也不撤销已完成 Task。避免调用会提前提交或内部另开连接的辅助入口。
4. 不存在和越权统一 404，格式或缺明确同意 422。待确认的 409 分类为 OPERATION_KEY_CONFLICT、CANDIDATE_STALE、SOURCE_STALE、CASE_REVIEW_STALE、CANDIDATE_ALREADY_FINAL。失败零部分写入；传输失败复用原键或按 owner 查回执，状态未知不可换键重发。CM-007 沿用逐项语义，Workspace 与 SQLite 分步落账，其他模块仍对自己的事务负责。[现有 Review](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/services/review.py#L19-L55)

## 4. RF-038/039 精确结构和旧库影响

22 的 SQL 显式复制 tasks 的原 10 列、evidence 的原 8 列、task_edges 的原 5 列，ID、owner、Case、状态、时间、JSON 及旧材料/原文关系按原值保留。旧 Task 填 origin=legacy_unknown、content_revision=1，旧 Evidence 填 task_id=NULL、source_kind=legacy_unknown。新 Task 来源由服务端入口判定，通知行动为 review_confirmed，手动及独立为 user_input；重确认不会改写旧 origin。独立 Task case_id=NULL，主课程是后续单独身份，不从同名课程推断。内容版本只随标题、耗时、截止或正式依据等实际改动增长；旧状态 PATCH 保留请求和行为。

Evidence 复合 FK 校验 owner，CHECK 限定 Case/Task 恰一归属，触发器拒绝对 Case Task 写 task-scope Evidence。独立创建流程在一个写事务内先查旧回执，再插 Task（空依据）、插其自己的 Evidence 及获授权行、回写引用列表并记回执。首次内容版本为 1。RF-039 的创建回执纳入 v22，表名为 independent_task_create_receipts，主键为 (owner_id,operation_key)，保存规范化请求摘要、Task ID 和创建时间，每个 owner/Task 至多一条回执。插入时校验目标为同 owner 的独立 Task。同键同摘要返回原 Task ID，同键异摘要返回冲突。Task 删除后保留回执，原键重试返回已删除冲突。独立读按 owner/task/id；同 owner 引用另一 Task 时隐藏正文与定位，逐条显示待核对。边可空 Case，限定同 owner 两独立或同 Case，独立边有部分唯一约束，应用在锁内执行 DAG 环检测。独立边的人工依赖依据绑后置 Task。Vault 保留原件和关系表，只写/删单条合法关联；挂文件不产生 Evidence。

| 关系 | v20 依赖与升级处理 |
|---|---|
| task_material_links、vault_task_links、schedule_items | 直接 FK → tasks(id)。不重建子表，保留原字段及行；schedule_items 的原 Case FK 同样保持 |
| import_sources、evidence_lines、knowledge_evidence_sources | 直接 FK → evidence(id)。旧首条引用、原行和知识摘录均留原 ID |
| task_edges | 旧表端点是逻辑关系，22 补两端复合 FK 和空值安全的 Case/owner 校验 |
| schedule_item_completions、schedule_draft_successors | 间接依赖。前者 → schedule_items(id)，后者两端均 → schedule_drafts(id)。保持片段完成、父子版本及日程 ID 原样 |
| schedule_drafts、task_planning、task_edge_evidence、case_attachment_documents | 业务逻辑引用，保留草稿 JSON、Task/Evidence 或边 ID、附件记录。27 才增附件复合 FK |
| 规则、材料、截止、Review 与历史、导入和分析 | 比较 AST 和 JSON 依据、冲突、案例兴趣、import_case_sources、分析历史及 Review。原来已失效的逻辑引用仍按真值标待核对 |
| v23/v27 新表 | v23 结果映射和 v27 附件直接引用 v22 的 Case Evidence 复合父键，须共同验证。v27 按 owner/Case/Document 逐行复制，解绑只解除自己的合法关系，必要时同事务使该 Case Review 失效 |

## 5. SQLite 初始化与回滚

A 单独负责 v21+ 共用运行器并一次接入 bootstrap.database，由 B 评审。运行器按目录和编号加载独立迁移模块。C 负责 v21，D 负责 v22，各自在自己的 PR 中维护迁移模块和定向测试，公共初始化入口由 A 维护。实际编号由 A 在合入前统一核定。

1. auth.init 和 bootstrap.database 都调用旧 apply_migrations。空库 auth 阶段只到 1–2，业务表及 1–20 完成且事务退出后，才进单一 21+ 运行器。生产先暂停旧写入者并停写备份，单一初始化实例串行完成。每段获写锁后读版本/名称/稳定 checksum 与表结构，不能以 MAX 推断所有迁移到位。普通连接继续 FK ON、WAL 和现有 timeout。内存测试只能用同一条空闲连接。
2. 仅 22 用专用连接在活跃事务之外设 FK OFF 并读回，再 BEGIN IMMEDIATE。核查已知入站外键、索引、触发器和视图。先查旧 Task 与 Evidence 是否有真实 owner/Case，边用 LEFT JOIN 查两端同 owner 且 case_id IS edge.case_id、自环和缺端点。旧结构性异常立即停止，不擅改旧行。严格复制原列，建新表、删旧表、按原名 rename 新表并恢复索引。避免先 rename 原父表导致 SQLite 将子表引用改到临时名。
3. 新迁移及版本登记逐条 execute；不可在这段事务内调用旧初始化或 executescript。22 结构重建和版本登记同一事务，其他切片保持 FK ON。核对旧列及入站 FK 目标名，检查 foreign_key_check 和 integrity_check，再登记 checksum 并提交。任何异常显式回滚，finally 恢复并读回 FK ON，关闭或弃用失败连接。已完成编号保留，重入从失败编号继续。27 的旧关系复制若触发 owner/Case/Document 约束则整体失败。26/27 如遇已存在共同 Document 索引，先核列顺序及唯一性。

[auth.init](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/auth.py#L21-L38) · [bootstrap](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/bootstrap.py) · [当前迁移](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/migrations.py)

## 6. 消费者同步范围

| 实际位置 | 实施条件 |
|---|---|
| [批次导入](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/main.py#L1174-L1207)、[关注分类](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/services/interests.py#L7-L12) | **与 22 同步或提前合**。两处批次、一处关注分类仍有 8 值 Evidence 位置式 INSERT，必须列名化。#44 已处理的写入和文件回滚复用。Edge 仍保留 5 列，但 main/review/demo 的写入宜显式列名 |
| [Task/Case 返回](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/main.py#L660-L689)、[状态 PATCH](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/main.py#L805-L832) | **与 22 同步**。原 dict(row) 显式投影旧 DTO，避免扩列自动暴露；Review upsert 和 planning 修改真实内容时更新 content_revision。独立业务开放前按实际 Task scope、owner 判断门禁，原非空 Case 的 require_confirmed 继续执行 |
| [Dashboard](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/main.py#L325-L355)、[Vault 校验](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/main.py#L184-L201) | **RF-039 开放前**。当前 INNER JOIN 排除独立 Task。综合待办用同 owner LEFT JOIN 并显式允许 t.case_id IS NULL，Case 专用聚合不扩。沿用 #45 元数据保全和 D 分支单条挂接/解绑，拒绝过期集合覆盖其他关系。D 分支还需在真实可空 Case 上回归 |
| [planning.py](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/api/planning.py#L20-L88)、[预览/候选/偏好](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/api/planning.py#L216-L290)、[schedule.py](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/services/schedule.py#L69-L88) | **RF-039 开放前**。按 owner + Task 查真实 Case，客户端显式 Case 不匹配则拒绝，事务内用 IS ? 或由真实 Task 作空值比较。仅非空 Case 调 Review。混排 tie-break 用 (case_id is None,case_id or '',task_id)，保留旧 Case 顺序，结果 case_id:null。planning 写依据以真实作用域，锁内重读 refs。Schema 的 nullable Case 沿用 |
| [草稿、版本与重算](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/services/schedule_drafts.py)、[片段完成](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/api/planning.py#L154-L171) | **随 22 说明升级提示**。draft snapshot 的 SELECT * 使有旧 Task 的 pending 在扩列后过期，推荐保留原草稿及版本链并要求按既有错误重预览；已提交重放仍按既有版本规则。**独立开放前**，候选、编辑、局部重算、提交共享 scope 校验，保留固定片段及父子链。completion 仍以 schedule item + owner 为单位，不从 Task done 回灌 |
| [Demo reset](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/demo/reset.py)、[Document 删除](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/main.py#L716-L732) | 新表登记 owner 清理，候选映射→回执→候选/集合→批次，先拆边、日程、材料、Vault 和 task-scope Evidence 再删 Task。**26 的硬前置**是现有 DELETE 在同一写事务、unlink 之前检查 cm_material_links。现码先删文件再删行，只加 FK 会在字节已丢后报错 |

## 7. AI、索引与 CM-004 边界

**RF-009/010。** v24 的操作键按 (owner_id,operation_key) 去重，保存目的和实际输入摘要，含规范化输入、隐私/提示版本、模型参数。每次真实 Provider 请求另记请求指纹、顺序号、模型、状态与受信预算桶。回执仅保留最小可安全复放的查询身份/结果指针。无候选/Case FK，与 RF-016 业务回执用途不同。

- 在 BEGIN IMMEDIATE 内先查成功回执。同键同摘要复放，冲突拒绝，新操作只由一个写入方取得执行权。执行令牌仅服务器持有，后续依 expected state/token CAS。明确可重试失败可锁内换令牌，已尝试记录保留。进行中重入不再发请求。
- 每次真实调用前在同一短事务读受信预算配置，按预算桶求和已结算用量与 reserved/in_flight/unknown 预留，检查上限后插尝试；部分唯一索引限定同操作至多一个未决尝试。提交预留且 CAS 取得 in_flight 后，离开 SQLite 事务再调用。预算范围可包含账户与全局，数字统一为 A 定义的整数单位。
- 确定未发出的请求释放预留，已结算采用实际计量。超时/进程丢失后未能证明未计费，则保守占用预留、操作标 uncertain，不自动夺权或重发；人工核清后方可处理。实际超预留照实结算并阻止后续超额度调用。成功状态与成功回执同事务保存。额度、计价、凭据由 A 另定。

RF-009/010 的范围、职责和生产开放条件沿用原计划。C 实施，B 核复用及失效，A 定预算与资源。新增在线能力仍须在真实调用批量验证和生产开放前落实调用记录、幂等、预算、限流、失败处理及相应验收。v23 确认事务先行，v24 属于独立的 AI 切片。[团队执行计划](../../plans/TEAM_EXECUTION_PLAN.md) · [开发指导](../NEXT_PHASE_DEVELOPMENT_GUIDE.md)

**RF-050。** 25 采用独立知识索引元数据，按 owner/knowledge_id 记录索引当时的 Document revision、实际 SHA-256、算法和时间。knowledge_chunks.index_version 是算法标识；已有 index_document 对已存在索引直接返回，不证明索引对应当前原件。旧元数据表为空，CM-004 读到 index_version_unknown，旧索引不虚假补齐。新建/真实重索引在同连接内核对原件字节和解析行，与索引记录及 chunks 同步提交。现有索引删除路径只删派生数据，新元数据随索引清理，不删共享 Document 或正式摘录。[知识索引源码](https://github.com/Hanxx1/RuleFlow/blob/8307492/server/app/services/knowledge.py#L38-L55)

**CM-004。** 26 直接复用 B 的 cm_course_scopes、cm_material_links、cm_material_receipts 字段顺序、键和作用域。增加 owner/Document 复合外键及必要索引。Workspace.courseProfiles[].id 继续是课程身份，不另建课程任务体系。原型 initialize_repository 的 executescript 仅用于测试；正式 DDL 走迁移，若检测到已有原型表则先核对结构/归属，经批准才转换。B 注入的 index_version 用 25 元数据，原件 probe 真验字节；index_saved 使用同一连接，不嵌套提交。B 的 search 已传 document_ids，主线 search 目前无此参数，B/C 要在 SQLite owner 查询、打分与上限前接范围过滤。解绑或删索引保留合法课程关系的其他原件；删索引后状态 index_missing，原件删除走第 6 节的前置保护。SQLite 与 Workspace 继续各自确认/回执。[B 领域实现](https://github.com/Hanxx1/RuleFlow/blob/68b098a/server/app/services/course_materials.py) · [B 契约](https://github.com/Hanxx1/RuleFlow/blob/68b098a/docs/development/CM004_B_CONTRACT_ALIGNMENT.md)

## 8. 实验与联合验收

原联合实验在 SQLite 3.45.1 运行 [rehearse.py](rehearse.py)，两路均成功。补入 v22 回执后单独验证了账户间键隔离、非法目标拒绝、冲突时 Task/Evidence 一并回滚及删除 Task 后保留回执。归档保留原 SQL 文件名、载荷、实验脚本和结果：[23-ai-ledger.sql](23-ai-ledger.sql) 对应现行 v24，[24-confirmation-mapping.sql](24-confirmation-mapping.sql) 对应现行 v23。脚本按原实验编号读取归档，复跑只复现当时的顺序和依赖。现行编号和正式注册以第 1 节为准。复跑命令为 `python -B -u -X utf8 docs/development/shared-migration-review/rehearse.py`，临时合成数据位于工作树外。[原实验输出](experiment-results.txt)

- 从旧源码 020e8ea 真实创建 v18 schema，填充合成旧记录与原件，经 RF-051 备份、校验、恢复，再用 8307492 原初始化实际应用 19、20。52 张 v18 原表旧列原样，旧片段未被虚填完成。补入合法 19 父子及 20 完成记录，再应用 21–27。
- 独立从 8307492 初始化非空合成 v20，验证 21–27 及调序。两路 54 张 v20 表旧列逐行一致，原 Document 和 Vault 文件 SHA-256 保持，父子链及片段完成保留。foreign_key_check、integrity_check 和重开后重复升级通过。
- 在 22 台账登记后、提交前注入失败，两路 schema/旧列/版本表回滚并可重试。拒绝跨作用域任务/依据、候选越权/错 Case/错行/不存在引用、重复终态和过期决策版本。模拟已写新 Task/依据或 Case/回执后的失败，均零残留。验证一个 AI 未决尝试约束及知识删除后保留 CM 关系。原 v24 确认映射实验（现行 v23）使用 SQL 模拟写协议，未执行线上业务接口、历史真实库、并发 AI 或 Provider。
- 正式验收复用三份指定兼容测试、D_20261119 对照和 #44/#45 各入口回归，固定同一源库及 Document/Vault/派生文件；按 ID、owner、状态、边、原文行、材料归属、计划、版本链、片段完成及逐个逻辑引用验证，比较原文件摘要。补联合 API 用例：旧通知 Review 409 及原 PATCH、同 owner 错 Evidence/跨账户、混排候选/编辑/重算/提交、固定片段与完成状态、Vault 改名和单边解绑、CM 原件删除前拦截、旧索引未知及重索引。RF-016 测同键跨版本复放、异摘要冲突、竞争确认、Review/快照过期、ignore 零正式资源、创建后的故障回滚。RF-009/010 用假调用验证预算并发与超时计量。

## 9. 负责人确认项

| 人员 | 推荐确认项及影响 |
|---|---|
| C | 确认 #60 alias 向真实行 ref 的转换、v21 的快照口径及 v23 的单候选终态/ignore 回执。在 PR #89 注册 v23，按 v21/v22 实际升级联验。v24 账本及 v27 附件另行安排；RF-050 采用可证明的索引指纹 |
| D | 确认由 D 单独重建三共享表并纳入已审查的创建回执，核对内容版本和边依赖策略、pending 草稿过期及现有版本链。Vault 兼容准备可先行，独立正式写入等 22 和消费者兼容 |
| B | 确认同账户不同 Task 的 Evidence 分界及 Vault 改名保全。签认 CM-004 三表、删除检查、知识索引 probe 和 SQL 范围过滤，26 表可先准备，正式索引核验待 25 |
| A/B | 按第 1 节协调迁移合入、结构坏行停止策略、PR 边界及跨模块启用门槛。签认归 Q01/Q02/Q05/Q10，A 另确认模型预算 |
