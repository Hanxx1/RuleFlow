# 有绪 CampusWeave｜RF-015 候选持久化接入说明

2026-12-01，C。基线 `cdccb2f`（#71 已合）；用户授权先做候选持久化，暂定迁移 21，独立送审，公共结构由 A/B 确认后合入。统一方案见 [共享迁移评审](shared-migration-review/README.md)。本文是该方案的实现说明，不替代公共签认。

## 迁移模块与 A 的运行器

`server/app/db_migrations/v021_candidate_storage.py` 导出 `VERSION=21`、`NAME='candidate_storage'`、`SQL`、`CHECKSUM` 和 `apply(connection)`；旁置 `021_candidate_storage.sql` 与归档 21 DDL 文本一致。CHECKSUM 为读取后统一 LF 的 SQL 文本 UTF-8 SHA-256，Git 在 Windows 转换 CRLF 不改变摘要。最终编号及运行器加载适配由 A 核定，模块路径与这些导出不预定为整个项目的加载规范。

`apply` 只在已有事务且 FK ON 的同一连接逐条 execute DDL，不开启/提交事务、不登记台账、不使用 executescript、不猜测已应用版本。A 的运行器负责 1–20 前置、BEGIN IMMEDIATE、版本/名称/摘要检查、重复跳过、FK/完整性检查、登记与提交/回滚。

2026-12-01 接入补记：#74 已合入 main，本分支同步基线 `caff096`，新增 `server/app/schema_upgrades/v021_candidate_storage.py`，以 `MIGRATION = Migration(requires=(20,), statements=STATEMENTS)` 注册。`STATEMENTS` 与旧 payload.apply 共用逐条 SQL 解析结果，多行触发器保持完整，归档 DDL 不变。默认 `bootstrap.database()` 现在实际完成 1–21；auth 单独初始化仍只创建认证阶段的 1–2。C 没有另改公共运行器、bootstrap 或旧迁移实现。

payload 的 `CHECKSUM` 仍表示 SQL 文本摘要；**正式台账摘要由 #74 运行器按版本、名称、依赖、SQL 和检查定义计算**，两者用途不同，不能将 payload.CHECKSUM 手工写入台账。重复启动由运行器核对正式摘要并跳过已应用版本；摘要/名称不匹配则停止，禁止覆写既有台账。

两表与三个触发器采用归档方案：集合/原始候选不可更新，人工决策初始 null/0，修改必须逐次递增。旧批次 `case_id`、`result_json`、分析历史、Document 和 Evidence 无回填或覆写。21 初始为空，候选不引用存活 Source/Document 外键，输入删除后仍可读取历史。

Demo reset 仅补候选→集合的 owner 清理顺序，位于旧批次删除前；表不存在时沿用既有跳过逻辑。未修改其他成员模块。

## 内部业务入口

`server/app/services/notice_candidate_storage.py` 提供三个函数，`open_connection` 必须由认证宿主绑定并正确释放连接；owner 和原件根目录不能取自模型或匿名请求：

| 函数 | 行为 |
|---|---|
| `generate_and_store_notice_candidates` | 接收与现有内部预览一致的 owner、batch、expected_revision、source_ids、consent、complete 及调用上限参数，复用 #60 生成校验，然后在写锁内复核并一次发布整组候选，返回持久化读取结果 |
| `read_candidate_set` | 按 owner/set 读取原始候选、来源快照、决策及版本；历史集合可读，过期或输入缺失显式给 `review_required/review_reasons` |
| `read_latest_candidate_set` | 按 owner/batch 授权后恢复最高 analysis_version；未保存返回None，最新空结果仍返回集合，过期不回退旧版，不调用模型或写库 |
| `save_candidate_decision` | 按 owner/set/candidate/expected_decision_revision CAS 保存人工核对草稿，仅允许最新且来源有效集合；不执行正式动作 |

模型调用期间没有写事务，不新增真实 Provider 或网络调用。生成失败/取消不发布；候选中途插入失败整组回滚。写锁内分配同 owner/batch 下一 `analysis_version`；重复分析是新版本，不向旧集合追加成员。尚无 RF-009 的持久 AI 操作键或预算账本，不能把重试分析当作幂等复放，也不能在返回不明时自动重新调用模型。

快照保存选择顺序，来源按 ID、refs 按稳定键排序；全量来源记录状态、父关系、Document 身份/版本/摘要和真实行定位/文本摘要，未选来源不产生可用 ref。已选来源必须 ready/completed 且有可用文本；Document 原件流式核验实际字节 SHA-256，缺失或摘要不符拒绝发布。文档没有真实行则拒绝，legacy_text 仅用 source_text，不虚造行。

每个 ref 为 `src:` 加规范化身份数组的 SHA-256，身份顺序为 source_id、kind、document_id、document_revision、document_sha256、line_id、text_sha256。快照另存与生成器同规则的脱敏行 `analysis_content_hash`。规范化 JSON 为 UTF-8、键排序、紧凑分隔符、保留 null、禁止 NaN。集合摘要覆盖整份快照。

候选分析、规则 AST、日期和引文中的内部 alias 通常转成稳定来源 ref，仍然不是正式 EvidenceRef。同一候选对同一行引用不同短引时，保留候选内局部 alias，通过 `content_refs` 的 source_ref_index 定位 `quoted_sources` 中的稳定来源及具体短引，避免字典键折叠丢失依据；仅完全相同的来源/短引对被拒绝。局部 alias 不可直接用于正式执行，RF-016 仍须转换正式 Evidence。资格始终 UNKNOWN，内容仍需用户核对，不因存储而获得执行权限。

人工决策字段为 `action`（create_case/link_case/ignore）、`title`、`source_refs`、可选 `target_case_id`。非 ignore 必须选该候选原有引用；link_case 目标必须是同 owner 已有 Case。拒绝重复引用、未知字段、资格结论或执行状态。保存只代表核对草稿；**ignore 也没有终态回执，可继续修改**。正式确认门禁、目标 Review 版本和终态锁定留给 RF-016/迁移24，不以本草稿代替最终确认协议。

读取与决策检查最新版、批次 revision、快照和实际文件；缺失/变化的来源保留历史但禁止继续写决策。文件核验依赖受控原件不被带外覆写；不保证函数返回后的输入永远有效。未来 RF-016 必须在自己的事务内再次核验，不能信任读结果中的状态位。

## 验证与合入边界

新增 `server/tests/test_notice_candidate_storage.py`：真实隔离导入、完整发布/恢复、不可变约束、原件摘要、来源删除/变更、跨 owner 拒绝、失败来源、旧批次保值、无 Case/Task/Evidence 写入、CAS、文件库重开、双连接竞争和故障回滚。业务测试现在依赖真实默认初始化，不再手工应用 payload；payload 回滚仍在真正仅初始化到 v20 的隔离库验证。

新增 `server/tests/test_candidate_migration_startup.py` 的 7 项真实注册/启动测试：文件及内存空库、非空合成 v20 升级、重复启动/文件重开、原件下载与旧批次保值、台账登记失败完整回滚并重试、正式名称/摘要冲突拒绝、保存候选和人工决策后重开恢复。v20 由未变更的旧初始化创建，构造时仅禁用 v21+ 调用，不以删新表伪造旧库。公共运行器的故障注入测试使用独立空注册目录，保证其测试替身不与正式 v21 冲突，原断言保留。

执行结果及命令见 [C 工作记录的 RF-015 续记](records/C_notice_case.md)。旧库 v18/v20→27 的归档联合实验保留原作者证据；本轮实际验证正式运行器到 v21，未纳入 D 的 v22，不将其称为 21/22 联合验收。

无公开 HTTP 路由、OpenAPI 变更、前端或 Android 新增修改；未跑真实模型和真机。RF-016/迁移24 等 D 的22及共享确认，27共享附件另行安排；不生成正式 Case/Task/Evidence。#63 已随最新主线合入，本 PR 相对 main 不重复加入课程资料改动。合入由 A/B 确认公共结构后安排。

## 2026-12-03 最新候选恢复补记

后续用户已转达三个恢复/草稿接口及RF-017页面接入授权。本分支实施情况见[HTTP与核对页面说明](RF015_RF017_SAVED_REVIEW.md)：新增已确认候选的受控409终态检查，仍无新迁移或联网生成，内部读取结构和既定v23/v24编号不变。

以上迁移/依赖描述保留原开发快照。本轮基线为main `d2ba5ec`，v21/v22均已合入；RF-016契约已确认，确认实现及补测为独立PR #89 / `5956f26`，v24自动注册仍待连续迁移安排。本轮没有新迁移、公共HTTP或正式Provider。

`read_latest_candidate_set`复用与历史读取相同的内容恢复逻辑。SAVEPOINT从批次授权开始覆盖最高版本选择、失效判断和人工决策读取；文件库WAL双连接用例验证，读取期间另一个连接保存新决策并发布下一版本时，当前响应不会混入新旧数据，下一次读取才得到新版本。调用方已有事务时不提交或回滚该事务；读取异常也释放本函数的savepoint。快照不锁定磁盘原件，确认写入仍须自行重核。

有权但没有集合返回None；最高版本零候选返回真实空集合；最高版本过期返回其待核对原因，均不回退旧版。不存在与越权批次统一内部 `BATCH_NOT_FOUND`，无论该批次是否已有保存结果。不增加确认终态字段，读取结果保持与 `read_candidate_set` 相同的内部结构，不能代替RF-016成功回执；完整source_snapshot只供可信内部宿主，不能直接作为公开HTTP响应。

主线定向回归61项通过；独立验证工作区在RF-016 `5956f26`叠加本轮storage实现和测试后，六文件110项通过，另有1项恢复→create/ignore→回执复放探针通过。探针源码见 [组合验证探针](records/evidence/C_20261203/test_rf015_rf016_compat_probe.py)，仅在两切片已装配的环境显式运行，不属于main默认测试集合。命令、证据和未完成范围见 [C记录](records/C_notice_case.md)；不将实验装配视为远端合入、生产升级或页面接通。
