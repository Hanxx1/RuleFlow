# 有绪 CampusWeave｜成员 C 开发工作记录

## RF-019｜补充通知差异核对内部实现（2026-12-02）

### 1. 任务信息

C；用户在RF-016共享方案尚未确认时，明确要求开始所建议的RF-019差异纯函数切片。已读本地／仓库规则、README、团队归属与任务卡，成功fetch核对main仍为`2efecac`；新建独立工作区 `RuleFlow-RF019-diff`、分支 `feat/RF-019-notice-diff`。状态：内部比较与回归实现，未提交／推送／创建PR，RF-019整卡未完成。

### 2. 技术实现

新增 `server/app/services/notice_analysis_diff.py`，内部快照构造 `snapshot_notice_analysis`、纯比较 `compare_notice_analyses` 及冻结JSON结果。比较条件／未支持条件、材料、步骤和日期；区分新增／移除观察、内容变化、依据变化、核对原因变化及不可靠配对；保留双方原始项、短引与提供文本摘要、明确人工修正及UNKNOWN。新增 `server/tests/test_notice_analysis_diff.py` 和说明 `docs/development/RF019_NOTICE_DIFF.md`。未修改正式入口、现有Review/Provider、数据库、共享Schema、前端、B/D模块或Android，无新增依赖。

### 3. 设计与关键决策

只比较已授权宿主提供的同owner／Case递增版本，不声称字段相等就是授权；完整数组缺失直接拒绝，防止误报全部删除。提示键仅为精确label／title／日期role，不当业务ID；先精确多重集合匹配，重复组剩余项一律ambiguous，重命名不模糊合并。依据变化与内容变化分开；来源缺失／错误短引保留待核对。日期复用既有提取器重核有界原句，ISO可解析不等于有原文依据。人工值只复制保留，不制定自动覆盖政策；结果固定applied:false，不使Review／草稿失效，不改有效截止或Task状态。

### 4. 遇到的问题及解决

首轮29 passed、2 failed，失败为测试helper重复传入revision；修正测试调用后36项通过，未放松产品断言。随后发现“短引存在但日期value被改写”尚未标记；新增真实Review／人工截止用例断言得到1 failed，补复用extract_dates核对后相关回归128项通过。启动前纠正走读时AST校验函数所在模块为ai而非rules，未修改已有校验器。其余最终补测结果见下节实际回执。

### 5. 测试与验证

Windows，既有 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`；全为合成资料、隔离账户／SQLite，无真实模型。`-m pytest --rootdir=. --basetemp=.runtime/rf019-regression server/tests/test_notice_analysis_diff.py server/tests/test_date_candidates.py server/tests/test_review_service.py server/tests/test_analysis_retry.py server/tests/test_notice_candidate_content.py server/tests/test_ai.py -q -p no:cacheprovider --tb=short`：**128 passed、5项既有弃用警告**。含当时36项新增测试、真实上传／Review和确认入口，比较前后DB dump一致，人工截止2026-12-15及done任务保留。之后新增4项review原因／日期原句一致性回归，以相同六文件及 `--basetemp=.runtime/rf019-final` 最终运行：**132 passed、5项既有弃用警告，其中40项新增**。`scripts/check-api-contract.py` 保持main原基线 `57fdbabc46aa98c2bac5380aab0ce2b9798c4451abea73fdc9ba0d7230e99546`；`scripts/check-docs.py` **300个本地链接／图片目标通过**（不含外链），`scripts/check-paths.py`、8份Demo副本及 `git diff --check` 通过。未运行全量后端、前端、真实模型或设备测试。

### 6. 运行证据

本会话实际命令回执、新增测试源码；合成临时数据在忽略目录 `.runtime/rf019-first`、`.runtime/rf019-green`、`.runtime/rf019-date-red`、`.runtime/rf019-regression`、`.runtime/rf019-final`。本轮尚无commit／PR／APK。原始Codex会话分享或导出待用户保留，开发记录不能替代原始证据。

### 7. 未完成与限制

当前仅内部四类观察比较，不比较整份通知语义；没有正式历史数据适配器、页面／API、用户采纳、有效要求更新或B/D失效联动。快照真实性、历史完整性、来源授权和实际原件版本由未来可信宿主负责；本函数不核文件字节／数据库版本，也不能撤销原要求。RF-016／020及消费者版本契约、人工覆盖和关联Review保全仍需团队确认；本切片未提前批准或实现这些共享改动。工作保留本地等待评审及提交授权。

**提交授权补记（2026-12-02）：**用户明确要求提交并推送本轮RF-019。再次成功fetch后核对main仍为`2efecac`，提交范围仅内部比较模块、40项新增测试、实现说明及本人记录，共4个文件；业务和测试代码未再修改，沿用上述132项通过及原契约检查结果，不把既有结果写成本次重跑。提交前复核diff并实跑文档／空白检查，提交及远端SHA以本次Git回执为准。提供可直接用于PR的DES，不自行创建或合并PR；本次提交授权不代表正式差异采纳／跨模块失效方案获批。

## RF-016｜单候选确认事务及 HTTP 切片（2026-12-03）

### 1. 任务信息

C；用户通知 #75/#86 合入后明确继续正式候选确认，随后明确“已确认既有 v24 和 RF-016 契约，按原方案实施”。fetch 后 origin/main `d2ba5ec`，新独立工作区 RuleFlow-RF016-confirmation、分支 `feat/RF-016-candidate-confirmation`。状态：本地实现及定向验证，未提交/推送/PR；v24 自动上线及 RF-016～018 整卡未完成。原 RuleFlow 的计划文档改动、其他工作区均保留。

### 2. 技术实现

新增 `notice_candidate_confirmation.py`：单候选 create_case/link_case/ignore、规范化摘要、owner/key 回执查询及复放、当前集合/决策/快照/原件/行校验、Case Evidence 与真实行绑定、Review/历史及回执/映射同事务。新增 `api/notice_candidates.py`，main 仅注册新路由。新 `db_migrations/024_confirmation_mapping.sql` 与既定 v24 完全一致，v024 模块仅提供载荷；Demo 清理增加三张表的外键顺序。新增定向测试、[接入说明](../RF016_CANDIDATE_CONFIRMATION.md)，更新已确认的 OpenAPI 增量指纹。

### 3. 设计与关键决策

成功回执先于新鲜度检查，同键同内容即使后续版本变化仍复放；不同键同候选最多一次终态。确认不创建 Task，沿用行动 Review 门禁。link 保留原 Case 字段、Review 动作/日期/依赖、已有 Task/完成状态，仅追加核对内容。无 Review 但有 Task 的旧 Case 要求先恢复旧 Review。资格 UNKNOWN；规则/材料/其他分析在 Review 中留存及映射引用，本切片不编译到 rules/materials 表。公共修改限 main 注册、Demo 清理、已确认新路由与指纹；不改 D/B 执行器、共享运行器或迁移编号。

### 4. 遇到的问题及解决

当前 main 仅 v21/v22，运行器要求连续编号。未绕过规则或添加假 v23；准备 v24 独立载荷，缺迁移时路由明确 503，待 A 协调 v23/v24 集成。首次沙箱 pytest 无输出，中止；正常权限首次重跑因 .runtime 父目录缺失产生 22 setup errors，创建忽略目录后22项通过；扩展后最终137项通过。上述失败不计通过，未删断言。

### 5. 测试与验证

Python 复用 `../RuleFlow/.runtime/c-venv/Scripts/python.exe`，合成账户/来源、隔离 SQLite 与文件根，无真实模型请求。最终实际命令：

```powershell
& '../RuleFlow/.runtime/c-venv/Scripts/python.exe' -m pytest server/tests/test_notice_candidate_confirmation.py server/tests/test_notice_candidate_storage.py server/tests/test_v022_task_evidence_scope.py server/tests/test_review_service.py server/tests/test_review_api.py server/tests/test_review_deadline_evidence.py server/tests/test_case_task_writes.py server/tests/test_migration_runner.py server/tests/test_candidate_migration_startup.py server/tests/test_demo_seed_evidence.py -q -p no:cacheprovider --basetemp=.runtime/confirmation-tests-4
```

**137 passed，5 warnings，26.44s**。含同键/异键双连接竞争、零部分写入、原件/行/stale/owner、忽略、短引别名、旧文本无伪造行、跨 Case 依据、关联保留 done Task、HTTP 封装/认证/no-store、旧 Review 创建真实 Task、v22/运行器/Demo兼容。`scripts/check-api-contract.py` 通过；额外剔除两条新路径与新请求 schema 后，旧指纹与原基线完全相同。`git diff --check`、`check-docs.py`（313 个目标）、`check-paths.py` 均通过。`smoke-startup.py` 真实 HTTP 启动、health、注册、登录、Case 往返通过。未执行全量后端、前端或真机，不宣称全量测试通过。

### 6. 运行证据

基线 `d2ba5ec`；本地真实日志 `RuleFlow-RF016-confirmation/.runtime/confirmation-regression.log`（忽略、不提交）。代码/测试及说明为未提交 diff，commit/PR 待补充。原始 Codex 会话分享链接或导出待用户保存；本工作记录不能替代原始会话证据。

### 7. 未完成与限制

原方案 v23 到位后由 A 协调 v24 的 runner 注册/台账及真实升级，当前普通初始化不会安装 v24，接口返回 CONFIRMATION_MIGRATION_REQUIRED。RF-015 生成/核对保存仍是内部服务，RF-017 用户页面及正式导入链未接；RF-018 重复提示、多项协调、规则/材料正式编译、课程/B/D 执行器及真实 Provider 均未完成。无 APK、设备或真实旧库证据。后续 UI 复用 #86 公共 HTTP 会话隔离。未提交推送，须按用户授权执行。

**提交授权补记（2026-12-03）：**用户明确要求“提交并推送”。本次提交范围为上述确认服务、HTTP 路由、main 注册、v24 独立载荷、Demo 清理、测试、接入说明、OpenAPI 指纹及本条记录，共 10 个文件。业务代码未再修改，沿用上述137项定向回归及检查结果；提交前再次检查实际 diff、忽略日志及 `git diff --check`。本节“未提交”保留为开发阶段快照，最终 commit 与推送结果以 Git 回执为准。提交推送不表示 v24 已注册、完整流程验收通过或获准创建/合并 PR；本次另提供 PR DES。

#### 2026-12-03 续：多候选确认、部分失败重试及后续行动联验

1. **任务信息** — C；用户要求优先推进最近可正式实施的工作。再次 fetch 后 main 仍为 `d2ba5ec`，复用干净的 `feat/RF-016-candidate-confirmation` 工作区，已有实现提交为 `c57198f`。本轮完成已确认接口范围内的后端集成补测，本轮增量未提交/推送，未创建或合并 PR。
2. **技术实现** — `server/tests/test_notice_candidate_confirmation.py` 新增两项集成用例：同一已保存集合中的两候选分别走真实 FastAPI 确认、Review读取、行动确认、plan读取及回执查询；第二候选在回执之后的映射写入阶段触发 SQLite 故障，核对该事务完整回滚、首项成功保留，再移除故障沿原键重试并核对两项复放零新增。未修改正式业务代码、接口、迁移、B/D模块或前端。
3. **设计与关键决策** — 本轮直接推进 RF-016 已确认且可验证的办理链，不将 RF-015 待确认路由或 v24 自动注册混入。集成使用实际存储、Evidence、Review和Task逻辑；候选生成使用合成模型，沿既有 fixture 在真实 v21/v22 隔离库内应用既定 v24 载荷，不伪造迁移台账。两个 Case 的依据逐一核归属，共用 Document 不复制；事项确认不创建Task，另经行动确认后才出现在原清单。
4. **遇到的问题及解决** — 无特殊问题。两轮测试均通过，未发现需修改生产逻辑的缺陷。用例中触发器错误是主动注入的事务回滚场景，不是实际产品故障。未选择第二项的检查只覆盖服务端尚无决策与正式资源，不冒充前端取消交互验收。
5. **测试与验证** — Windows，复用既有 Python 环境及合成认证账户。首次确认文件32项通过；将后续Review和plan读取改为HTTP调用后，最终执行：

   ```powershell
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_notice_candidate_confirmation.py server/tests/test_notice_candidate_storage.py server/tests/test_review_api.py server/tests/test_review_service.py server/tests/test_v022_task_evidence_scope.py -q -p no:cacheprovider --basetemp=.runtime/rf016-multi-chain-final --tb=short
   ```

   **90 passed，5项既有弃用警告，12.92秒，退出0**。本轮新增两项均在最终运行中通过；不是137项历史回归的全量重跑。未运行前端/浏览器、真实模型、Android或生产迁移。
6. **运行证据** — 本轮实际Git/pytest回执、新增两项测试；隔离目录 `.runtime/rf016-multi-chain-final`（忽略，不提交）。更新本接入说明及当前RF-016主记录，未修改其他成员记录。原始Codex会话分享链接/导出待保留；无APK。
7. **未完成与限制** — v24正式注册仍需A协调连续迁移；RF-015公开恢复/决策/生成、RF-017 UI、课程真实执行及材料/规则正式编译仍未实现。本轮测试从内部已保存并核对的候选起步，不表示用户已经可以从正式导入页面走完全链。新增测试与记录保留本地待评审，没有新增提交授权或团队签认。

**补测提交授权补记：**用户随后明确要求处理尚未提交推送的增量。本次再次 fetch 后 main 仍为 `d2ba5ec`，任务远端仍为 `c57198f`，与本地无分歧。提交范围仅上述两项集成测试、接入说明和本人记录，共三个文件；测试代码与90项通过版本一致，不重复执行产品测试，提交前复核实际diff及空白。已有PR为[#89](https://github.com/Hanxx1/RuleFlow/pull/89)（用户截图确认），推送原分支使增量进入同一PR，不创建新PR或合并。前述未提交状态保留为补测阶段快照；最终提交及推送以Git回执为准，提供增量DES，保留原始会话证据。

### 正式迁移前的升级验收准备（2026-12-04）

1. **任务信息** — C；用户明确要求开始下一开发任务，按已说明顺序先准备 RF-016 升级验收。成功 fetch 后 main 仍为 `d2ba5ec`，#92 的 `7c959f0` 尚不在 main；#89 本地/远端均为 `5956f26`，工作区原本干净。复用 `RuleFlow-RF016-confirmation` / `feat/RF-016-candidate-confirmation`。状态：测试准备及隔离演练完成，尚未正式注册 v23；未提交、推送或合并。

2. **技术实现** — 新增 `server/tests/test_confirmation_migration_rehearsal.py`，更新 RF-016 接入说明和本主记录。8项用例在 pytest 临时发现目录构造拟议 v23、精确复用既定 v24 `STATEMENTS`、声明 `requires=(21,22)`，调用真实自动发现/checksum/bootstrap/runner，并在退出清理临时模块与缓存。生产发现目录、载荷、bootstrap、服务、API、OpenAPI及其他成员文件均未修改；没有新增生产迁移、依赖或真实数据库写入。

3. **设计与关键决策** — #92 尚未合入，不能把测试准备变成正式占号；使用临时模块演练真实运行器，不手工伪造迁移台账。新库走实际默认初始化入口，旧库复用已有 v22 合成旧库 fixture 的历史 v20 初始化及带关联记录/原件，不通过删新表倒造旧库。已有 v22 候选通过 SQLite backup 创建独立升级副本；确认、原键恢复及行动确认走真实认证 HTTP，证明事项确认不提前创建 Task。正式注册后须切换到生产发现模块再跑相同断言，本次演练不能替代该验收。

4. **遇到的问题及解决** — 首次在任务 workdir 内仍使用 `git -C RuleFlow` 相对路径，Git查询失败；改为当前仓库命令后成功核实状态。首次两个猜测的确认测试文件名不存在，按实际文件清单定位复用 `test_notice_candidate_confirmation.py`。新增测试首次8项通过，无需修改产品代码；DDL冲突、台账拒绝及摘要篡改是主动注入场景，不是发现的业务故障。

5. **测试与验证** — Windows、既有 Python3.12.14 venv；TEMP/TMP 指向工作区 `.runtime`，合成账户/文件、临时 SQLite及临时模块，无真实模型或私人数据。首次新文件 **8 passed、5 warnings，1.88秒**。补升级后原 Review 行动确认及 Task 重启保全后最终执行：

   ```powershell
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest --rootdir=. --basetemp=.runtime/rf016-upgrade-rehearsal-final server/tests/test_confirmation_migration_rehearsal.py server/tests/test_notice_candidate_confirmation.py server/tests/test_candidate_migration_startup.py server/tests/test_migration_runner.py server/tests/test_v022_task_evidence_scope.py server/tests/test_notice_candidate_storage.py server/tests/test_review_api.py server/tests/test_review_service.py server/tests/test_notice_handoff_baseline.py -q -p no:cacheprovider --tb=short
   ```

   **134 passed、5项既有弃用警告，14.02秒，退出0**。覆盖新库/非空v20/已存候选v22、完整DDL与台账回滚/重试、改名/摘要拒绝、重复启动、旧行/ID/原件SHA-256、升级后真实确认/回执/Review链；既有缺迁移503及其他迁移测试仍通过，临时注册没有代替正式安装。`scripts/check-api-contract.py` 匹配原指纹 `307ab383e106988da281da7fedbcd088b965e69596a20017f8fa3b243dbc901e`，跟踪文件及新增文件的空白检查、315个本地文档目标及路径检查通过。未运行全量后端、前端、真实用户旧库、生产升级或Android，无APK。

6. **运行证据** — 新测试源码、更新的接入说明及本轮 fetch/pytest/契约检查回执；实际隔离目录 `.runtime/rf016-upgrade-rehearsal-first`、`.runtime/rf016-upgrade-rehearsal-final`，不提交临时数据。[#89](https://github.com/Hanxx1/RuleFlow/pull/89) 与 [#92](https://github.com/Hanxx1/RuleFlow/pull/92) 提供代码/方案入口，不代表本轮增量已推送。原始 Codex 会话分享或导出待用户保留。

7. **未完成与限制** — 尚需 #92 团队确认合入后同步 main、正式注册 v23 并以生产发现路径重跑升级验收；本轮仅完成可独立验收的测试准备。当前测试明确约束正式目录只有v21/v22，注册时需调整为使用正式模块，不得简单跳过。本轮没有改动迁移原编号、启用AI账本/联网生成或RF-017正式按钮，不代替真实用户旧库、前端和设备验收；其他编号/范围/分工保持原约定。改动保留本地，提交推送待用户授权。

**提交授权补记（2026-12-04）：**用户明确要求“提交并推送”。提交前成功 fetch，原分支本地/远端均为 `5956f26`，main 仍为 `d2ba5ec`。复核实际 diff，本次仅提交新增升级演练测试、RF-016 接入说明及本人记录，共3个文件；测试源码与134项相关回归通过时一致，未重复产品测试。暂存区空白检查后正常推送现有 `feat/RF-016-candidate-confirmation`，使增量进入 #89；不创建新PR、不代发评论或合并。前述未提交状态保留为阶段快照，最终提交与推送以本轮Git回执为准；远端CI尚未核实。另提供本增量DES，正式v23注册及#92依赖保持上节边界。

### 正式 v23 注册与升级验收（2026-12-04）

1. **任务信息** — C；用户在最新远端推进条件核查后明确“开始推进”。沿用 A 在 #92 `7c959f0` 确定的 v23 确认映射/回执、v24 AI账本顺序，先实现最近的 RF-016 迁移切片。复用 `RuleFlow-RF016-confirmation` / `feat/RF-016-candidate-confirmation`，基于已推送 #89 `7a48eba`；刷新后 main 仍为 `d2ba5ec`。本轮正式注册及本机定向验收完成，增量未提交、推送或合并；不代表整卡或生产库验收完成。

2. **技术实现** — 新增 `server/app/schema_upgrades/v023_confirmation_mapping.py`，正式自动发现 `Migration(requires=(21,22), statements=STATEMENTS)`。复用归档 `db_migrations/v024_confirmation_mapping.py` 的精确载荷，不改归档 SQL/模块、运行器、bootstrap 或已发布 v21/v22。`test_confirmation_migration_rehearsal.py` 改为加载生产模块，去掉临时发现目录并保留全部8项业务/升级/故障断言；新增历史 v22 fixture 在独立文件库经原历史升级组装候选和决策，再恢复默认发现升级副本。`test_notice_candidate_confirmation.py` 普通确认用默认初始化，归档载荷回滚用真正历史 v22，缺表保护用显式不完整部署验证。更新 RF-016 接入说明；未修改 B/D 记录或执行器。

3. **设计与关键决策** — 正式版本身份由发现模块 v023 和运行器规范化 checksum 决定，保留原 v024 文件名作为评审归档身份，避免改写已经确认的 SQL。无空迁移、不跳号、不伪造成功台账、不安装尚未实现的AI账本。历史 v22 fixture 仅在组装旧库时限制真实升级集合，正式验收使用完整生产发现路径。事项确认仍只准备 Review，原行动确认另建 Task；重启和同键查询/重发保留既有结果。#92 尚未合入，本次实施依据其明确的负责人安排及用户继续推进授权，未代签公共评审、未自行合并。

4. **遇到的问题及解决** — 首次 fetch TLS 握手失败，重试成功；确认原任务分支无远端分歧后复用。一次定向命令误用了不存在的 `test_source_snapshot.py`，未收集测试；用实际文件清单定位 `test_notice_source_snapshot.py` 后运行。故障回滚及身份篡改均为主动注入验证，未发现需修改确认业务或公共运行器的问题；没有删断言或跳过失败。

5. **测试与验证** — Windows、现有 Python3.12.14 venv；合成账户/原件，隔离内存/文件 SQLite，未访问真实供应商或真实用户库。实际命令：

   ```powershell
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_confirmation_migration_rehearsal.py server/tests/test_notice_candidate_confirmation.py -q -p no:cacheprovider --basetemp=.runtime/v23-registration-tests --tb=short
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_confirmation_migration_rehearsal.py server/tests/test_notice_candidate_confirmation.py server/tests/test_notice_candidate_storage.py server/tests/test_candidate_migration_startup.py server/tests/test_migration_runner.py server/tests/test_v022_task_evidence_scope.py server/tests/test_review_api.py server/tests/test_review_service.py -q -p no:cacheprovider --basetemp=.runtime/v23-related-regression --tb=short
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_notice_handoff_baseline.py server/tests/test_notice_source_snapshot.py server/tests/test_review_deadline_evidence.py server/tests/test_case_task_writes.py server/tests/test_demo_seed_evidence.py -q -p no:cacheprovider --basetemp=.runtime/v23-consumer-regression --tb=short
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 scripts/check-api-contract.py
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 scripts/smoke-startup.py
   ```

   首轮40项通过；最终两组不重叠文件分别 **131 passed（16.79秒）** 和 **40 passed（7.05秒）**，各5项既有弃用警告，退出0。涵盖内存/文件新库、非空v20和保存候选v22升级、旧列/ID/完成状态/原件摘要、DDL及台账回滚/可重试、改名/checksum拒绝、升级后认证确认/回执/同键复放/Review行动创建Task/重启保全，以及旧消费者、来源和Demo清理。API指纹仍匹配 `307ab383e106988da281da7fedbcd088b965e69596a20017f8fa3b243dbc901e`；真实TCP HTTP启动、health、注册、登录及Case往返通过。Git核对v21/v22模块与main一致、归档载荷与HEAD一致。未执行全量后端、前端/浏览器、真实用户旧库或Android。

6. **运行证据** — 本轮命令回执、新正式发现模块及更新后的测试源码；实际隔离目录为上述 `.runtime/v23-*`，忽略不提交。现有 PR [#89](https://github.com/Hanxx1/RuleFlow/pull/89)、编号安排 [#92](https://github.com/Hanxx1/RuleFlow/pull/92)；本轮新增commit不适用，原始Codex会话分享链接/导出待用户保留，无APK。

7. **未完成与限制** — 本轮交付正式迁移注册的本地可评审切片。合入仍需公共评审并同步#92；没有执行任何真实账户数据库升级。RF-017正式确认按钮/结果未知恢复尚需后续切片结合#90/#91与本确认服务集成，联网正式生成仍需账本/预算，课程真实写入仍需B/D公共能力。本轮未新增提交推送授权，保留本地改动。

**正式注册提交授权补记（2026-12-04）：**用户明确要求“提交并推送”。提交前成功刷新远端，main仍为`d2ba5ec`，当前任务本地/远端均为`7a48eba`、无分歧。复核本轮5个文件的实际diff：正式v23注册模块、两份测试、RF-016接入说明及本人记录。业务与测试源码保持上述171项定向回归通过版本；本轮不重复产品测试。文档链接315项目标、路径及空白检查已通过。正常提交并推送现有`feat/RF-016-candidate-confirmation`使增量进入#89，不创建或合并PR；最终提交和推送结果以Git回执为准。上文未提交状态保留为开发阶段快照，另提供增量DES；远端CI与正式上线尚未核验，保留原始会话证据。


#### 2026-12-04 增量修复：#89 操作键与回执路径兼容

1. **任务信息** — C；按用户转达及 #89 对 `dac2d8b` 的独立评审要求修复。复用干净的 `feat/RF-016-candidate-confirmation`；fetch 后 origin/main 为 `fcbd7ca`，本次是原 PR 修复，不混入最新 main 的其他模块。增量本地完成、未提交推送，未代 B/D 审核或留言，未合并。
2. **技术实现** — 确认服务的 `ConfirmationRequest.operation_key`、内部 `read_confirmation` 和 GET 路径参数统一限制为 `^[A-Za-z0-9_-]{1,200}$`；请求与查询 OpenAPI 均声明格式和长度。新增18项测试覆盖合法边界/UUID回放、非法键写前拒绝及全库零写入、内部查询不打开连接、HTTP查询和OpenAPI一致性。更新API/服务头的部署说明为正式v23，更新接入说明和契约摘要；未改迁移文件、确认事务或Task/Evidence业务。
3. **设计与关键决策** — 不裁剪、转换或换键，保持原键同请求回放。同步 #93 工作区的同一后端修复及前端UUID生成前置验证、POST/GET/恢复记录校验；遇非法旧恢复记录保留内容并停止新确认，不静默生成新键。格式缩窄采用独立评审给出的方案。核对OpenAPI仅移除新增pattern及查询长度约束后，指纹精确还原本分支原基准 `307ab383…`，再登记新摘要 `088a217a…`，不是为通过检查盲目重写。
4. **遇到的问题及解决** — 沙箱pytest无输出，主动中止，正常本机权限重跑。新增非法键测试首次13项失败，差异来自测试在数据库快照之后创建认证会话；把认证准备放到快照之前，保留全库零写入断言后通过。公开API限流，读取Git凭据方案被自动审批拒绝，未执行；改读公开PR网页取得评审。未读取或输出凭据。
5. **测试与验证** — 复用既有Python环境，合成账户、隔离SQLite/原件目录。`& ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_notice_candidate_confirmation.py -q -p no:cacheprovider --basetemp=.runtime/key-regression-final --tb=short`：**50 passed，5项既有弃用警告，7.30秒**；`scripts/check-api-contract.py`、`git diff --check`及文档检查（326个目标）通过。#93组合接口另3项、前端74项及类型检查通过，详见该分支本人记录。本轮不重复全量测试、迁移演练、浏览器或Android验收。
6. **运行证据** — 实际命令回执、测试源码、忽略目录`.runtime/key-regression-final`；[#89](https://github.com/Hanxx1/RuleFlow/pull/89)评审及B边界留言。本轮增量commit/推送待补充，无APK；原始Codex会话分享或导出待用户保留。
7. **未完成与限制** — 最终检查中发现本工作区出现非本轮的27份已暂存课程资料/课表/文档改动，保持原样；本轮6份修复文件仍未暂存，未将其他改动纳入。本次本地diff尚未提交推送或发布PR评论，需后续授权；PR正文仍有旧v24措辞，建议更新为“正式v23已注册，操作键兼容修复待增量复审”。B已公开留言无新增边界阻塞，D结论以其实际留言为准，不代签。非法旧键不会自动迁移；无真实线上旧回执兼容验收。


**2026-12-04 统一收口补记：** 用户确认其他会话暂停，由当前会话统一处理。前述27份暂存上游文件经核实为本会话将最新 main `fcbd7ca` 以 `--no-commit` 同步带入，保留为上游合并内容，并非本轮自行实现其他模块；原工作区无关未提交计划改动保持。当前操作键/迁移两文件58项通过（`.runtime/review-closeout-89`），包含默认v23、非空旧库、回滚及安全键往返；#91与#93已复制同一操作键修复并分别核对组合OpenAPI。服务及API头和载荷模块说明区分正式v23与归档v024；不改原SQL/版本常量/迁移摘要。最新main既有OpenAPI字段逐项保留，#89仅增加2路径/1模型，当前摘要 `088a217a…`。本轮增量、文档及main同步仍未提交/推送；远端PR正文未自动修改，旧措辞待提交时按实际更新。上述此前另一会话的运行/审批叙述保留为该会话历史，不代表本会话也发生相同阻塞。


## RF-050｜内部知识索引版本真实性核验（2026-12-01）

### 1. 任务信息

C；用户要求开始最近优先级开发。fetch后main仍为 `caff096`，公共决策Q10及RF-016/迁移24无新确认，按此前说明转做不提前实施迁移的RF-050内部核验。独立工作区 `RuleFlow-RF050-index`、分支 `feat/RF-050-index-verification`，本切片已实现与定向自测，保留本地；未提交、推送、创建或合并PR。RF-050整卡未完成，不把本次开工当作共享结构或接口批准。

### 2. 技术实现

新增 `server/app/services/knowledge_index_verification.py`：冻结的IndexMetadata/IndexVerification和 `verify_knowledge_index`，按owner查Document后流式核实际原件字节数/SHA-256、Document revision、建索引元数据身份与算法，再沿用chunk_lines重建预期片段，逐项比对索引序号、正文、行ID、页码和算法版本；通过前重核原件。缺元数据不根据现状回填旧历史。新增 `server/tests/test_knowledge_index_verification.py` 38项测试及 [内部核验说明](../RF050_INDEX_VERIFICATION.md)。未改已有知识库服务、路由、数据库/迁移、Provider、前端或B/D模块，无新增依赖。

### 3. 设计与关键决策

服务是只读内部入口，可信宿主提供认证身份、原件根目录和同连接metadata reader；未注册默认元数据仓库。回调不得写入、提交或联网，也不能使用客户端/模型提供的版本。通过SAVEPOINT维持单一DB读取视图并保留外层事务；所有检查通过才返回可用版本，失败不暴露原件路径/正文或修复数据。固定内部状态/原因不是正式HTTP或CM-004 DTO。解析内容仍信任原解析器，不代表重新OCR或语义正确；SQLite快照不锁定磁盘字节，返回后的写操作仍需重核。

### 4. 遇到的问题及解决

无特殊运行问题。实现检查中补充成功返回前的第二次原件核验，测试模拟首次probe后原件变化，确保不返回有效版本。新元数据测试只注入已知刚构建合成索引的记录，未为旧索引创建真实台账或安装拟议迁移25。公共确认依赖如实保留，未更改团队决策表。

### 5. 测试与验证

Windows，复用 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`，真实知识库文本导入API、合成账户、隔离内存SQLite与临时原件，不访问真实资料/模型。先运行新增文件34项通过，补版本与资源预算测试后最终命令为 `-m pytest server/tests/test_knowledge_index_verification.py server/tests/test_knowledge_service.py server/tests/test_knowledge_api.py server/tests/test_document_api.py server/tests/test_document_lines.py server/tests/test_form_context.py server/tests/test_notice_source_snapshot.py -q -p no:cacheprovider --tb=short --disable-warnings`：**95 passed、5项既有弃用警告，17.85秒，退出0**，其中新增38项。覆盖真实字节/片段、无元数据、跨owner、错身份/算法/时间记录、Document版本与hash、缺索引/原件/行、篡改引用/正文、核验中原件变化、资源上限、读取不写库及外层事务/异常清理；既有知识检索、正式摘录挂接/删除和来源原件接口回归保留。OpenAPI仍匹配基准 `57fdbabc46aa98c2bac5380aab0ce2b9798c4451abea73fdc9ba0d7230e99546`，路径与8份Demo副本检查通过，新增三个文件逐一空白检查通过，仅既有LF/CRLF提示。未运行完整后端、前端、浏览器、Android或正式元数据仓库联调；不沿用其他任务数字作为本轮结果。

### 6. 运行证据

本轮真实命令回执、38项新增测试与模块/说明。测试文件使用pytest隔离临时库及合成原件，无真实账户资料、密钥、新commit/PR或APK；没有生成正式元数据台账。原始Codex会话分享链接或导出待用户保留，工作记录不替代原始交互证据。

### 7. 未完成与限制

迁移25、建索引/重索引同事务保存元数据、正式读取器、课程资料状态适配和范围过滤检索均未实现。A/B须先确认对应结构、编号及启用范围，B/C共同核对CM-004回调与状态，不能把本函数直接当已批准的公共客户端；所有旧索引仍按未知历史处理。本切片不会自动使现有知识库API返回版本状态。RF-016依赖的v21/v22/迁移24及公共确认另行推进，未接管D/B任务。提交推送须用户授权。

**提交授权补记：**用户随后明确要求“提交并推送”。本次仅提交上述内部只读核验模块、38项测试、内部接入说明和本人记录，共四个文件，推送 `feat/RF-050-index-verification`。生产代码未再修改，沿用本节95项定向回归及静态检查结果；最终提交号和远端状态以Git回执为准。提供PR DES，不创建、编辑或合并PR，前述未提交状态保留为开发阶段快照。


### C05 v1.0 知识库与规则依据实施续记（2026-12-10）

#### 1. 任务信息

C；用户提供四份冻结文档并明确要求“开始C05”，授权本地实施，不含提交、推送、创建 PR、合并或发布。基线已通过 GitHub main 查询与实际 fetch 核对为 `750232401ac742174c46a4d01bfc73180de83548`（含 B04 #104）。独立工作区 `c05-knowledge/RuleFlow`，实际分支 `feat/RF-050-knowledge-evidence-ux`。本轮可用接口范围已实施、自测，仍待独立验收；课程统一检索未接通，RF-050 整卡未完成。只读核查在途 #99/#100/#107/#109/#94，未混入其实现，未修改其他工作树现有改动。

#### 2. 技术实现

修改 `mobile/src/views/KnowledgeLibraryView.vue`、`KnowledgeEvidenceView.vue` 和 C05 在 `publicBenchmark.test.ts` 的消费断言；新增私有目录 `mobile/src/features/knowledge/` 的 `KnowledgeSource.vue`、`knowledgeUi.ts`、`knowledgeUi.test.ts`。D01/D03/D04：搜索优先、紧凑资料列表、文字/文件切换、真实 Privacy Guard 与主动同意、服务端索引状态、删除索引确认和列表刷新。D02：原文优先，按需展示实际检索方式/日期/引用定位，完全不渲染分数和置信度。D05/D06：通知规则与已关联知识依据分区，检索与通知读取独立，失败不当空结果；旧查询/旧账户响应撤下。D07/D08：消费现有 AppBottomSheet 与 EvidenceBottomSheet，取消不写入，关联防重复；使用真实 evidence_id 回读 resources，区分首次/重复/关联失败/成功但回读失败，提供事项核对入口。请求有20秒等待上限，未知写入保留输入并暂停重复发送。

#### 3. 设计与关键决策

保留后端权限、幂等、Review 失效和评估实现，前端不新建协议、索引或课程数据。使用既有 `/knowledge/search` 保留 available/unavailable 及真实匹配方式；旧 `/ask` 会丢失服务不可用状态，不适合本页。现有 category 不能证明校园/课程身份，因此不伪造按来源分组；全部已接入来源可检索，独立校园筛选、课程筛选/具体课程明确显示未接通。B 的 CourseMaterialClient 是可注入接口，当前无正式跨课程客户端；无新 A/B 协调结果，不冒称已确认。通知与知识分区使用后端已关联 Evidence 的真实 locator 语义，不改变共享 DTO。公共组件实现保持原样，仅在实际打开时挂载浮层。

#### 4. 遇到的问题及解决

初次默认 Git TLS 后端报 SEC_E_NO_CREDENTIALS，单次使用 OpenSSL 后 fetch 成功，未修改全局 Git 配置。后端首次 pytest 因系统临时目录拒绝访问产生3项 setup error；指定工作目录内唯一 basetemp 后3项通过，未改测试断言。首次前端完整回归1项旧文案失败及4个关闭浮层 SSR document 错误；改为按需挂载浮层，更新本页既有断言并保留材料库/知识库区分，新增搜索顺序及课程未接通断言。截图检查发现上笔成功回执残留到新导入，清除新表单/输入变化的旧反馈并新增2项回归，重新采集当前截图。保留失败日志与最终日志，不删断言掩盖失败。

#### 5. 测试与验证

Windows、实际 `node --version` 为 v24.20.0、Python 3.12.14，复用本机依赖，无依赖文件变更；后端独立合成数据库/上传根，不访问生产资料或真实模型。

- `npm.cmd --prefix mobile test -- --minWorkers=1 --maxWorkers=2`：最终 **67文件、644项通过，退出0**，含本轮28项 C05 定向测试。初始26项定向命令通过，随后2项随完整回归验证。直接 setup 的生命周期警告与既有同类测试警告保留，不当作真实 UI 证据。
- `npm.cmd --prefix mobile run build`：最终类型检查及579模块生产构建通过，退出0；保留 Vite CJS/大 chunk 提示。
- 仓库外 `C05-stage/run-backend-tests.py` 使用隔离 Python 执行 `test_knowledge_api.py test_knowledge_service.py -q -p no:cacheprovider --basetemp=<独立目录>`：**3 passed、6 warnings，退出0**。未执行后端全量。
- 仓库外 `node C05-stage/live.cjs`：最终退出0，13条真实 API/UI 观察，28张新截图。涵盖访客、空库、文本/文件真实索引、空白文件真实索引失败、命中/无命中、原文定位、取消零关联、真实首次及重复关联、回读、已确认 Review→needs_confirmation、重新评估缺 rank_percent、核对入口、匿名401/其他owner404、删除取消/成功、原件删除409保护及 Evidence 保留、兼容 rules 路由。pageerror 0；320/390/430px 指定场景无页面横向溢出。文本文件结果不能代表 PDF/DOCX/OCR 全格式验收。
- `node C05-stage/faults.cjs`：退出0，4条明确 HTTP 故障注入观察、5张截图；检索503撤下旧命中并恢复、删除403保留记录、知识503不隐藏通知分区、实际关联成功但注入回读503后仅GET恢复（1 POST/2 GET）。故障注入不代表自然生产超时或完整安全专项。
- `scripts/check-docs.py` 实查417个本地Markdown目标、`scripts/check-paths.py` 源文件路径、`node scripts/check-demo.mjs` 的8份Demo副本及 `git diff --check` 均退出0，原始日志在交付包；无独立 lint 脚本。Android/软键盘/安全区未执行，无本轮APK产物。

#### 6. 运行证据

仓库外 `C05-v1.0-implementation-evidence/` 保存实际截图、capture-index、live-observations、fault-observations、原始日志、冻结依据、源码快照、diff及 SHA256 清单；交付 ZIP 同名。截图数据均为明确合成账户/资料，真实API与故障注入分别标识；已实际查看空库、320px文件导入、320px关联确认、真实关联证据、回读失败及删除受限等关键截图，未将全部截图等同逐张独立验收。未将账户凭据、数据库、原始上传目录或令牌纳入证据包/Git。代码基线 SHA 加未提交源码哈希定义本轮版本，不能编造新 commit。原始 Codex/GPT 会话分享或导出需用户保留。

#### 7. 未完成与限制

课程全来源/单课程/具体课程检索、校园来源独立过滤和分组仍待 B/CM-004 正式契约及 A 协调；未改 B 服务或调用样例客户端。既有索引版本真实性内部核验仍未接入公开知识接口，本次未补迁移或宣称课程引用有效性已验收。真实处理中瞬态没有服务端证据，不展示进度百分比。未知导入缺按请求查询回执协议，当前仅保留并暂停表单；未知写入保护仅当前页面会话，无跨重载持久 journal，不能自动核实成功/解除锁。公共 Evidence 多引用/定位/焦点、公共消费者整体回归仍需 A；本轮只消费原能力。后续重新确认 Review 的完整闭环、PDF/DOCX/OCR、Android 真机、键盘/安全区、真实模型及 GPT 独立验收未完成。未提交、推送、创建或合并PR、发布。现有 C01—C04 在途分支与本轮本地结果的集成由 A 评审安排。



**C05 提交推送授权补记（2026-12-10）：** 用户在本地实施结果交付后明确要求“提交并推送”。本次仅提交上述两页、私有知识展示/请求辅助/测试、C05消费断言和本人记录，共7文件，沿 `feat/RF-050-knowledge-evidence-ux`。提交前实际 fetch 核实 main 仍为 `750232401ac742174c46a4d01bfc73180de83548`，目标远端分支尚不存在；沙箱网络首试失败，获准访问网络后正常核实。全部7文件逐一SHA256与已验证快照一致，之后仅补本条授权记录，无业务代码变更，不重复无变化的功能测试。实际644项前端、生产构建、3项后端及33张截图沿本节日志与证据索引；授权补记后再次执行文档/路径/Demo和暂存diff检查。以上“未提交/未推送”为实施阶段快照，最终commit/远端结果以本轮Git回执及仓库外DES为准。仅提交推送，不创建/合并PR、不发布，课程统一检索、Android及独立验收状态不因推送改变。

### 2026-12-19 续记｜#114 增量修复

1. 任务信息：C，`feat/RF-050-knowledge-evidence-ux`，#114 本地定向回归通过，待增量复审。
2. 技术实现：`KnowledgeLibraryView.vue` 与 `knowledgeUi.test.ts`。按索引保留待核实状态，列表回读确认消失后清理搜索并阻止迟到结果回填。
3. 设计与关键决策：仅当前页面、当前账户保留待核实状态，不变更后端接口。
4. 问题及解决：结果未知时弹层锁死，核实删除后搜索仍显示旧内容，现可关闭后重新核实。
5. 测试与验证：Windows、Node 24.20，`npm.cmd --prefix mobile test -- knowledgeUi.test.ts -t "uncertain deletion"`，修复前复现，修复后 2 条通过。关闭重开不重复 DELETE，回读确认消失后清除旧搜索结果。
6. 运行证据：本分支上述测试和本次 Codex 会话输出，远端 CI 以新 Head 的 Actions 记录为准。
7. 未完成与限制：仅验证本次评审场景，未做 Android 真机验收，未合入主线。

### 2026-12-19 续记｜C05 个人知识库检索页优化

1. 任务信息：C，RF-050 知识检索前端，在 #114 的 `92329f9` 上建立 `feat/RF-050-knowledge-page-polish`，本地已验证。
2. 技术实现：修改 `KnowledgeLibraryView.vue`、`KnowledgeSource.vue`、`knowledgeUi.test.ts`，新增 `knowledgePresentation.ts` 及对应测试。检索与导入资料列表可切换，结果显示原文片段、字面命中和引用位置。
3. 设计与关键决策：仅对已提交的查询词在原文中按字面高亮，保留文本转义、后端顺序及真实定位字段。文档图标按资料 ID 配色，避免从标题猜测文件格式。保留隐私确认、未知删除防重及事项证据页的原有展示。
4. 问题及解决：长标识占据来源详情，单独折叠原文行和资料标识，定位及检索方式优先展示。
5. 测试与验证：Windows / Node 24.20，`npm.cmd --prefix mobile test -- --minWorkers=1 --maxWorkers=2 features/knowledge views/publicBenchmark.test.ts` 3 文件 45 条通过。沿用测试直接调用 setup 的生命周期提示。`npm.cmd --prefix mobile run build` 通过（既有 CJS 与大包提示）。在 main 248cfbf 与两条页面分支组合的隔离副本上，通过本地 FastAPI 测试账户导入两份合成文本，Edge 320/390/430px 检查搜索、来源与标识展开、资料切换、清空搜索和取消删除，无页面错误及横向溢出。
6. 运行证据：仓库外工作区 `课程与知识库_前端实测/` 的 d 截图，`.figure11-run/polish.cjs` 和本次 Codex 会话输出。
7. 未完成与限制：依赖 #114 的页面版本，未改变检索范围或后端接口，未执行 Android 真机、远端 CI 或主线合入。

## RF-023｜资格提示与本机资料读取修复（2026-11-30）

### 1. 任务信息

C；用户要求先给公共前置供其协调，并推进 RF-023。本轮 fetch 后基线为 `origin/main` `ea07cb6`，独立工作区 `RuleFlow-RF023-eligibility`，分支 `fix/RF-023-local-eligibility-refresh`。状态：重复索取／错误提示及本机读取生命周期切片已实现并验证，保留本地待评审；未提交、推送、创建 PR 或合并。前次 CM-002 提交 `a840024` 在独立分支，本轮未纳入或修改。

### 2. 技术实现

- 修改 `mobile/src/services/localMatching.ts`：仅对结果仍为 UNKNOWN 且有当前通知依据的条件列需核对字段；OR 已满足、FALSE 条件不再要求多余资料；无通知依据时提示核对来源。仅展示当前未决条件涉及的冲突，按既有 Assertion 的确认、有效期与 scope 区分未记录／待确认／过期／范围不符／冲突，不改变 `resolvedFacts`、规则引擎或保存协议。
- 新增 `mobile/src/services/localMatchState.ts`：本机读取 pending／失败／重试，owner／事项／资源变化及卸载时废弃旧响应，拒绝错 owner 工作区；固定安全错误。`LocalMatchPanel.vue` 在读取完成前及失败时不显示缺项，状态保持 UNKNOWN，提供重试；完成后即使 UNKNOWN 未变也向原父组件回传当前结果。只处理当前 owner 的资料变更事件，复用原 `evaluated` 事件及画像入口。
- 扩展 `localMatching.test.ts`（14项），新增 `localMatchState.test.ts`（7项）、`LocalMatchPanel.test.ts`（2项）；新增两端对照脚本 `scripts/check-rf023-parity.cjs` 和真实本机浏览器脚本 `scripts/test-rf023-browser.cjs`。

### 3. 设计与关键决策

修复已有真实链路，不新增页面样例或公共存储。已有有效资料不重复索取；已有资料不适用时解释原因，不把通知依据缺失包装成个人资料不足。三值聚合、FALSE 优先、action_trigger 排除及不支持条件保留 UNKNOWN 沿用原行为。两端对照使用相同已解析有效事实和有依据规则，不将本机资料自动上传或声称本机与服务器画像已同步。只改变 C 的核对消费与提示，未改 HTTP／共享 DTO、数据库、公共 AI、Android 或 B/D 模块，无新依赖。

本次给用户的公共协调输入（提案与待接状态，不是团队签认）：

| 范围 | 需确认输入及责任 | 解锁对象 |
|---|---|---|
| CM-004正式资料 | B 的认证客户端、课程登记／列表／按课检索／关联／回执 URL 和 DTO、scope_revision、Document版本/hash及失效反馈；A/B确认迁移／合入顺序。参考 B `68b098a`，C 消费 `a840024` | CM-002真实装配、CM-003资料影响、CM-007资料执行 |
| RF-038/039、CM-006 | D 提 Task/Evidence 实际DDL、创建／编辑／课程关联接口、上课规则与唯一占用映射、迁移写入／回滚顺序；A/B协调共享迁移负责人 | RF-040、课程任务区、CM-003时间影响及混合Task执行 |
| RF-014～018 | C已有生成接入与RF-015范围提案；B/D核消费，A/B确认Provider／入口、去重／预算、候选DDL、确认事务与幂等回执，协调与D迁移顺序 | 普通多候选真实链、CM-007混合真实执行 |
| CM-003跨端写入 | C串本机步骤，B/D给各自影响查询与回执；A/B明确版本、结果未知查询、部分失败及恢复方式，不假设跨端统一事务 | 真实删除／恢复 |

协商结果需注明所审分支/SHA、确认人、获准范围、迁移负责人和先后；状态继续回原唯一公共决策记录，本表不替代其定稿。

### 4. 遇到的问题及解决

修复前新增复现共5项失败：OR已满足仍缺排名、通知依据缺失仍索资料、无关team_size冲突，以及紧凑／完整面板首读前即显示缺项。修复后均通过。构建首次发现新标签索引类型错误，改为显式类型的标签函数后构建通过。沙箱后端pytest持续无输出已中止，正常权限＋本任务独立basetemp重跑通过；不计首次通过。浏览器夹具曾因不同Vite依赖URL形成两个Pinia实例而失败，改为读取应用实际转换URL；后续因异步读取后details重建关闭，修正脚本展开步骤，未放宽产品断言。复用 `../RuleFlow-CM002-material-query/mobile/node_modules` 的同锁文件依赖junction，未改依赖清单／lockfile或原依赖目录。

### 5. 测试与验证

Windows、既有 Node／Vitest／Vue、bundled Playwright／Edge，Python复用 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`，合成数据与隔离存储：

- 修复前 `npm.cmd --prefix mobile test -- src/services/localMatching.test.ts src/components/LocalMatchPanel.test.ts`：**5 failed、3 passed**；修复后同命令8项通过。
- 扩展后七文件定向（localMatching、localMatchState、LocalMatchPanel、clientWorkspace、profileFacts、rules、analysisLayout）：**50 passed**。
- `npm.cmd --prefix mobile test`：**46文件342项通过**，包含新增20项。最终补充UNKNOWN完成回传后，重跑 localMatching／localMatchState／LocalMatchPanel／analysisLayout：**4文件27项通过**；最后这次调整未重新跑完整342项。
- `RULEFLOW_TEST_PYTHON` 指定上述venv，`node scripts/check-rf023-parity.cjs`：**12组两端一致**。调用实际 `matchLocal` 和 Python `evaluate_rules`，覆盖TRUE／FALSE／UNKNOWN、OR／AND／NOT、FALSE优先、action_trigger；只比较同有效事实与有依据规则的三值结果，不比较两端存储及生命周期。
- Python `-m pytest --rootdir=. --basetemp=.runtime/rf023-pytest server/tests/test_relevance_service.py server/tests/test_profile_matching_api.py server/tests/test_profile_facts.py server/tests/test_fact_history.py -q -p no:cacheprovider --tb=short`：**12 passed，5项既有弃用警告**。现有服务端规则／画像／事项事实／有效期回归，不是新增公共接口验收。
- `npm.cmd --prefix mobile run build`：vue-tsc与生产Web构建通过，512 modules，保留既有Vite CJS和大chunk提示；最终回传调整后再次构建通过。
- 本机同权限Vite监听 `127.0.0.1:5188`，配置bundled `PLAYWRIGHT_MODULE` 后运行 `node scripts/test-rf023-browser.cjs`：**通过**，最终回传调整后再次通过。真实LocalMatchPanel、ClientProfileView与IndexedDB：填写排名→保存→返回不再索取，读取中不报缺项，失败固定错误／重试，范围／过期提示，OR已满足、账号隔离、通知依据缺失，320/390/1280px无横向溢出；pageerror 0、API请求0。已人工查看390px截图。
- `node scripts/check-demo.mjs`：8份样例副本一致；`scripts/check-docs.py`：274个本地链接／图片目标通过（不含外链）；两个新增脚本的`node --check`、`git diff --check`及新增文件逐个`git diff --no-index --check`通过，仅Git既有LF/CRLF提示。

### 6. 运行证据

源码与复现／回归脚本、本次Codex实际命令回执；本机截图 `.runtime/rf023-browser/rf023-mobile.png` 为合成条件，未提交。无真实画像、账号、密钥或通知资料，无本轮commit／PR／APK。原始Codex会话分享链接或导出待用户保留。

### 7. 未完成与限制

RF-023本轮完成上述可复现切片，不宣称所有资格问题已排除。未自动同步本机／服务器画像，未改B的RF-025/026保存；当前不支持条件仍UNKNOWN。未做真实后端页面往返、真实账号、Android或午夜跨日停留刷新验收，未跑全量后端。正式通知候选、课程资料、Task与跨端删除恢复仍依赖上表公共确认，不在本轮越界实现。仅维护C记录；用户“提交推送”的上一轮授权不沿用到本轮，改动保留本地。

提交授权补记（2026-11-30）：用户随后明确要求提交并推送本轮RF-023。提交范围为本节涉及的本机核对模块、读取生命周期、组件及测试、两个验证脚本与本人记录，共9个文件，推送 `fix/RF-023-local-eligibility-refresh`。提交前复核实际diff，生产代码未再修改，沿用本节测试、最终构建和浏览器结果；最终提交号与远端状态以Git回执为准。提供PR DES，不创建或合并PR；前述未提交状态为开发阶段快照，其他工作区与未提交修改不纳入。

#### #64 交叉评审修复：嵌套条件的多余缺项（2026-11-30）

1. **任务信息** — C；继续 `fix/RF-023-local-eligibility-refresh` / `23e4f1c`，远端 fetch 成功并核对 [PR #64](https://github.com/Hanxx1/RuleFlow/pull/64) 的 head 一致。用户明确授权独立修复、提交推送后交付 SHA 和 CI；本次只处理嵌套条件提示，不改正式 Provider、API、DTO 或持久化，不合并 PR。
2. **技术实现** — `mobile/src/services/localMatching.ts` 新增模块内 `unresolvedFields`，复用既有三值 `evaluate` 逐层核对，仅从仍为 UNKNOWN 的子树收集缺失字段。`localMatching.test.ts` 新增5项回归；`scripts/test-rf023-browser.cjs` 增加真实紧凑／完整面板嵌套条件断言。未改共享规则引擎、资料存储或其他成员文件。
3. **设计与关键决策** — 外层 UNKNOWN 不等于全部后代仍缺资料。内层 OR 已满足、内层 AND 已为 FALSE 时停止收集该子树缺项；NOT 沿用子树三值。缺项与资料冲突列表保持同源；真正仍未决的多个分支继续保留全部缺项，不把 UNKNOWN 降为 FALSE。原 `required` 与来源展示保留，用于解释规则而非索取资料。
4. **遇到的问题及解决** — 修复前新增5项中4项失败：嵌套 AND／OR／NOT 以及已满足分支的排名冲突仍提示排名。修复后全部通过。首次沙箱 Vitest 在读取 Vite 配置前被目录权限拒绝，正常本机权限重跑得到上述真实失败。浏览器首轮新增断言误写“团队人数”，实际统一标签为“学生队员人数”；只修正测试标签后通过，未放宽产品断言。GitHub Python GET 曾遇本机TLS证书链错误，改用系统TLS读取，未禁用证书验证。
5. **测试与验证** — Windows，既有 Node／Vitest／Vue；`npm.cmd --prefix mobile test -- src/services/localMatching.test.ts` 修复前 **4 failed、15 passed**。修复后六文件定向 **51 passed**；`npm.cmd --prefix mobile test` **46文件347项通过**。`npm.cmd --prefix mobile run build` 类型检查与生产构建通过（保留既有 Vite CJS／大chunk提示）。`RULEFLOW_TEST_PYTHON` 指向 `../RuleFlow/.runtime/c-venv/Scripts/python.exe` 后运行 `node scripts/check-rf023-parity.cjs`：**12组前后端三值一致**。本机隔离 Vite `127.0.0.1:5194`，bundled Playwright／Edge 执行 `node scripts/test-rf023-browser.cjs`：**通过**；覆盖真实 IndexedDB、保存返回、读取／重试、scope／过期、OR 与嵌套 AND(OR, team_size) 的紧凑／完整面板、账号隔离、无通知依据和320／390／1280px，无页面异常、无API请求。`node scripts/check-demo.mjs` 8份副本、`scripts/check-docs.py` 274个本地目标以及 `git diff --check` 通过。未运行完整后端、Android或真实模型测试。
6. **运行证据** — 本次命令输出、新增单测与浏览器断言；合成截图 `.runtime/rf023-browser/rf023-mobile.png` 未提交。独立提交与CI由本次Git和Actions回执追溯；原始Codex会话分享或导出待用户保留。
7. **未完成与限制** — 本次限定本机资格面板缺项提示，不改变服务端画像提示或三值引擎协议，不宣称 RF-023 整卡或设备验收完成。与 #60／#63 独立交付；评审与合并继续由用户安排。

#### #64 同步 main 与开发记录冲突处理（2026-11-30）

用户复核功能后授权同步最新 main、保留双方记录并验证 CI。C 在原 `fix/RF-023-local-eligibility-refresh` 分支合入 `origin/main=8307492`；仅本记录出现冲突，逐行检查确认原分支与 main 两份记录全文均按原顺序保留。未额外修改业务代码；main 的既有变更随合并纳入。本地 `python scripts/check-docs.py`（282个本地目标）、`python scripts/check-paths.py` 与 `git diff --cached --check` 通过；未重跑业务测试，远端完整 CI 待推送后核实。证据为本次 Git／命令回执及 [PR #64](https://github.com/Hanxx1/RuleFlow/pull/64)，最终提交与 CI 以该 PR 回执追溯。#63 保留待统一课程资料组件，不在本轮修改；不代用户合并 PR，无 APK 或设备验收。原始 Codex 会话链接／导出待保留。

#### 跨日有效期与页面恢复刷新（2026-12-01）

1. **任务信息** — C，RF-023。用户暂缓依赖公共确认的RF-014/017，要求转做其他近期优先模块。fetch后main仍为 `caff096`，从该基线建立独立工作区 `RuleFlow-RF023-validity`、分支 `fix/RF-023-validity-refresh`。本机资格面板跨日及恢复刷新切片已实现并自测，保留本地待评审；未提交、推送、创建或合并PR。RF-017工作区仅创建，未修改文件；RF-015原分支保持。
2. **技术实现** — 修改 `mobile/src/services/localMatchState.ts`，将上海日期作为响应式输入传给原matchLocal，在下一个上海午夜重新取实际日期计算；读取完成时也核当前日期，休眠后不靠逐天递增。重读前撤销旧定时器，卸载清理，跨日只重算已读数据、不额外读库。`LocalMatchPanel.vue` 在focus、pageshow、可见性恢复时重读本机资料，隐藏或读取中不重复触发，卸载移除监听。扩展 `localMatchState.test.ts` 六项及 `scripts/test-rf023-browser.cjs`。
3. **设计与关键决策** — 沿用已有上海日期口径及validUntil包含当天的规则；资料到期后从TRUE或FALSE转UNKNOWN，保留过期原因和原通知依据，不改三值引擎/资料存储。恢复前台时重读，以处理其他页面更改且本页未收到事件的情况；异步结果仍经过既有owner、generation和卸载检查。公共API、AI、数据库、B/D文件及Android配置无改动，无新增依赖。
4. **遇到的问题及解决** — 复用同lockfile依赖建立junction时，相对目标不被支持、沙箱拒绝创建，改用正常本机权限及已核实绝对目标，未改依赖声明。未建立依赖时首次npm无法找到vitest，未执行用例；就绪后新增跨日测试真实复现1失败/8通过：午夜后仍TRUE。修复后相关34项通过。首次浏览器脚本无法连接沙箱Vite而失败，停止该服务后在同一本机权限仅监听127.0.0.1:5194重跑成功，未放松断言。
5. **测试与验证** — Windows、既有Node/Vitest、bundled Playwright与Edge，合成通知/资料及隔离浏览器IndexedDB。`npm.cmd --prefix mobile test -- src/services/localMatchState.test.ts src/services/localMatching.test.ts src/components/LocalMatchPanel.test.ts` 最终34项通过；`npm.cmd --prefix mobile test` **50文件392项通过**；`npm.cmd --prefix mobile run build` vue-tsc及生产构建通过（522 modules，既有Vite CJS/大chunk提示）。设置 `PLAYWRIGHT_MODULE` 为本机bundled playwright、`RF023_TEST_BASE=http://127.0.0.1:5194` 后 `node scripts/test-rf023-browser.cjs` 通过：原保存/返回、加载/失败重试、范围/嵌套规则、owner隔离与缺依据回归，并新增focus/pageshow/visibilitychange读取无事件写入、上海午夜与晚到定时器过期、UNKNOWN事件回传；320/390/1280px无横向溢出，pageerror 0，API请求0。浏览器时间由测试时钟控制，不代表真实过夜或设备休眠实验。脚本语法、路径、292个本地文档目标、8份Demo副本、diff检查通过；未运行后端/真实模型/Android。
6. **运行证据** — 本轮命令输出、六项新增单测及扩展浏览器脚本，合成390px截图 `.runtime/rf023-browser/rf023-mobile.png` 已人工查看，未提交。无新commit/PR/APK；原始Codex会话链接或导出待用户保留，工作记录不替代原始证据。
7. **未完成与限制** — 仅修复本机资格面板日期和恢复刷新，未同步本机/服务器画像，不宣称RF-023整卡完成。后台定时器受浏览器节流，返回前台靠生命周期事件复核；未做Android原生恢复及真实账号/服务端页面联调。公共Provider/候选API与RF-016确认事务继续等待原团队确认及依赖，本轮不代建。改动留本地，提交推送需用户授权。

**提交授权补记：**用户随后明确要求“提交并推送”。本次仅提交本节涉及的资格面板、读取状态、六项单测、浏览器回归脚本和本人记录，共五个文件，推送 `fix/RF-023-validity-refresh`。生产代码未再修改，沿用本节392项测试、构建、浏览器及静态检查结果；最终提交和推送状态以Git回执为准。提供PR DES，不创建、编辑或合并PR，前述未提交状态保留为开发阶段快照。

### RF-014 续：生成适配、脱敏引用映射和本次调用上限（2026-11-29）

1. **任务信息** — C；用户要求开始下一阶段，先推进不依赖迁移的生成适配。单次禁用不可达代理fetch成功，main为 `73755e0`；新建 `feat/RF-014-model-preview-adapter`／`RuleFlow-RF014-generation`。前置 `c3135d4` 尚未合main，以等价cherry-pick `0a96b98`纳入本分支，记录自动合并且保留主线课程修复；该提交仅复用此前已授权提交的内容。本轮新适配与文档尚未提交／推送，无新PR，RF-014整卡未完成。
2. **技术实现** — 新增 `server/app/services/notice_candidate_generation.py`，`generate_candidate_preview`将局部别名、脱敏输入、事项划分JSON、服务端来源回填、逐项内容生成和既有校验／最终来源重核串联。新增 `server/tests/test_notice_candidate_generation.py` 38项测试；新增 [接入范围说明](../RF014_MODEL_PREVIEW_ADAPTER.md)。未改公共 `ai.py`、Provider、路由／OpenAPI、数据库、共享存储、UI或Android；无新依赖。completion为注入回调，未实现实际联网传输。
3. **设计与关键决策** — consent严格为True后才读来源；模型仅取局部别名和Privacy Guard处理后文字，不取正式资源身份、hash、文件名或路径。引用须同时符合脱敏输入与原始授权行，不能将遮盖占位升级为原文。第二阶段只取本候选短引，标题不作为指令／依据转发。system＋user总长度80000字符、响应120000字符、来源块400；默认最多6次completion，先校验整批内容调用计划，超限不静默截断、不返回部分结果。此次数仅本次函数调用约束，不是RF-009/010持久预算／计费或底层HTTP次数保证。课程上下文能力保持待接，资格UNKNOWN。
4. **遇到的问题及解决** — 首轮超长JSON测试参数自动成为用例ID，触发Windows临时目录路径setup错误（192 passed、2 errors）；改用简短参数ID，保留原120001字符输入和断言，复跑193项通过。补真实快照链后，合成账户 `example.invalid` 被既有邮箱校验拒绝，193 passed、1 failed；按既有测试改用 `example.com`，未修改产品邮箱规则。最初走读误用不存在的ImportBatchView路径，随后用rg定位到实际ImportSourcesView，没有修改无关页面。
5. **测试与验证** — Windows／本机权限，复用 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`：`-m pytest --rootdir=. --basetemp=C:/Windows/Temp/rf014-generation-20261129-final-b server/tests/test_notice_candidate_generation.py server/tests/test_notice_candidate_preview.py server/tests/test_notice_candidate_validation.py server/tests/test_notice_candidate_content.py server/tests/test_notice_source_snapshot.py server/tests/test_ai.py -q -p no:cacheprovider --tb=short`：**194 passed、5项既有弃用警告、6.18秒**（新增38项）。含隔离API上传合成TXT、认证reader／跨owner拒绝、模型回调期间无读事务、生成前后数据库dump完全一致。`scripts/check-api-contract.py`通过，指纹仍为 `d11b23bb0e1bfaffecffe4304651c93ef86c9b6cc756d8690ffc15f39c28d7cf`；`node scripts/check-demo.mjs` 8份副本一致。未运行完整后端、前端、真实模型或Android／真机测试，静态文档检查另补记。
   静态检查补记：`scripts/check-docs.py` 277个本地Markdown链接／图片目标通过（未检查外链）；`scripts/check-paths.py`通过；`git diff --check`及三个新增文件的`git diff --no-index --check`无空白错误，仅既有CRLF转换提示。已复核新增模块、测试及方案内容，无公共接口或共享迁移改动。
6. **运行证据** — 当前会话命令回执及新增38项合成测试；隔离临时目录在仓库外，不提交。无密钥、真实校园文件、用户资料、新适配commit或APK；原始Codex会话分享链接／导出待保留。
7. **未完成与限制** — 公共Provider、预览HTTP和页面仍未接入，具体拟改范围、URL／DTO、开发开关、错误与测试计划已整理为可评审说明，待用户协调公共范围，不等待每位成员单独回复。正则脱敏不保证完整匿名化；课程能力识别依赖模型标记，不能证明语义正确。实际传输需控制底层重试／总时限、token与响应字节；本模块不做持久调用回执／预算、候选存储或确认。真实模型集成环境按用户统一安排后对接，不据合成测试认定识别效果。

提交授权补记：用户随后明确要求“提交并推送”。本次仅提交生成适配模块、38项测试、接入范围说明及本人记录四个文件，推送 `feat/RF-014-model-preview-adapter`；分支包含此前协调切片的等价提交 `0a96b98`，评审时须先合协调切片或明确合并范围。上方未提交状态保留为开发阶段快照，最终提交和远端状态以Git回执为准。生产代码未再调整，沿用194项相关回归和已有静态／契约检查结果；提供PR DES，不创建或合并PR，本次提交授权不代表公共接口方案已获团队确认。

#### #59 复核修复：完整来源脱敏与前置协调同步（2026-11-29）

1. **任务信息** — C，RF-014，依据用户对 #59 / `795e11b` 的暂缓合并结论修复两项阻塞及超长整数解析问题。复用干净的 `feat/RF-014-model-preview-adapter` 工作区；本次改动尚未提交、推送或合并，最新本地提交仍为 `795e11b`。默认 fetch 代理不可达、禁代理沙箱 fetch 亦失败；以本机权限禁代理 fetch 成功，核实 `origin/main=020e8ea`、#58 分支 `origin/feat/RF-014-preview-coordination=e668aad`。
2. **技术实现** — `notice_candidate_generation.py` 新增 `_private_rows`：按快照正文规则拼接同一来源全部有序行，统一检测隐私，将原始码点区间与各行相交后逐段遮盖，保留行别名和原始引用。映射单位、边界、顺序或原文不符时返回 `CANDIDATE_PRIVACY_REVIEW_REQUIRED`，不调用生成回调。仅在适配器解析边界将 `ValueError` 转为 `CANDIDATE_OUTPUT_INVALID`。从已存在的 #58 修复提交 `e668aad` 同步协调模块和测试两个文件，内容回调只取独立 `ContentCandidate` 元数据和核验短引。更新接入说明；无公共 AI、Provider、路由、数据库或 Android 改动。
3. **设计与关键决策** — 检测使用同一来源的完整正文，映射使用脱敏前原始码点，避免替换长度变化影响后续引用。跨行隐私在相交的每行均使用遮盖文本；普通行原文、line_id 和来源回填保持有效。#58 既有修复先核实再同步，不恢复完整候选回调，不混入其他业务功能。
4. **遇到的问题及解决** — 首次 pytest 因 `.runtime` 父目录不存在产生 202 项 setup errors；创建忽略的本地运行目录后，以本机权限和独立临时数据库复跑通过，未删除或跳过断言。GitHub 只读 API 查询 #59 / check-runs 遭未认证请求限流，未能独立取得最新 CI 状态；本机无 gh 命令。
5. **测试与验证** — Windows，`../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest --rootdir=. --basetemp=.runtime/review59-tests-final server/tests/test_notice_candidate_generation.py server/tests/test_notice_candidate_preview.py server/tests/test_notice_candidate_validation.py server/tests/test_notice_candidate_content.py server/tests/test_notice_source_snapshot.py server/tests/test_ai.py -q -p no:cacheprovider --tb=short`：**202 passed，5 项既有弃用警告，6.31 秒**。包含生成适配 44 项、协调 28 项及其他相关回归；本次新增分行姓名／CRLF／空行三项、不可映射拦截一项、两阶段超长整数两项；同步 #58 两项全参数序列化回归。姓名测试检查回调实际 user 请求无合成姓名，并确认普通行的原始引用及第二阶段短引。OpenAPI 契约检查通过，指纹仍为 `d11b23bb0e1bfaffecffe4304651c93ef86c9b6cc756d8690ffc15f39c28d7cf`；Markdown 277 个本地目标及 `git diff --check` 通过。
6. **运行证据** — 当前会话命令回执、上述合成测试及本地差异；#58 参考提交 `e668aad`，#59 基线 `795e11b`。所有生成均为测试回调，未向外部模型发送资料。临时数据在忽略的 `.runtime/review59-tests-final`；原始 Codex 会话分享或导出待用户保留。
7. **未完成与限制** — 待用户确认提交范围后提交推送，并在新提交上获取 CI 及增量复核；不能把用户报告的旧提交 CI 通过视作本次修复 CI 通过。保持 #58 先评审合入、#59 后合入的依赖顺序；本次同步文件不代表 #58 获准合并。未跑完整后端、前端或真机，无 APK；真实 Provider、候选存储及确认执行未接入。既有正则隐私识别能力限制继续适用，无新增公共接口待确认。

提交授权补记：用户随后明确要求“提交并推送”。本次提交范围为上述生成适配、协调模块、两层测试、接入说明及本人记录共六个文件，沿 `feat/RF-014-model-preview-adapter` 推送；最终 commit、推送及新提交 CI 状态以本次会话实际回执为准。业务代码未再调整，沿用本节 202 项回归和契约／静态检查结果，提供修复 PR DES；不创建或合并 PR。前述未提交状态保留为修复阶段快照。

#### #59 同步 main 与记录冲突修复（2026-11-30）

同步 origin/main=ea07cb6，仅 C_notice_case.md 出现内容冲突；同时保留 #58 内容回调隔离及 #59 完整来源脱敏两轮七项记录与提交授权补记，无业务代码冲突或额外业务改动。Windows 既有 c-venv：沙箱 pytest 无进展并中断；本机权限运行相同六个相关测试文件（--basetemp=.runtime/sync59-tests-local），202 passed、5 项既有警告、7.80 秒；文档 277 个本地目标、路径及 diff 检查通过。新提交远端 CI 待推送后核实；未运行真实模型、前端或真机，无 APK。用户已授权本次同步及提交推送，保留原始 Codex 会话链接或导出；不代用户合并。

### RF-014 续：内部生成协调与来源重核（2026-11-29）

1. **任务信息** — 成员 C（本次用户明确确认）；用户要求共享迁移／公共接口由其协调，独立核心能力继续推进。基于本地 main `e2cd59d` 新建独立工作区 `RuleFlow-RF014-coordination`、分支 `feat/RF-014-preview-coordination`；本轮 fetch 因 127.0.0.1 代理不可达失败，未验证最新远端。本轮为内部协调切片，未提交、推送或创建 PR，RF-014 整卡未完成。
2. **技术实现** — 新增 `server/app/services/notice_candidate_preview.py`，`coordinate_candidate_preview` 将所选授权快照、候选生成回调、既有结构／引用校验、逐候选内容生成及校验串联，返回冻结结果元组。新增 `server/tests/test_notice_candidate_preview.py` 26 项测试。未修改公共 Provider、路由、DTO、数据库、共享存储、前端或 Android，无新依赖；内部回调不是实际模型适配器。
3. **设计与关键决策** — 快照 reader 必须绑定认证 owner／批次／预期 revision 并在生成前释放读事务；生成只收到所选来源的独立副本，校验使用未交给回调的快照。最终重读完整批次快照，比对正文、行、hash、Document 版本、父关系及原件状态，不只比较批次 revision；任一内容失败或来源变化不返回部分结果。空结果亦重核；无自动重试，资格保持 UNKNOWN，课程候选暂不开放。新模块不授予远程发送权限，Privacy Guard、同意、预算和真实 Provider 接入留公共增量。
4. **遇到的问题及解决** — 首轮沙箱 pytest 持续无输出，已中断，未计通过；改用本机权限及仓库外隔离临时目录运行成功。沙箱 CIM 进程查询不可用，未更改系统设置，使用原测试会话中断。fetch 失败后保留明确本地基线，不声称远端已同步。
5. **测试与验证** — Windows，复用 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`，本机权限执行 `-m pytest --rootdir=. --basetemp=C:/Windows/Temp/rf014-coordination-20261129-a server/tests/test_notice_candidate_preview.py server/tests/test_notice_candidate_validation.py server/tests/test_notice_candidate_content.py server/tests/test_notice_source_snapshot.py server/tests/test_ai.py -q -p no:cacheprovider --tb=short`：**156 passed，5 项既有弃用警告，6.32 秒**，其中新增 26 项。含真实 API 上传合成 TXT、绑定认证 reader、跨 owner 拒绝、回调时无读事务及协调前后数据库 dump 一致。`scripts/check-api-contract.py` 通过，指纹仍为 `d11b23bb0e1bfaffecffe4304651c93ef86c9b6cc756d8690ffc15f39c28d7cf`。未运行完整后端、前端、真实模型或真机验收。
   静态检查补记：`scripts/check-docs.py` 274 个本地 Markdown 链接／图片目标通过，未检查外链。`git diff --check` 及两个新增文件的 `git diff --no-index --check` 无空白错误，仅既有 CRLF 提示；已阅读新增模块及测试差异。
6. **运行证据** — 本工作区新增模块和测试，以及当前 Codex 会话命令回执；全部输入为合成数据，无真实资料、密钥或 APK。原始 Codex 会话分享链接／导出待保留，无新 commit／PR。
7. **未完成与限制** — 未接正式入口、实际模型或页面，不能称正式多事项识别已可用；未实现调用预算／回执、候选持久化、确认事务、课程混合执行。来源 reader 的授权由调用方保障，最终重核不提供执行许可，后续确认仍需独立重核。共享迁移和公共接口由用户协调；真实模型 API 集成测试环境由用户统一准备，未将其作为本轮独立开发前置。

提交授权补记：用户随后明确要求“提交并推送”。本轮仅提交内部协调模块、新增26项测试及本人记录三个文件，沿 `feat/RF-014-preview-coordination` 推送；上方未提交状态保留为开发阶段快照，最终提交与远端状态以 Git 回执为准。生产代码未再调整，沿用156项相关回归及契约检查结果；同时提供 PR DES，不创建或合并 PR。

#### #58 复核修复：内容回调参数隔离（2026-11-29）

1. **任务信息** — C，RF-014，在现有独立工作区及 `feat/RF-014-preview-coordination` 分支处理用户对 `c3135d4` / #58 的复核反馈。开工工作区干净；`git fetch origin` 因本机 127.0.0.1 代理不可达失败，未核实最新远端。本次修复保留本地，未提交、推送或合并。
2. **技术实现** — `server/app/services/notice_candidate_preview.py` 新增冻结的 `ContentCandidate`，仅含 candidate_id、kind、title、course_id；内容回调第一个参数改为此独立对象，第二个参数继续为已核验的 `ContentSource` 短引。完整 `CandidatePreview` 留在协调器内用于内容及日期边界校验，返回模型未变。`server/tests/test_notice_candidate_preview.py` 新增文档行、legacy_text 两项参数化回归，对全部回调参数作 asdict/JSON 序列化，检查短引外合成标记不存在，并检查内部完整原文仍保留。
3. **设计与关键决策** — 按用户建议显式列出回调可见字段并构造新对象，不通过 repr=False 隐藏字段，不把完整候选或其嵌套引用交给内容回调。本次仅内部测试接缝调整，不修改公共 DTO、数据库、公共 AI 服务或真实传输。
4. **遇到的问题及解决** — 原实现的 `_source_texts` 虽不显示在 repr 中，仍进入 dataclasses.asdict。初次测试因临时目录父目录缺失报错，创建后沙箱运行无进度，已中止并以本机权限运行。初版测试序列化遇 Pydantic `_SourceRef` 不支持 JSON，补 model_dump 序列化后，两项用例在原业务实现上均因 PRIVATE OUTSIDE QUOTE 被读到而失败；再实施隔离修复。
5. **测试与验证** — Windows，复用 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`。修复前以 `-m pytest --rootdir=. --basetemp=.runtime/quote-regression-before-final server/tests/test_notice_candidate_preview.py -k all_content_callback_arguments -q -p no:cacheprovider --tb=short` 得到 **2 failed**，失败点均为短引外标记断言。修复后以 `-m pytest --rootdir=. --basetemp=.runtime/quote-regression-after server/tests/test_notice_candidate_preview.py server/tests/test_notice_candidate_validation.py server/tests/test_notice_candidate_content.py server/tests/test_notice_source_snapshot.py server/tests/test_ai.py -q -p no:cacheprovider --tb=short` 得到 **158 passed，5 项既有弃用警告，5.45 秒**。`scripts/check-api-contract.py` 通过，指纹仍为 `d11b23bb0e1bfaffecffe4304651c93ef86c9b6cc756d8690ffc15f39c28d7cf`；`git diff --check` 通过。
6. **运行证据** — 本次会话实际命令输出、上述回归源码和本地 diff；基线 `c3135d4`。使用 PUBLIC QUOTE / PRIVATE OUTSIDE QUOTE 合成文本，未接真实模型，未对外发送原文。原始 Codex 会话分享或导出待用户保留。
7. **未完成与限制** — 未验证最新远端、完整后端、前端或真机；没有 APK 产物。正式 Provider、候选存储和确认执行等原有限制继续适用。本次隔离针对内容回调，划分回调仍按原职责读取所选来源；模型生成的候选标题本身不构成脱敏保证。后续适配器若依赖第一个参数的完整 CandidatePreview，需要改用新参数，不能恢复传递原文；公共协议无新增待签认项。

提交授权补记：用户随后明确要求“提交并推送本次修复”。本次提交范围为上述内部协调模块、两项回归和本人记录三个文件，沿原任务分支推送；最终 commit 和推送状态以 Git 回执为准。代码未再调整，沿用本节 158 项相关回归及契约检查结果，提供修复 DES，不创建或合并 PR。

#### 2026-12-09｜C04 事项详情冻结方案本地实施与自测（RF-019～024，公共证据项待协调）

1. **任务信息** — C；用户已明确授权接收四份 C04 v1.0 冻结文档并实施、自测，不授权提交、推送、创建/合并 PR 或发布。从 fetch 后 main `a399f8c731209bd65fa9f2e33debdd7e4ccbb96c` 新建独立分支 `feat/C04-case-detail-ux`。本轮 HEAD 仍为该基线，修改未提交；无本轮 commit/PR。C01 #99、C02 #100、C03 #107、B03 #103 尚在途，不混入其实现。原个人工作区的计划文档修改保留。
2. **技术实现** — 仅 C04 业务范围：`AnalysisResultView.vue` 统一事项详情标题、独立解析锚点、路由/owner 代次与普通刷新保留；`LocalMatchPanel.vue` 三态局部文案、原序条件/统计、可控展开及已确认资料；`AnalysisReviewPanel.vue` 截止未选、依赖阻止、历史取消影响、逐项日期与摘要、主动授权、未知先回读 revision/decision；`AttachmentPanel.vue` 明细默认与上传授权互斥、parsed/failed 后读取 Review、未知不重传；`AnalysisHistoryPanel.vue` 历史/来源分开读取、无预选单来源、准确识别 completed/cancelled/failed/busy/来源失效与未知；材料要求常显、关联文件不推导满足，正式 Task 只读且显示真实状态。新增 C 私有 `features/cases/c04Operations.ts` 会话/owner/事项锁；编辑消费者补 owner 切换隔离。相关状态测试新增29项，保留并更新4项既有布局断言。公共 Evidence、后端、迁移、契约、B/D/C06、全局路由/样式等无修改；无新增依赖。
3. **设计与关键决策** — 按四份 v1.0 冻结文档实施，不重开设计。普通成功回读保持原条件展开与阅读位置；提交错误定位当前区域并保留输入，初始加载错误不强制抢焦点；真实版本变化才要求重新核对。未知确认只在同 revision/决策比对后说明实际结果；来源最新 progress 不作为本次重分析回执。未核实锁只保存在当前运行会话内，不是持久化操作账本，不声称解决刷新后的独立回执缺口。公共 Evidence 多证据/定位/焦点工作缺 A 的唯一实施者确认，先不改；材料库返回需 B/C、计划目标未载入回退需 D 联验。
4. **遇到的问题及解决** — 新测试首轮发现锁未含 owner，修复为 session＋owner＋case 后通过。真实事项编辑使后端 Review revision 失效，发现旧候选重读后 saving 可能残留，补版本重读和释放并新增回归。首次截图进程启动失败；后续本机浏览器正常采集。旧布局测试假设立即已加载，改显式已加载 SSR 夹具，未删除业务断言；真实异步进入另由浏览器验证。开发热更新时测试动态导入可能得到第二个 router，改用已挂载 App 的实际 router 后真实链路通过；未修改公共 App。测试资料夹具按实际 revision 保存，保留并发校验。初始本机 CORS/进程网络环境未一致导致连接或登录失败，最终隔离配置显式仅允许测试前端来源。
5. **测试与验证** — 最终 `npm.cmd --prefix mobile test -- --minWorkers=1 --maxWorkers=2`：67文件、645项通过。`npm.cmd --prefix mobile run build`：类型检查及576模块生产构建通过，保留 Vite CJS/大 chunk 提示。既有后端9文件（Review API/service/deadline evidence、attachment requirements/upload、analysis retry、case task writes、D handoff、Task Vault）隔离 pytest：42 passed、6条既有弃用警告，未改后端。真实本地 FastAPI＋Edge/390×844 合成账户：公开 text 导入（local模式）→Case→核对→3个正式 Task 回读；事项取消零 PATCH、保存回读；普通顶部/同组件分析锚点；parsed/failed 合成附件均回读 needs_confirmation；来源重分析 completed 后仍需确认；可载入目标的计划 query 与实际事项一致；匿名401/另一owner404（Case/resources/review）。320/390/430×844长标题/表单/末项无页面横溢，pageerror 0。组件浏览器使用合成规则和真实 IndexedDB，单列 T/V：FALSE＋UNKNOWN、TRUE新上下文收起、action_trigger排除、用户展开保持。精确 main archive 与本轮同 Demo 前后图单列 D；不替代正式业务。文档416目标、路径、8份Demo副本、diff检查通过。无独立lint脚本；Android/键盘/安全区未执行，无APK。
6. **运行证据** — 仓库外包 `C04-v1.0-implementation-evidence`：实际日志、脱敏 API 操作及回读 `live-observations.json`、截图与索引、精确源码快照/逐文件哈希、实际diff、A01—A30本地矩阵及公共协调提案。四份冻结文档另存仓库外 `C04-v1.0-design-handoff`，逐份SHA256与用户提供值一致。运行前后端绑定本轮工作树；基线截图绑定 main精确archive；生产build另有id，截图使用开发服务不冒称来自生产包。原始Codex/GPT会话分享或导出引用待用户保留，本记录不能替代。最终main通过GitHub连接器再次核实仍为a399f8c；末次shell ls-remote连接失败如实保留，不称该命令成功。
7. **未完成与限制** — C04整体未独立验收，未提交推送。D03公共Evidence多引用切换、真实坐标/失败降级及资格入口整合待A协调唯一实施者，当前保持既有单证据入口；不能以算法单测代替原件。B材料库非空关联/返回真实链、D目标未载入/超首批列表的回退、C03正式非空回执链、所有状态的真实业务/设备证据尚不齐。未知重分析/附件缺独立回执，不自动重发，运行会话锁不能声称持久恢复。详细未跑与受阻按A01—A30矩阵登记，已通过测试数不是验收项目数。保留B05退役范围，无恢复脱敏实现。


**2026-12-09 C04 独立审批不通过后的五项修复补记（待独立复验）**

1. **任务信息** — C；收到独立“不通过”结论：确认状态失真、未知确认恢复丢选择/锁定、附件共用展开框、Task状态标签受旧序号宽度限制、未知/busy后无手动进度查询。本轮沿 `feat/C04-case-detail-ux` 修复，不重开冻结设计，不提交/推送/合并。原主记录中的645项为初次自测快照，不能替代本次独立问题及复验。
2. **技术实现** — `AnalysisResultView.vue` 为附件/重分析变更增加显式 `reviewRefresh`，不依赖事项updated_at，并用独立Task状态容器避开旧24px规则；`AnalysisReviewPanel.vue` 消费刷新信号（提交中延后读取、不丢信号），撤下读取中/失败时旧确认结论；保留完整决策与未选项日期草稿，自动/手动GET共用revision/decision恢复，同版本仍待确认时保留原输入并撤销授权后解锁。`c04Operations.ts` 的内存上下文按session/owner/case保留待核实选择或来源，跨本页卸载可恢复、不落盘；`AttachmentPanel.vue` 每条附件独立details，缺失/失败默认展开、已取得默认收起，手动选择互不影响。`AnalysisHistoryPanel.vue` 保留原来源并增加“再次查询进度”，重复GET不POST、不因最新completed解除未知锁。新增 `C04ReviewFixes.test.ts` 10项；原 `C04State.test.ts` 29项仅同步busy提示的既有断言语义，未删或跳过断言。
3. **设计与关键决策** — Case时间戳不是Review版本，故由业务事件明确触发Review回读；成功POST同时发布真实state。未知恢复既比较原提交决策，也保留未提交的界面草稿，两者分别用于幂等核对和输入保全。来源最新progress仍不是本次请求回执，人工查询只读且保持禁止重发；没有新增后端协议、持久journal、公共组件或跨模块写入。历史成功提示在新读取时撤下，避免与新失效结论并存。
4. **遇到的问题及解决** — 自建4项复现修复前全部失败；首轮遗漏未选行动的日期草稿，补完整表单快照。额外并发回归复现提交中刷新信号丢失，补延后读取后通过。构建发现ReviewSelection可选taskDeadlines类型不兼容，调整决策比较的类型与空对象处理后通过。浏览器首次精确文本选择器将错误按钮文字算入，改定位alert；另一个样本原只有一条附件引用，按真实解析规则改为两条合法合成引用并用真实上传得到obtained/failed，未伪造业务返回。旧端口占用，保留原实例，新测试改用5217/8217。
5. **测试与验证** — 实际四项复现：修复前4 failed；最终原29＋新增10共39 passed。完整前端 `npm.cmd --prefix mobile test -- --minWorkers=1 --maxWorkers=2`：68文件/655项通过；类型兼容修正后再跑39项通过。`npm.cmd --prefix mobile run build` 最终类型/生产构建通过（既有CJS/大chunk提示保留）。真实隔离FastAPI＋Edge：parsed/failed附件与来源重分析后，逐次核实Case.updated_at未变、服务端needs_confirmation和页面均刷新；真实两项附件可独立展开。T/V故障注入：确认POST与自动GET中断后，人工GET真实服务保留行动/日期/覆盖、清consent并解锁，未自动再POST；未知/busy来源重复查询均2次GET、仅1次POST且保持锁。明确合成任务夹具T/V：320/390/430×844四种状态宽46px、与标题间隔9px，无横溢/重叠。最终浏览器10条检查、pageerror0、20张新图。本轮未重跑后端42项、未测Android，无APK；不沿用旧测试冒充本轮执行。
6. **运行证据** — 仓库外 `C04-review-fixes-evidence`：red/extra-red/targeted/unit/build原始日志、browser-observations与20张有效截图、before/after源码、增量diff、逐文件SHA256和环境绑定说明；对应ZIP单独交付，未覆盖初次证据包。浏览器故障和排版夹具明确标T/V，真实普通来源/上传回读标R/V。原始Codex会话分享或导出待用户保留。
7. **未完成与限制** — 五项仅本地修复复验通过，独立“不通过”结论仍待原验收方复验更新；不自称独立验收通过。D03公共Evidence及A/B/D联验、C03正式非空回执链和Android缺口继续保留，未扩大修改。内存未知恢复不保证完全重载/进程重启后的持久恢复；最新来源progress仍不构成本次回执。未提交推送、未创建或合并PR、未发布。


**C04 提交推送授权补记（2026-12-09）：** 用户在五项本地修复结果交付后明确要求“提交并推送”。本轮授权覆盖当前C04完整实现及修复，共13文件，沿 `feat/C04-case-detail-ux`；不创建/合并PR、不发布，不改变独立审批与公共协调状态。提交前重新fetch成功，main仍为 `a399f8c731209bd65fa9f2e33debdd7e4ccbb96c`；全部13文件逐份SHA256与已有测试快照一致，随后只追加本条授权记录，不重复无变化的功能测试。实际655项完整前端、39项定向、生产构建及浏览器证据沿上文；提交前复核文档/路径/Demo及暂存diff。以上“未提交/未推送”为相应阶段记录，最终提交与远端状态以本轮Git回执及仓库外DES为准。原独立“不通过”仍待原验收方复验，D03与其他联验缺口保持。


### 2026-12-10 续：#109 首轮独立评审增量修复

1. **任务信息** — C；用户明确要求完成C的在途PR评审修复并直接更新原PR；沿 `feat/C04-case-detail-ux` 提交推送，未合并或发布。当前本地定向验证通过，最终Head及CI以本轮Git/Actions回执为准。
2. **技术实现** — AnalysisHistoryPanel.vue、AnalysisResultView.vue、C04State.test.ts、新增 C04Review.regression.test.ts、testSupport/mountedPage.ts 及本记录；共享Store和Workspace不改。
3. **设计与关键决策** — 来源进度查询返回completed时触发既有changed事件，父页显式增加reviewRefresh并回读事项/资源；仍保留未知操作锁和“最新进度不是本次操作回执”提示，不重发。初始读取复用原Store的事项/资源隔离；只有已成功取得当前事项和资源之后的本机资格失败由本页局部隔离，资格UNKNOWN且移除旧local_evaluation，详情继续可见；独立LocalMatchPanel继续展示资料读取失败与重试。
4. **遇到的问题及解决** — 新增宿主补齐客户端模板/异步调度后通过；原processing测试的受控progress返回completed，原预期“不发changed”与本轮需求冲突，改为断言completed进度刷新且unknown锁不解除，未删除状态断言。
5. **测试与验证** — npm test -- src/components/C04State.test.ts src/components/C04ReviewFixes.test.ts src/features/cases/C04Review.regression.test.ts src/features/cases/selectionRelevance.test.ts src/services/localMatchState.test.ts：5文件62 passed；包括两项真实挂载页面/Review子组件回归，验证updated_at不变时completed回读needs_confirmation、保持锁/一次POST，以及Workspace拒绝时事项、材料、正式Task仍可见且无旧TRUE。npm run build 类型/生产构建通过，576 modules；保留既有CJS/大chunk、测试目标路由提示。
6. **运行证据** — 原PR #109及其评审评论、本次命令回执和新增回归源码；新提交、远端CI和修复回复由原PR追溯。原始Codex会话分享/导出待成员保留，无APK。
7. **未完成与限制** — 未重复完整页面/后端验收或 Android；原D03公共Evidence、跨成员业务联验及持久恢复限制保持。

### 2026-12-19 续记｜#109 增量修复

1. 任务信息：C，`feat/C04-case-detail-ux`，#109 本地定向回归通过，待增量复审。
2. 技术实现：`AnalysisResultView.vue` 与 `C04Review.regression.test.ts`。在异常路径写共享状态前检查页面请求代次。
3. 设计与关键决策：仅修改页面，保留当前请求失败时的降级。
4. 问题及解决：离页后旧请求失败会清空新页面结果，现直接丢弃过期失败。
5. 测试与验证：Windows、Node 24.20，`npm.cmd --prefix mobile test -- C04Review.regression.test.ts -t "ignores a late profile"`，修复前复现，修复后 1 条通过。同一事项离页重进，旧读取失败后仍保留 TRUE 和原评价对象。
6. 运行证据：本分支上述测试和本次 Codex 会话输出，远端 CI 以新 Head 的 Actions 记录为准。
7. 未完成与限制：仅验证本次评审场景，未做 Android 真机验收，未合入主线。

## RF-014｜多候选输出校验内部实验（2026-11-28）

### 1. 任务信息

C；用户在下一阶段建议后明确“继续”。本轮完成不落库的校验与合成回归切片，供后续公共协议评审；不是正式多事项识别、存储或执行功能。分支 `feat/RF-014-candidate-validation`，独立工作区 `RuleFlow-RF014-candidates`，fetch 后基线 `origin/main` 为 `bbeb9a4`。上一轮正文修复 `9031dea` 仍在独立远端分支，不作为已合入依赖。用户随后明确授权提交并推送本轮 6 个文件；对应 commit 由本节 Git 历史追溯，推送结果以本次会话实际回执为准，未创建 PR。

### 2. 技术实现

新增 `server/app/services/notice_candidate_validation.py`：纯函数 `validate_candidate_output` 与 Fake Provider 接缝 `preview_candidate_output`，严格内部工作模型和只读预览。逐项验证批次、source_id／hash、Document 版本／行、精确短引、显式课程归属、重复及数量／长度边界；模型资格或正式对象字段拒绝，输出 UNKNOWN 并保留核对原因。已知不可用或超时异常转为固定内容无关错误，无 Demo 回退。

新增 `server/tests/test_notice_candidate_validation.py` 43 项用例及 `evidence/C_20261128/rf014_preview_samples.json` 两门同名不同学期课程＋普通事务的合成样例；新增 [校验准备说明](../RF014_CANDIDATE_VALIDATION_PREPARATION.md)，更新 RF-002 入口和本记录。没有路由或现有业务调用新模块；未改公共 Provider、AIAnalysis、API／OpenAPI、数据库、存储、UI、B/D 文件或 Android，无新依赖。

### 3. 设计与关键决策

先复用 `read_source_snapshot` 输出，不建立第二套来源服务或 Evidence。调用方须以认证身份取得真实快照和该身份可用课程集合，纯校验不承担资源授权；未将模型／客户端快照视为凭据。批次 revision 不足以覆盖同版本来源变化，因此保留逐来源 hash、Document 版本及行检查。缺原件但历史行仍在时明确待核对，旧文本不编造行定位；同标题不合并跨学期课程。

结果只表示结构及引用可定位，不证明语义、资格或执行许可；所有候选保持 UNKNOWN 和用户核对要求。接口字段、kind 和本地错误码都是内部评审工作模型，不直接升级为正式 DTO；规则、行动、日期和材料内容验证留后续，避免提前复制既有 Rule／Review 能力。

### 4. 遇到的问题及解决

沙箱 fetch 无法联网，正常本机权限只对已知工作区执行 fetch 成功，未更改全局 Git 配置。首轮测试指定 `.runtime/pytest-rf014-first`，但父 `.runtime` 尚不存在，39 项均为 setup error，未执行产品断言；创建父目录后换新的独立 basetemp 复跑，39 项通过。随后补来源替换、重复身份及长度用例，最终 43 项含在 95 项相关回归中全部通过。未通过删断言、放宽校验或跳过测试取绿灯。

### 5. 测试与验证

Windows，复用 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`，从本次工作区执行：

- `-m pytest --rootdir=. --basetemp=.runtime/pytest-rf014-second server/tests/test_notice_candidate_validation.py -q -p no:cacheprovider --tb=short`：初版 **39 passed，5 项既有弃用警告，2.01 秒**。
- `-m pytest --rootdir=. --basetemp=.runtime/pytest-rf014-related server/tests/test_notice_candidate_validation.py server/tests/test_ai.py server/tests/test_notice_source_snapshot.py server/tests/test_form_context.py server/tests/test_notice_migration_baseline.py -q -p no:cacheprovider --tb=short`：最终 **95 passed，5 项既有弃用警告，11.42 秒**，含新增 43 项。真实快照用例通过现有 API 上传合成 TXT，跨 owner 读取被拒，校验前后数据库 dump 一致，未创建候选、Case／Evidence／Task。
- `scripts/check-api-contract.py`：通过，指纹仍为 `d11b23bb0e1bfaffecffe4304651c93ef86c9b6cc756d8690ffc15f39c28d7cf`；`scripts/check-docs.py`：271 个本地链接目标通过；`scripts/check-paths.py`、`node scripts/check-demo.mjs`（8 份副本）及 `git diff --check` 均通过。
- 未运行完整后端、前端构建、真实模型／外部资源、B 工作区或 Android。Fake Provider 成功／空输出／失败测试不等于真实识别效果或 RF-009/010 完成。

2026-11-28 联调节点复核：单次禁用不可达代理 fetch 成功，`origin/main` 仍为 `bbeb9a4`；本分支 `350d00c` 与远端一致且工作区原本干净，未进入 main。正常本机权限复跑上述五个测试文件，使用 `--basetemp=.runtime/pytest-status-retry-20261128`，**95 passed，5 warnings，9.78 秒**。此前沙箱运行持续无输出，已中止，不计通过。本次只复验内部实验及来源兼容，不代表真实 Provider、候选存储或确认链可联调；本补记保留本地，未提交或推送。

### 6. 运行证据

样例 JSON 与新增测试在本分支实际存在，全部为合成文本及占位 ID；测试输出在当前 Codex 会话，未另存日志或真实通知／个人数据。`.runtime/pytest-rf014-*` 是本次忽略的隔离测试输出，不作为正式业务备份。原始 Codex 会话分享链接或导出待保留；无本轮 APK。

### 7. 未完成与限制

模块未接公开路由、Provider 或页面；没有真实多事项识别、行动／日期／材料／规则内容校验、预算／幂等、存储或执行。内部模型不代表正式契约获批。B/D 需回核来源与归属语义，A/B 协调正式协议；RF-015／016 的 DDL、版本和确认事务继续按唯一决策表确认，CM-007 不消费本模型执行正式写入。快照授权和新鲜度由调用方保障，当前校验不能独立防止传入伪造快照或保证返回后来源不变。

### 2026-11-28 续：规则、材料、行动与日期内容校验

1. **任务信息** — C，RF-014。用户在远端同步与下一阶段建议后明确“开始”。继续使用 `feat/RF-014-candidate-validation` / `350d00c`，fetch 后 `origin/main` 仍为 `bbeb9a4`；原有两行复测记录保留。完成内部内容校验切片，未获新的公共 DTO／Provider／存储实施确认，未将通用开工指令代记为团队签认。本轮尚未提交、推送或创建 PR，RF-014 整卡未完成。
2. **技术实现** — 新增 `server/app/services/notice_candidate_content.py` 及 `server/tests/test_notice_candidate_content.py`，更新原校验准备说明和本条记录。`candidate_content_sources` 建立仅限当前候选短引的本地校验别名及原引用索引；`validate_candidate_content` 复用 `AIAnalysis`、既有规则／引用／语义检查及 `extract_dates`，返回不可修改的内容／日期 JSON 快照。未改公共 AI、路由、数据库、存储、B/D 文件、前端或 Android，无新依赖。
3. **设计与关键决策** — 每个候选只消费自己的已核验短引，防止同源不同事项串用依据；本地别名不注册正式 Evidence，不允许用于执行。规则叶节点需引用，AST 有深度／节点预算；模型截止值拒绝，程序日期保持待核对、不自动绑定 Task，时长保留确认提示。资格保持 UNKNOWN，不读画像、不计算通过结论；引用有效不能证明标题或事项划分语义正确。正式模型和附件适用范围保留待评审。
4. **遇到的问题及解决** — Git 报工作区归属不一致，用单次 `-c safe.directory=<当前已知工作区>` 操作，未改全局配置。首次沙箱 fetch 代理不可达，正常本机权限 fetch 成功。首次沙箱 pytest 无输出，已中止，未计通过；正常本机权限隔离目录重跑成功。复查发现 AST 操作符／字段若为列表或对象，既有校验器可能抛类型异常，本模块提前拒绝并补 3 项安全错误用例；未改既有公共校验器。
5. **测试与验证** — Windows，复用 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`。首次定向 `-m pytest --rootdir=. --basetemp=.runtime/pytest-rf014-content-retry server/tests/test_notice_candidate_content.py -q -p no:cacheprovider --tb=short`：45 passed、5 warnings、1.18 秒。补真实快照／失效原件／跨候选日期后相关回归157项通过；补畸形AST后最终使用 `--basetemp=.runtime/pytest-rf014-content-final`，测试文件为 `test_notice_candidate_content.py`、`test_notice_candidate_validation.py`、`test_ai.py`、`test_date_candidates.py`、`test_action_candidates.py`、`test_notice_source_snapshot.py`、`test_form_context.py`、`test_notice_migration_baseline.py`（均位于server/tests），参数 `-q -p no:cacheprovider --tb=short --disable-warnings`：**160 passed、5 项既有弃用警告、8.45 秒**，其中新增51项。真实API仅上传合成TXT，在既有授权快照链读取；校验前后数据库dump相同。未执行完整后端、前端构建、真实模型、Office或Android／真机测试；静态及契约检查结果见后续补记。

   静态检查补记：`scripts/check-api-contract.py` 通过，OpenAPI 指纹仍为 `d11b23bb0e1bfaffecffe4304651c93ef86c9b6cc756d8690ffc15f39c28d7cf`；`node scripts/check-demo.mjs` 8份副本一致。文档／路径检查首次因脚本的 Git 子进程触发归属校验而失败；仅当前进程通过 `GIT_CONFIG_COUNT/KEY_0/VALUE_0` 信任已知工作区后重跑，`scripts/check-docs.py` **273个本地链接目标通过**（外链未检）、`scripts/check-paths.py` 通过；未修改全局Git配置。已阅读实际文档diff与新增模块，`git diff --check` 和两个新增文件的 `git diff --no-index --check` 无空白错误（no-index因存在新文件差异返回1），仅有既有CRLF转换提示。

6. **运行证据** — 本会话命令回执与新增51项测试；隔离输出 `.runtime/pytest-rf014-content-*` 忽略、不提交。无真实账户资料、校方附件、密钥、新commit／PR或APK。原始Codex会话分享链接或导出待成员保留。
7. **未完成与限制** — 当前仅内部纯校验，未接真实多事项生成或页面；完整语义、附件适用范围、预算／幂等、候选存储和确认执行未实现。调用方仍负责来源授权、新鲜度及执行前重核；课程集合亦不得由模型授权。B/D需回核输出消费，A/B协调正式协议及Provider接入范围，RF-015与D迁移顺序按唯一决策表确认后实施。工作保留本地等待评审及提交授权，不自动创建PR或合并。

提交授权补记：用户随后明确要求“提交并推送”。本轮提交内容校验模块、51项测试、原准备说明和本人记录，共4个文件，包含此前已保留的两行复测记录；沿 `feat/RF-014-candidate-validation` 推送。前述未提交状态保留为开发阶段快照，最终commit和推送结果以Git回执为准。提供覆盖本分支最终差异的PR DES，不创建PR或合并；生产代码未再调整，沿用本节160项相关回归结果，不重复执行产品测试。

### 2026-11-28 续：PR #52 日期短引及规则叶节点复核

1. **任务信息** — C，RF-014，在 `feat/RF-014-candidate-validation` 上处理 #52 的两条评审反馈，待复核。
2. **技术实现** — 内部预览保留已核验来源行供日期边界比对。日期被截断时清空具体值并标记 `truncated_date_quote`。规则叶节点用自身声明的短引重跑既有语义校验。
3. **设计与关键决策** — 日期与规则仍在候选短引范围内解析，真实来源行用于核对日期起止。短引能匹配多处时，每处都须符合日期边界。
4. **遇到的问题及解决** — `d402ba2` 上新增回归复现了 `2026-12-1` 被误解析为 `2026-12-01`、缺年份边界的短引未提示截断，以及叶节点借用其他规则短引通过。修复后截断日期进入待核对，错误引用被拒绝。
5. **测试与验证** — `pytest server/tests/test_notice_candidate_validation.py server/tests/test_notice_candidate_content.py` 共 98 项通过，包含第一阶段 43 项及第二阶段原有 51 项和评审新增 4 项。完整后端首轮在仓库内指定临时目录，14 项备份测试触发输出路径保护。改用 `C:/Windows/Temp` 下独立 `--basetemp` 执行 `pytest --rootdir=. server/tests -q -p no:cacheprovider`，436 项通过。OpenAPI 基线与 273 个本地文档链接检查通过。
6. **运行证据** — 回归测试、命令输出及 [PR #52](https://github.com/Hanxx1/RuleFlow/pull/52)。
7. **未完成与限制** — 待评审人复核。工作仍限内部校验，未接真实模型、存储或业务执行。正式协议继续评审。

### 2026-11-28 续：PR #52 时间短引截断

1. **任务信息** — C，RF-014，继续处理 #52 的第二轮评审反馈，基于 `b289dd6`。
2. **技术实现** — 对照短引与真实来源行在对应位置解析出的日期及时间原文，复用已有日期提取器。
3. **设计与关键决策** — 日期提取器的 `end` 只覆盖年月日，使用包含时间的 `raw` 比对。只有完整匹配才保留具体值。
4. **遇到的问题及解决** — 修复前短引只到 `17时` 时生成 `17:00`。修复后该短引留空并标记 `truncated_date_quote`，完整 `17时30分` 保留北京时间 `17:30`。
5. **测试与验证** — `pytest server/tests/test_notice_candidate_validation.py server/tests/test_notice_candidate_content.py server/tests/test_date_candidates.py` 共 111 项通过，含本轮两个对照用例。在仓库外独立临时目录运行 `pytest --rootdir=. server/tests -q -p no:cacheprovider`，438 项通过。OpenAPI 基线检查通过。
6. **运行证据** — 本轮回归和命令输出，以及 [PR #52](https://github.com/Hanxx1/RuleFlow/pull/52)。
7. **未完成与限制** — 待评审人复核，校验仍限内部预览，未联调真实模型或正式办理流程。


### 续记：RF-014 内部预览调用层（2026-11-29）

#### 1. 任务信息

负责人 C；用户要求开始开发，并在公共接入范围询问中明确选择“尚未确认，先做模块内部实现”。状态：内部调用层与相关回归完成，正式 Provider/API/页面接入未实施，RF-014 整卡未完成。分支 `feat/RF-014-preview-service`，独立工作区 `RuleFlow-RF014-preview-service`，基线为本轮实际 fetch 后 `origin/main` / `73755e0`；未提交、推送、创建 PR 或合并。

#### 2. 技术实现

新增 `server/app/services/notice_candidate_service.py`：`preview_notice_candidates` 绑定认证宿主的 owner/batch/revision、校验读取前同意及参数、在短连接作用域读取来源、生成前释放作用域、传递剩余限时、拒绝晚到结果，并显式投影为冻结的 `NoticeCandidateReview`；`review_data()` 返回独立副本。新增 `server/tests/test_notice_candidate_service.py` 共33项实际测试及 [调用层说明](../RF014_PREVIEW_SERVICE.md)。

从远端 `feat/RF-014-model-preview-adapter` / `795e11b` 复用生成及协调两个模块和对应两个测试文件；这四个前置文件尚未在本次main，按Git行尾规范化后与远端内容一致，不重复记为本轮新实现。无公共 `ai.py`、路由、main、OpenAPI基线、数据库迁移、前端、Android或其他成员记录改动。

#### 3. 设计与关键决策

依用户确认仅做模块内部实现，不把通用开工指令当作公共协议签认。复用既有快照/Privacy Guard/候选生成与内容校验，避免新建来源或执行机制；连接作用域由可信宿主提供，不导入全局数据库配置，不替调用方提交/回滚外层事务。对外暴露前需A协调公共接入与前置合入。内部临时引用不能当正式EvidenceRef，UNKNOWN和待核对原因保留，结果标记persisted:false。

总时限是协作式：传递较小的剩余/单次时间，拒绝超时返回，但不能中断同步回调、取消远端费用或替代transport/预算策略。来源重核仅保证本次返回前的快照，不能授权未来确认写入。

#### 4. 遇到的问题及解决

沙箱fetch先后因本机代理不可用与getaddrinfo线程失败而失败，单次禁用代理并以正常用户执行后成功；未修改全局代理或Git配置。沙箱首次pytest持续无输出，已中止，不计通过；正常用户权限下同一合成测试成功。初次以字节比较复用文件失败，检查为Git检出CRLF与blob LF差异；规范化行尾后四文件内容相同，未修改前置逻辑来消除差异。

#### 5. 测试与验证

Windows，复用 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`，从本分支工作区执行：

- 首轮 `-m pytest --rootdir=. --basetemp=.runtime/pytest-service-user server/tests/test_notice_candidate_service.py -q -p no:cacheprovider --tb=short`：30 passed，5项既有弃用警告，2.39秒；随后补充极大限时输入、未选来源隔离与后续候选失败三项。
- 最终 `-m pytest --rootdir=. --basetemp=.runtime/pytest-service-related`，测试文件为 `server/tests/` 下的 `test_notice_candidate_service.py`、`test_notice_candidate_generation.py`、`test_notice_candidate_preview.py`、`test_notice_candidate_validation.py`、`test_notice_candidate_content.py`、`test_ai.py`、`test_date_candidates.py`、`test_action_candidates.py`、`test_notice_source_snapshot.py`、`test_form_context.py`、`test_notice_migration_baseline.py`；参数 `-q -p no:cacheprovider --tb=short --disable-warnings`：**264 passed，5项既有弃用警告，11.64秒**，含本轮33项。隔离SQLite/合成TXT/注入模型，未调用真实模型；验证数据库dump不变、认证owner/stale拒绝、连接作用域释放、外层事务保留、时限和安全错误、空结果仍重核、后续失败不返回部分结果。
- `scripts/check-api-contract.py`：通过，OpenAPI保持 `d11b23bb0e1bfaffecffe4304651c93ef86c9b6cc756d8690ffc15f39c28d7cf`；`python scripts/check-docs.py`：278个本地目标通过；`python scripts/check-paths.py`、`git diff --check`及新增文件空白检查通过。
- 未运行完整后端、前端测试/构建、真实模型、Office或Android/真机验收；没有跳过失败或删除断言以声称通过。

#### 6. 运行证据

本轮分支工作区实际新增文件、33项合成测试、上述命令输出及远端前置 `795e11b`；原 `RuleFlow` 和上一文档任务工作区未修改。未记录真实通知/个人资料、密钥或模型原始输出；原始Codex会话分享链接或导出待用户保留，无APK产物。

#### 7. 未完成与限制

公共Provider、正式预览HTTP、导入页、候选持久化与确认执行尚未接入；A尚未确认公共范围，后续仍按用户协调结果实施。真实模型效果、持久计费/去重/预算、课程上下文、B/D执行器及设备联调未验证。当前内部JSON不是正式DTO，预览id不能用来创建Case/Task。前置协调/生成分支由A安排评审合入；本轮仅本地可评审代码，未获提交推送或合并授权。

提交授权补记（2026-11-29）：用户明确要求“提交并推送”，授权本轮内部调用层、定向测试、说明及本记录，并包含已复用的生成/协调四个前置文件，共8个文件。上文未提交/未获授权描述为开发阶段快照；实际commit及推送结果以Git回执为准。本次提供PR DES，不创建PR或合并，不扩大公共接入范围。提交前复核仅记录变更，无生产逻辑或测试变更，不重复运行已通过的264项回归。

#### #60 复核修复：单次回调超时（2026-11-30）

1. **任务信息** — C，RF-014；依用户要求先修 #60 超时，复用干净分支 `feat/RF-014-preview-service`，HEAD `853597e`。本次修复保留本地，待 #59 合入后再同步 main 和提交复核，不提前合并依赖。
2. **技术实现** — `notice_candidate_service.py` 在每次 completion 前按本次实际传入的 timeout 建立单调时钟截止点，返回后先检查该截止点，再检查总时限。沿用 `CANDIDATE_DEADLINE_EXCEEDED`，超时不进入后续内容调用或最终读取；未改公共 Provider、API、数据库或其他成员文件。
3. **设计与关键决策** — 单次和总时限分别有效，不能用总剩余时间替代单次限制。同步回调仍属协作式限时，无法强制中断已在运行的回调；此次保证拒绝晚到结果及停止后续调用。
4. **遇到的问题及解决** — 原实现传了较小 timeout，但返回后仅检查总截止时间。新增划分／内容两个阶段的确定性时钟回归，在总时限60秒、单次1秒、目标回调耗时2秒时均复现未报错；不删改原有断言。
5. **测试与验证** — Windows 既有 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`，本机权限、隔离SQLite与模型回调。`pytest --rootdir=. --basetemp=.runtime/timeout-red server/tests/test_notice_candidate_service.py -k per_call_timeout -q -p no:cacheprovider --tb=short`：修复前2 failed。修复后以 `--basetemp=.runtime/timeout-green` 运行 service、generation、preview、validation、content、source_snapshot、ai 七个相关测试文件：229 passed、5项既有弃用警告、8.09秒。断言首次超时后调用次数为1（内容阶段为2）、不做最终读取且数据库dump不变。OpenAPI基线、278个本地文档目标、路径和diff检查通过。
6. **运行证据** — 本次实际命令回执、两个新增参数化回归及本地diff；无真实模型调用、资料或新APK。原始Codex会话分享或导出待保留。
7. **未完成与限制** — #59 当前未合入，尚未同步 main，也未将旧前置生成／协调文件视作可合入版本。后续必须从已合入main保留 #58 短引隔离和 #59 跨行脱敏修复，复跑相关测试后再提供最终提交复核。未执行完整后端、前端、真实供应商或真机测试；RF-014整卡未验收。

提交授权补记（2026-11-30）：用户明确要求“推送”，授权先提交推送本节单次超时修复、两个参数化回归及本人记录共三个文件。已重新 fetch 并核实 #59 仍 open、未合入，#60 远端仍为 `853597e`；因此此次仅推送超时修复，不提前同步 main。此前“保留本地”为验证阶段状态；后续仍待 #59 合入后同步其短引隔离、跨行脱敏修复并复跑。业务及测试无新增变化，沿用上节实际229项回归结果，提交前diff检查通过；本次提供修复DES，不合并PR。

#### #60 基线整理与定向复测（2026-11-30）

1. **任务信息** — C，RF-014，PR #60；用户明确授权同步最新 main、保留 #58/#59 与单次超时修复、复测并推送。任务分支 `feat/RF-014-preview-service`，整理前 `d203e0768073753ed52447e07dbfb6a4ac7d5d00`，本轮 fetch 后 main 为 `f1248a3`，已含 #56/#58/#59。状态：基线整理及本地定向回归通过，待独立评审；不合并 PR。
2. **技术实现** — 合入 main 时 generation/preview 两模块与对应两测试发生 add/add 冲突，四文件完整采用 main 修复版；`git diff --cached --quiet origin/main -- <上述四文件>` 退出0。服务层及对应测试与整理前 `d203e07` 完全一致（定向 diff 退出0），保留单次截止检查与两个阶段晚到回归。相对 main 仅新增 service、service 测试、调用层说明，并更新本 C 记录；同步说明中的依赖状态。
3. **设计与关键决策** — 保留 #58 内容回调白名单元数据隔离及 #59 跨行隐私检测/原偏移脱敏、安全错误处理，不将旧版逐行扫描和完整候选回调带回。main 已有 Provider `complete_json` 不代表接入方案获批，本切片继续使用注入回调，无正式 Provider/API/DTO/持久化开发。
4. **遇到的问题及解决** — 沙箱 fetch 报 schannel `SEC_E_NO_CREDENTIALS`，按工具权限以正常本机权限只对 origin fetch 成功，未改 Git 全局配置。四处 add/add 冲突按用户明确的主线优先规则解决；匿名 GitHub API 被限流，改用既有 Git 凭据在进程内认证只读 PR 元数据，不输出或落盘凭据。
5. **测试与验证** — Windows，已有 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest --rootdir=. --basetemp=.runtime/pytest-pr60-main-20261130 server/tests/test_notice_candidate_service.py server/tests/test_notice_candidate_preview.py server/tests/test_notice_candidate_generation.py -q -p no:cacheprovider --tb=short`：**107 passed，5 warnings，7.66秒**，包含单次超时及主线隐私回归。`scripts/check-docs.py`：282 个本地目标通过；`git diff --check`、`git diff --cached --check` 均通过。按用户要求未扩跑完整后端、前端、真实 Provider 或 Android。
6. **运行证据** — 本会话实际 Git/pytest/文档命令回执及 PR #60；准确新提交 SHA 与 CI 运行链接待推送后在本会话提供，原始 Codex 分享/导出待保留。测试仅隔离 SQLite、合成来源与注入模型，无 APK。
7. **未完成与限制** — 等待独立评审与最终复核；未声称 RF-014 整卡验收。正式识别兼容方案、RF-015 迁移/共享附件和课程 API/DTO 仍由 A 协调。同步 main 引入的其他成员历史提交不作为本轮新增修改计功，也未代写其他成员记录。

#### 2026-12-02 续：RF-014 受控多事项预览 HTTP 与页面接入

1. **任务信息** — C；用户要求依次开始开发，并在本次公共范围确认中明确选择“已确认 RF-014 上述接入范围”。成功fetch核对 `origin/main=2efecac`，从最新main创建 `RuleFlow-RF014-live-preview`／`feat/RF-014-live-preview`。状态：真实调用装配及合成回归完成，未提交／推送／创建PR，RF-014整卡未验收。RF-015复用原工作区收口；RF-016／迁移24及v22顺序未获本次新增确认。
2. **技术实现** — 新增 `server/app/api/notice_candidates.py`，main仅挂载router；现有 `ai.py` 增加 `complete_notice_json` 单次受限传输，保留旧complete_json/analyze。新增 `CandidatePreviewPanel.vue`、`candidatePreview.ts` 及两文件测试，装配现有ImportSourcesView；显式选择来源／授权、依据与原句、资格UNKNOWN、取消／身份／版本变化丢弃结果。新增两份后端测试、浏览器脚本和 `RF014_LIVE_PREVIEW.md`，`.env.example` 新增默认关闭开关。有意更新OpenAPI指纹，仅新增已确认路径和输入schema。无DDL、依赖、Android或B/D业务修改。
3. **设计与关键决策** — 独立预览接口不触发旧单Case分析；受控开关默认关闭，production/prod拒绝开启。复用内部快照及隐私／引用校验，模型调用前释放读连接；认证owner只从会话取，所有成功／错误no-store且不回显原始异常。每次HTTP无隐藏重试，限制超时、token、响应字节及完整结束；前端取消不能撤销远端费用，不自动重放该POST。RF-009/010未完成前不宣称持久幂等或全局预算。
4. **遇到的问题及解决** — 首次后端测试因新工作区 `.runtime` 父目录不存在出现30项setup errors，创建忽略目录后30项通过。首次复用旧node_modules时新增页13项通过但构建缺少主线新增包（通知、CFB、PDF、OCR）；改为链接已有完整依赖目录后构建通过，未改包版本／锁文件。最初worktree相对路径建在RuleFlow内，发现后用git worktree move移至当前同级目录。直接setup测试曾产生onBeforeUnmount无组件警告，改用同作用域销毁清理，后续定向复测见命令回执。
5. **测试与验证** — Windows，既有Python环境；`-m pytest --rootdir=. --basetemp=.runtime/rf014-regression server/tests/test_notice_candidate_http.py server/tests/test_notice_candidate_transport.py server/tests/test_notice_candidate_service.py server/tests/test_notice_candidate_generation.py server/tests/test_notice_candidate_preview.py server/tests/test_notice_candidate_validation.py server/tests/test_notice_candidate_content.py server/tests/test_notice_source_snapshot.py server/tests/test_ai.py server/tests/test_form_assistant.py -q -p no:cacheprovider --tb=short`：**307 passed、6 skipped、5项既有警告**；6项为原有真实模型用例未启用，未修改跳过条件。新增HTTP／传输30项在上述集合内。`npm.cmd --prefix mobile test`：**52文件409项通过**；`npm.cmd --prefix mobile run build` 类型／生产构建通过（527 modules，既有Vite提示）。本机Vite/Edge运行 `node scripts/test-notice-candidate-preview-browser.cjs` 通过：显式来源与同意、请求体、原句、取消／切账号迟到结果、空结果、320/390/1280px无溢出、pageerror 0；已人工查看390px截图。OpenAPI与main完整对照只新增一个路径和CandidatePreviewInput，其余逐字段相同。静态检查结果以本轮后续实际回执补充。
   最终补测：清理钩子调整后两个新增前端文件 **13 passed**，已无该Vue生命周期警告；最终生产构建再次通过。`scripts/check-api-contract.py` 匹配上述新增接口基线；`scripts/check-docs.py` **301个本地目标通过**（不含外链）；`scripts/check-paths.py`、`node scripts/check-demo.mjs` 8份副本、浏览器脚本 `node --check` 及 `git diff --check` 通过。
6. **运行证据** — 本次命令回执及新增测试源码；隔离数据位于忽略目录 `.runtime/rf014-*`，合成截图 `.runtime/notice-preview-browser/preview-390.png`；本地新旧OpenAPI及提议指纹在 `.runtime`。无真实资料、密钥、新commit／PR／APK。原始Codex会话分享或导出待用户保留。
7. **未完成与限制** — 代码已接真实Provider传输，但本轮均使用合成模型／MockTransport或合成浏览器HTTP响应；未调用真实模型、真实校园通知评测、全量后端或Android。结果不保存，无正式Case／Evidence／Task写入；RF-015／016及课程真实执行仍待后续接入。本次用户确认只覆盖RF-014公共范围，不等于RF-016契约／迁移24／D的v22获批或PR合入授权。用户随后明确选择“尚未确认，先交付本轮供评审”，RF-016本轮不实施。全部新工作保留本地待评审。

**提交授权及协商材料补记（2026-12-02）：**用户明确要求“提交并推送，并且给明后续开发所需要的共享方案”。本次提交本节实际RF-014接入、测试、契约基线及记录，并在 `RF014_LIVE_PREVIEW.md` 追加待协商的迁移连续编号、正式候选读写、RF-016单候选确认／回执、AI账本预算、B/D课程能力与分步恢复方案。全部后续接口仍为提案，不将提交推送授权写成公共方案签认。成功fetch再次核对main仍为`2efecac`，无既有同名远端RF-014分支；提交／远端SHA以本次Git回执为准。业务及测试代码未再修改，沿用本节307通过／6跳过、移动端409项、最终13项复测和构建／浏览器证据，文档及diff检查本轮另实跑；提供PR DES，不自行创建或合并PR。

## RF-013 与 CM-004｜正文入口核查和课程资料交接（2026-11-27）

### 1. 任务信息

C；用户转达 B 已用真实校方通知正文和附件跑通双表填写／导出，但整页网页导入仍夹带导航，要求核查对应分支并更新文档，同时对齐 CM-004 的课程身份、资料授权和删课／恢复失效反馈。状态：C 侧核查及可评审交接文档已完成，待 B 技术回核；未完成网页提取修复或 CM-004 真实关联实现。分支 `docs/RF-013-CM-004-integration-handoff`，独立工作区 `RuleFlow-RF013-CM004-handoff`，基于实际 fetch 后 `origin/main` 的 `f6aec68`。用户随后明确授权提交并推送这三个文档；对应 commit 由本节 Git 历史追溯，推送结果以本次会话实际回执为准，未创建 PR。

### 2. 技术实现

新增 [正文入口与课程资料联调交接](../RF013_CM004_INTEGRATION_HANDOFF.md)，更新 [来源移交说明](C_RF013_source_handoff.md) 顶部当前状态及本记录。核对网页获取→`parse_url_blocks`→`parse_bytes`→`html_blocks`、form-context 只读快照与 `readFormOriginal` 字节核验、课程档案 id／Workspace owner 和整体 revision、知识库检索请求及索引删除行为。未改正式业务代码、API／DTO、数据库、共享存储、B/D 记录或 Android。

### 3. 设计与关键决策

Git 历史确认 `de7a493` 已经 PR #40／`054a8d6` 进入 main，快照、HTTP 和类型化客户端亦已集成；旧文档“本地待评审”仅保留作历史。form-context 读取已存正文，不二次清洗。当前 `html_blocks` 未命中正文容器时回退 body，可包含 div 导航。可供 B 立即联调的是经用户核对的粘贴正文＋现有附件来源＋当前 revision 的 form-context；粘贴来源不生成正式行定位。

CM-004 沿用团队现有多课共享、解除关系保留原件、删课影响预览、默认安全恢复及失效待核对行为。整理 C 的 `courseProfiles[].id` 与 B 消费边界，明确本机 id 不授予服务端权限、Workspace revision 不是单课版本、source／knowledge／Document／chunk 身份不可混用。现有知识检索无课程或资料 ID 范围字段，不能宣称已完成课程范围隔离。回执分类是评审语义，不擅自批准公共枚举、URL、关联存储或迁移；未联系或代记 B 已确认，也未改 D 唯一决策表。

### 4. 遇到的问题及解决

首次 fetch 因本机代理 127.0.0.1 不可达；获工具授权后单次禁用代理获取 origin/main 成功，未改全局配置。原 `RuleFlow` 工作区在 `feat/RF-013-verified-original-read` 且已有 `SPRINT_01_TASKS.md` 本地差异，完整保留，另建文档工作区。

首次测试误用了不存在的 `test_form_context_service.py`，报路径不存在、0 项执行，随后按实际文件名纠正。两次沙箱 pytest 持续无输出，已中断，不计通过；正常本机权限下以明确 rootdir 重跑实际三个测试文件成功。真实 B 网页样本未提供，本次只能复现导航混入的一条合成路径，未声称定位所有校方网页。

### 5. 测试与验证

Windows，复用已有 `RuleFlow/.runtime/c-venv`，在本次独立工作区执行：

- `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest --rootdir=. server/tests/test_form_context.py server/tests/test_notice_source_snapshot.py server/tests/test_parsing.py -q -p no:cacheprovider`：**45 passed，5 项既有弃用警告，11.48 秒**。隔离测试数据库和上传根；未调用真实校方网页或模型。
- 合成 HTML 直接调用现有 `html_blocks`：带 article 正文容器只输出 `Notice body`；普通 div 正文触发回退时输出 `Navigation` 与 `Notice body`，与代码边界相符。未新增或修改测试文件。
- `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 scripts/check-docs.py`：最终 **264 个本地链接目标通过**；`scripts/check-paths.py`：通过。
- `git diff --check`：通过。仅文档改动，未执行前端构建、B 双表导出复现、CM-004 真实关联测试、Android 或真机验收。

### 6. 运行证据

已有实现提交 `e10f129`／`f1bf3b4`／`ee25e39`／`de7a493` 及 main 集成提交可由 Git 历史核对；本轮测试与合成验证输出在当前 Codex 会话，未另存日志文件。B 真实样本／双表导出及原始会话证据位置待补充；本轮原始 Codex 会话分享链接或导出待保留。未提交真实通知、附件、个人资料或密钥。

### 7. 未完成与限制

网页净化尚未修复；B 的双表成功为用户转达，未独立复验，不将 H06 全部边界、H08 或 RF 整卡标为完成。CM-004 需 B 回核课程／资料身份映射、服务端权限及限定资料集合检索、版本和逐项失效回执，并提供分支及测试证据；C 串页面、D 核时间和任务影响，公共接口及跨端失败恢复按原审查规则执行。当前课程删除和恢复仍为只读预览；真实解绑、恢复写入、更新删除及缓存生命周期未在本轮实现。无本次 APK。

### 续记：RF-013 网页正文表单容器修复（2026-11-27）

#### 1. 任务信息

C；用户明确“开始开发”后实施网页正文提取最小修复。fetch 最新 main 为 `bbeb9a4`，已含 PR #50 的 `296df36` 交接文档；从该基线创建独立分支 `fix/RF-013-html-body-extraction`，工作区 `RuleFlow-RF013-html-body`。状态：修复及后端完整回归通过，待交叉评审。用户随后明确授权提交并推送本次 6 个文件；对应 commit 由本节 Git 历史追溯，推送结果以本次会话实际回执为准，未创建 PR。CM-004 本轮不改公共接口。

#### 2. 技术实现

修改 `server/app/parsing.py::html_blocks`：在删除 form 前定位已有正文选择器，只保留包裹该正文的 form；无关表单仍移除，input/button/select/textarea 等交互控件不进入正文。未新增选择器、依赖或正文猜测算法，原有行内文字、换行、表格分隔保持。

`server/tests/test_html_blocks.py` 新增 9 项结构回归（含七种既有容器），`server/tests/test_form_context.py` 新增 1 项 URL 来源导入→Document 原行→form-context 回归，验证附件候选、原件字节/hash及真实行 ID。同步更新来源移交和联调交接说明。共 6 个修改文件，无数据库、共享接口、B 页面或 Android 修改。

#### 3. 设计与关键决策

从 B 远端 `feat/RF-012-device-draft-retention` 的工作记录定位[西北大学历史通知](https://www.nwu.edu.cn/info/1101/13884.htm)，实际获取公开 HTML。正文结构为 `form > #vsb_content > .v_news_content`；旧代码先删除 form，导致正文丢失，回退后返回 69 段、1403 字符，首段为导航，资助正文缺失。采用容器优先的最小修复，保留搜索／登录表单清理，不按中文关键词猜删正文，也不修改已保存来源或 Evidence 行。

只影响新解析。B 使用修复版后需显式新导入网页，按新 source_id／Document 行核对；旧噪声不因 form-context 重读而改变，新来源不能静默继承旧草稿身份。

#### 4. 遇到的问题及解决

沙箱 Git fetch 和网页获取受网络限制，正常本机权限复跑成功。沙箱 pytest 初次因系统临时目录权限产生 32 项 setup error，不计产品测试结果；正常权限下修复前为 9 failed／23 passed，均为新增正文丢失或控件反例，修复后 32 passed。

首轮完整后端为 334 passed／14 failed，失败集中在 `test_server_data_backup.py`；单独首错复验为 `backup FAILED OUTPUT_IN_REPOSITORY`。确认默认临时目录的祖先 `C:/Users/Logic/.git` 存在，既有备份保护按设计拒绝该输出。未删除仓库标记或放宽保护，改用仓库外、预先确认不存在的专用 `C:/Windows/Temp/campusweave-rf013-20261127-a8d731` 复验，348 项通过。检查原工作区时沙箱身份触发 Git 所有权错误，正常用户权限只读复核成功，未改全局 safe.directory；原计划文档差异保留。

#### 5. 测试与验证

Windows，复用已有 `.runtime/c-venv`；以下命令从本次工作区执行，Python 为 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`。

- `-m pytest --rootdir=. server/tests/test_html_blocks.py server/tests/test_form_context.py -q -p no:cacheprovider`：修复后 **32 passed，5 项既有弃用警告，5.40 秒**。
- `-m pytest --rootdir=. --basetemp=C:/Windows/Temp/campusweave-rf013-20261127-a8d731 server/tests -q -p no:cacheprovider`：最终 **348 passed，5 项既有弃用警告，55.76 秒**。使用隔离数据库及合成文件，未跳过或修改备份保护断言。
- 公开网页本地解析：获取 72,550 字节，SHA-256 `bc5d395179c2af25321d5965b0ae12dedead76fb9abb65b6ae093f604dd31f2e`；修复后 **30 段、790 字符**，忽略空白后与 `.v_news_content` 完整文字相等，检查的导航文字未混入、资助正文存在。该 hash 只标识本次获取，网页后续可能变化；未获取附件或执行双表导出。
- `scripts/check-api-contract.py`：通过，OpenAPI 保持接受基线 `d11b23bb0e1bfaffecffe4304651c93ef86c9b6cc756d8690ffc15f39c28d7cf`。`scripts/check-docs.py`：265 个本地链接目标通过；`scripts/check-paths.py`、`node scripts/check-demo.mjs`（8 份副本）及 `git diff --check` 均通过。
- 未运行前端构建、B 双表浏览器链或 Android；无 APK。

#### 6. 运行证据

本次原始网页和仅含 URL／大小／hash／检查结果的 JSON 在本机忽略目录 `.runtime/html-body/nwu-notice.html`、`.runtime/html-body/verification.json`，未提交网页原件或个人数据。新增回归均为合成文本及 HTML，跟随本任务分支供评审。失败、修复后测试和真实网页验证输出保留在本次 Codex 会话；原始会话分享链接或导出仍待保留。

#### 7. 未完成与限制

修复的是既有容器被外层 form 误删的路径；没有正文容器、动态渲染、选中 main 过宽等网页仍可能失败或夹带内容，不承诺任意网页纯正文。旧批次不会自动清洗，未验 B 完整双表导出、真实网络导入全链或真机，RF-013 整卡与 CM-004 接口未标完成。CM-004 继续按原文档由 B/C 回核身份、权限和失效反馈。

#### 2026-11-28 续：PR #51 搜索表单抢占正文

1. **任务信息** — C，RF-013，在 `fix/RF-013-html-body-extraction` 上处理 #51 的评审反馈，待复核。
2. **技术实现** — `html_blocks` 在匹配正文选择器前移除明确声明 `role="search"` 的表单。新增搜索帮助 `.entry-content` 与后续 `<article>` 并存的回归，并断言正文保留截止日期。
3. **设计与关键决策** — 保留普通 CMS 外层表单的正文定位流程，依据页面声明的角色识别搜索表单。
4. **遇到的问题及解决** — `9031dea` 先命中搜索提示的正文类名，新增测试实际返回“搜索帮助”。提前清理搜索表单后选中通知文章。
5. **测试与验证** — `pytest server/tests/test_html_blocks.py server/tests/test_form_context.py` 共 33 项通过，涵盖原有 CMS 表单和来源读取。完整后端首轮在仓库内指定临时目录，14 项备份测试触发输出路径保护。改用 `C:/Windows/Temp` 下独立 `--basetemp` 执行 `pytest --rootdir=. server/tests -q -p no:cacheprovider`，349 项通过。OpenAPI 基线与 265 个本地文档链接检查通过。
6. **运行证据** — 回归测试、命令输出及 [PR #51](https://github.com/Hanxx1/RuleFlow/pull/51)。
7. **未完成与限制** — 待评审人复核。旧来源需重新导入，本轮未复验真实网页、双表导出或真机。

#### 2026-11-28 续：PR #51 原生搜索区域

1. **任务信息** — C，RF-013，继续处理 #51 的第二轮评审反馈，基于 `305d4e0`。
2. **技术实现** — `html_blocks` 在选择正文容器前移除原生 `<search>` 区域，并将原搜索表单测试扩展为两种结构。
3. **设计与关键决策** — 用原生元素及显式角色识别搜索区域，普通 CMS 外层表单仍按正文容器处理。
4. **遇到的问题及解决** — 修复前原生 `<search>` 内的 `.entry-content` 抢先匹配，回归实测只返回搜索帮助。修复后只返回后续通知文章及其截止日期。
5. **测试与验证** — `pytest server/tests/test_html_blocks.py server/tests/test_form_context.py` 共 34 项通过，含原有 CMS 表单用例。在仓库外独立临时目录运行 `pytest --rootdir=. server/tests -q -p no:cacheprovider`，350 项通过。OpenAPI 基线检查通过。
6. **运行证据** — 本轮回归和命令输出，以及 [PR #51](https://github.com/Hanxx1/RuleFlow/pull/51)。
7. **未完成与限制** — 待评审人复核，未复验真实网页、双表导出或真机。

## RF-011/013｜C 侧原件读取与字节核验（2026-11-25）

### 1. 任务信息

C；用户在远端进度核查后明确要求“开始开发”。本次完成独立可验收的来源原件读取切片，供 B 后续接入。分支 `feat/RF-013-verified-original-read`，从 fetch 后最新 main `efa9dd50dae8252615e140fa8ce79e7cee526d38` 创建。状态：本地实现与自测通过，待交叉评审；未提交／推送，无本次 commit 或 PR。不是 H06/H08 或 RF-011/013 整卡完成。

### 2. 技术实现

新增 `mobile/src/features/imports/formOriginal.ts` 的 `readFormOriginal` 与 `FormOriginalError`，复用现有 `parseFormContext/readFormContext/apiBlob`。按选定 source 固定 Document 引用，下载前后重读来源，校验实际大小与 SHA-256，成功才交付 Blob。新增同目录 29 项测试、`scripts/test-form-original-client.mjs` 真实 TCP 隔离验证脚本，更新 C 来源移交说明。未改 B 页面、公共 HTTP、服务端 API／OpenAPI、数据库、Provider 或 Android 配置，无新依赖。

### 3. 设计与关键决策

来源身份与原件版本均需复核，不能以文件名／hash 自动继承另一 source。解析与原件状态独立；原件暂不可核验时可尝试下载并核字节，已知缺失或无原件时拒绝。调用前复制引用，避免调用方修改对象改变本次核验目标。无安全摘要能力则拒绝，不隐式放过。读取不写草稿、不创建对象 URL；通知要求、模板适配、输入保护及导出决定仍归 B。两次复核不是导出锁，账号切换／取消后的异步结果应由 B 页面丢弃。

### 4. 遇到的问题及解决

沙箱 fetch 首先因本机代理不可达，单次绕过代理又遇 DNS 线程错误；获工具批准后以正常本机权限执行同一 fetch 成功，未改全局配置。首轮测试 19 passed／8 failed，定位为手写合成字符串 `Form` 的预期摘要错误；用 Node SHA-256 独立计算并纠正 fixture，未放宽生产核验。真实 TCP 脚本沙箱首次健康检查超时，未记为通过；正常权限重跑及最终脚本复验均通过。无未解决的已观察产品错误。

### 5. 测试与验证

Windows，Node v24.20.0、既有 Vitest/Vite 与 `.runtime/c-venv`。实际执行：

- `npm.cmd --prefix mobile test -- src/features/imports/formOriginal.test.ts`：fixture 修正后首版 27 passed；再补下载期间改版及凭据轮换测试，包含在最终全量中。
- `npm.cmd --prefix mobile test`：最终 **28 文件、224 passed**，其中新模块 29 项。覆盖身份／版本、不同可用状态、前后复核、大小及同大小内容变化、错误传递、凭据轮换、无摘要能力与调用方对象修改。
- `npm.cmd --prefix mobile run build`：vue-tsc 与生产 Web 构建通过，保留 Vite CJS 弃用提示；产物 `mobile/web-dist`，新增模块尚无页面消费者，因此未作为应用入口打包使用。
- `node scripts/test-form-original-client.mjs .runtime/c-venv/Scripts/python.exe`：最终五组实际 TCP 检查通过。同名双来源读回各自原字节；另一合成账户读取404；改动原件同大小字节触发摘要不符；删原件后历史行仍在且读取拒绝；批次更新后旧快照返回 stale。使用随机回环端口和唯一临时库／文件目录，无真实账户、上传或模型；最终停服并清理。
- `scripts/check-api-contract.py`：既有指纹 `d11b23bb0e1bfaffecffe4304651c93ef86c9b6cc756d8690ffc15f39c28d7cf` 不变；`node scripts/check-demo.mjs`：8份副本一致。`scripts/check-docs.py` 255个本地目标通过（外链未检），`scripts/check-paths.py` 和 `git diff --check` 通过；新增未跟踪文件另行检查。

未跑后端全量，未运行 B 页面、真实 DOCX/XLSX、Office、浏览器网络／CORS、Android 或真机测试；不能将 Node TCP 验证推广为 H06 双表保值和导出通过。

### 6. 运行证据

本会话实际命令回执、29项测试及 [TCP脚本](../../../scripts/test-form-original-client.mjs)；接入方式见 [来源移交说明](C_RF013_source_handoff.md) 顶部。临时合成原件／数据库运行后已清理，没有截图或 APK。原始 Codex 会话分享链接／导出待成员保留，工作记录不替代原始证据。

### 7. 未完成与限制

B 尚需接入实际填表页、处理账号切换／取消与过时响应、逐表要求依赖及导出确认，并更新 #33 的修复验收断言；正式草稿刷新／登录恢复归 RF-012。当前模块只核原件，不创建要求绑定或判断可导出，也不能在返回后锁定原件。HTTP传输复用既有能力，未扩展公共缓存／会话协议。候选存储和共享迁移仍待团队确认；本轮未实施。原 `docs/plans/SPRINT_01_TASKS.md` 10行本地修改保留，不纳入本次成果；无新 APK，未提交或推送。

提交授权补记：用户随后明确要求“提交并推送”。本次仅提交原件读取模块、29项测试、TCP验证脚本和两份C文档共5个文件，沿 `feat/RF-013-verified-original-read` 推送；原任务表修改排除并保留。上方未提交状态是开发阶段快照，最终提交与推送结果以Git回执为准。提供PR DES，不创建或合并PR。提交前核对最终差异和新增文件格式；本轮未改生产实现，沿用本节已记录的实际测试结果，未重复执行产品测试。

## RF-011/013｜C 侧类型化读取客户端（2026-11-24）

### 1. 任务信息

C，用户要求继续下一阶段开发。新分支 `feat/RF-013-form-context-client`，基于已推送HTTP提交 `f1bf3b4`。fetch复核main仍为 `9a2bd41`，没有假定HTTP已合并。状态：客户端读取与响应校验本地实现／自测通过，待评审，未提交或推送；H06联调未完成。

### 2. 技术实现

新增 `mobile/src/features/imports/formContext.ts`：完整响应类型、`readFormContext`、`parseFormContext`与安全错误类。复用core/http而不修改公共传输层，URI编码批次ID，版本非负整数校验，显式no-store；不保存正文。响应校验范围含来源唯一性、Document版本/hash格式、真实行归属与顺序／正文、原件／解析枚举、父引用及null语义。新增同目录30项测试，更新来源移交使用说明。本切片不接B页面，不修改共享API／DTO、Provider或数据库。

### 3. 设计与关键决策

先交付C读取模块供B对接，不代做B的要求绑定、逐表保值或导出判断；不提前实施尚待共同确认的候选迁移。非法响应拒绝且错误不含原文；HTTP错误保留status/code，网络失败无Demo回退。结构校验不是原件字节核验，不增加新依赖。父引用仅校验批次返回集合内存在及非自身，服务端仍负责owner授权。

### 4. 遇到的问题及解决

沙箱fetch因本机代理不可达失败，正常权限单次清空该命令代理后成功；无全局设置变更。未出现客户端测试或构建失败。手写样例不足以证明后端兼容，因此另从实际接口生成合成响应，加载实际TS模块核验通过。

### 5. 测试与验证

Windows，现有Node/Vitest/Vite和 `.runtime/c-venv`。实际执行：`npm.cmd --prefix mobile test -- src/features/imports/formContext.test.ts` 为30 passed；`npm.cmd --prefix mobile test` 为27文件195 passed；`npm.cmd --prefix mobile run build` 的vue-tsc及生产构建通过（213 modules）。保留Vite CJS弃用提示，未升级依赖。

实际兼容探针：Python将DATABASE_PATH设为内存，Document/Vault根指向忽略目录 `.runtime/form-context-client`，通过TestClient注册合成账户，创建批次、旧文本、TXT行、缺失原件、空解析和损坏PDF，生成3组真实HTTP响应；只导出data不含凭据。Node使用现有Vite的ssrLoadModule加载实际客户端，对全部3组调用parseFormContext成功。不是固定Mock响应或真实TCP／浏览器请求。未改后端生产代码，本轮未重复跑后端全量；该结果不套用为B双表、Office、真机或真实模型验证。

### 6. 运行证据

30项测试源码、本会话实际输出；本机合成响应 `.runtime/form-context-client/responses.json`（忽略、不提交，非团队共享证据）。基于HTTP提交f1bf3b4，未创建新提交、PR或APK。原始Codex会话分享／导出待保留。

### 7. 未完成与限制

HTTP依赖尚未合入main，客户端本身尚无页面消费者；B消费回核、接入与H06逐表保值联调仍待B实施，H08真机由A组织。无正式草稿、候选持久化或迁移；不代表整卡完成。原有任务表本地修改保持不变，不纳入本切片。最终文档／路径／Demo及差异检查见本会话回执。

提交授权补记：用户随后要求“提交并推送”。仅提交客户端、30项测试及两份C文档共4个文件，排除原任务表修改；沿 `feat/RF-013-form-context-client` 推送。该分支包含前置HTTP提交f1bf3b4，合并顺序为HTTP接口先、客户端后；不代为创建或合并PR。最终提交／推送以Git回执为准，以上未提交状态为开发阶段历史快照。

## RF-011/013｜只读来源 HTTP 接入（2026-11-24）

### 1. 任务信息

C；目标为将已实现内部来源快照接入正式只读接口。分支 `feat/RF-013-form-context-http`，基线 `9a2bd41`（#36已合并）。状态：本地实现与后端验证通过，待评审；未提交、推送或创建PR。用户转达A同意公共范围后明确要求“开始开发”；据此实施限定范围，不代记B本人最终消费回核。

### 2. 技术实现

新增 `server/app/api/form_context.py`，提供 `GET /api/v1/import-batches/{batch_id}/form-context`，main仅装配路由；复用 `read_source_snapshot`，调整服务说明。新增路由类将成功、业务错误、鉴权及参数错误统一设置no-store，不改全局中间件。版本必传且非负，404／409沿detail包络；成功沿data/request_id并加schema_version=1。正常文件数据库连接在finally关闭；内存测试连接保留。读取不调用database初始化或业务写入。

将原本地未跟踪的10项HTTP RED目标更新为原件／正文双状态，补10项缓存、父引用及零副作用回归，共20项HTTP测试。更新来源移交说明与OpenAPI基准。原有SPRINT_01_TASKS本地修改不属于本次改动，不覆盖、不纳入交付。

### 3. 设计与关键决策

一次数据库一致快照加消费端逐表复核；不改来源写入事务。同revision可能增加来源，原件存在与解析成功分别表达。非法关系整次拒绝，普通失败逐来源返回；真实行与legacy_text分开，不造Evidence。逐表要求绑定、草稿保留、导出决定仍由B负责。OpenAPI更新前移除唯一新增GET路径后重新计算完整指纹，确认与旧接受基准一致，无其他契约变化；新指纹为 `d11b23bb0e1bfaffecffe4304651c93ef86c9b6cc756d8690ffc15f39c28d7cf`，供PR评审。

### 4. 遇到的问题及解决

沙箱fetch因本机代理连接失败，获工具批准以正常权限单次清空该命令代理后成功，不改全局配置。沙箱定向测试持续无输出，中止后在正常权限、项目隔离TEMP/TMP下重跑通过；未删除或跳过失败断言。最新main已含内部服务，直接从最新主线建分支，无需重复实现。

### 5. 测试与验证

Windows，既有 `.runtime/c-venv`；TEMP/TMP仅当前进程指向 `.runtime/form-context-http/tmp`，合成账户、隔离库和临时原件，无真实模型调用。实际执行：

- `.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_form_context.py server/tests/test_notice_source_snapshot.py -q -p no:cacheprovider --tb=short --disable-warnings`：41 passed、5 warnings，7.18秒。
- `.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests -q -p no:cacheprovider --tb=short --disable-warnings`：283 passed、5 warnings，41.46秒。包含原10项HTTP目标，不再排除该文件；覆盖现有通知、权限、原件及Review等回归。
- `scripts/check-api-contract.py`、`scripts/check-docs.py`（251个本地目标）、`scripts/check-paths.py`、`node scripts/check-demo.mjs`（8份副本）和 `git diff --check`：通过。新增未跟踪文件另行检查文本格式及实际内容；外链未验证。

HTTP通过TestClient运行；未跑真实TCP启动、前端、Office、真实模型或Android／真机。未把后端读取成功记为B填表联调通过。

### 6. 运行证据

本会话实际Git、测试和检查命令回执，新增路由与测试源码；无新提交／PR或APK。A确认及用户开工指令见本会话，原始Codex会话分享链接或导出待保留。

### 7. 未完成与限制

B最终字段消费回核及H06双表实际联调未完成，H08依赖A组织真机；不代称A/B共同签认。HTTP不保证之后下载的原件可用，B下载后另核hash。正式草稿恢复、迁移、历史引用自动修复、候选存储和B页面不在本切片；保留为本地改动等待内容确认及PR评审，不自动提交或合并。

提交授权补记：用户随后明确要求“提交并推送”。本次仅提交路由、装配、服务说明、HTTP测试、契约指纹及两份C文档共7个文件，排除原有任务表修改。提交及推送结果以本会话Git回执为准；附PR DES，不创建或合并PR。上方本地未提交状态保留为开发验证阶段快照。

## RF-011/013｜来源边界测试与接口验收准备（2026-11-23）

> #30 的“接口未实现”记录对应 11 月 23 日的基线。主线 009bb69 已包含快照服务、HTTP 接口和类型化客户端，B 的逐表复核与导出联调仍待验证。

1. **任务信息** — C；用户明确「尚未确认，先做测试与接口准备」。复用干净独立 clone `RuleFlow-CM003-delete-preview`，分支 `docs/RF-013-source-boundary-tests`，基线 `ce3ecd4`。完成准备子项，公共接口待确认；未提交、推送或创建 PR。
2. **技术实现** — 新增 `server/tests/test_source_handoff_boundaries.py` 五项现有行为测试；在 [来源移交评审稿](C_RF013_source_handoff.md) 补父引用／快照／零写入验收矩阵。未改生产代码、API、schema、迁移或 OpenAPI 基准。原工作区 RF-015 草案及未跟踪 RED 测试保留原状。
3. **设计与关键决策** — 将一次性版本／父来源探针转为可复现基线；区分现有局限与未来协议目标。现有读取检查同时比较数据库内容与 total_changes，阻止写后恢复掩盖写入；请求回执 ID 不作为业务一致性对象。事务并发测试需独立连接，不能从 fetch 回调观察推断通过。
4. **遇到的问题及解决** — 独立 clone 的公网 fetch 因本机代理不可达失败；从本轮已 fetch 的原本地仓库取最新 origin/main 对象，正常权限克服 MSYS 沙箱错误后快进至 ce3ecd4。沙箱 pytest 无输出，中止后正常权限使用同一隔离测试环境。首轮 17 passed、2 failed，原因是测试比较包含动态 request_id 的整个响应；改为比较 data，保留数据库及网络／解析禁止断言，重跑通过。未修改业务代码掩盖失败。
5. **测试与验证** — Windows，复用原仓库 `.runtime/c-venv/Scripts/python.exe`；TEMP/TMP 仅当前进程指向本工作区忽略目录 `.runtime/rf013-boundary/tmp`，隔离内存 SQLite、合成账户／文本及模拟 fetch，无真实公网／模型调用。命令：`python -X utf8 -m pytest server/tests/test_source_handoff_boundaries.py server/tests/test_import_recovery_guards.py server/tests/test_notice_handoff_baseline.py -q -p no:cacheprovider --tb=short --disable-warnings`，实际 **19 passed、5 warnings，3.86s，退出0**。新增五项覆盖版本集合变化、父删除后原件及授权、三个读取路径零写入／零抓取／零解析／零分析。文档与路径检查结果见下方补记。未跑全量、前端、真实并发、form-context、Office 或 Android。
6. **运行证据** — 本分支测试源码及评审矩阵、本次真实命令输出。补充检查：`scripts/check-docs.py` 通过（241 个本地目标，未检查外链），`scripts/check-paths.py` 和 `git diff --check` 通过。无新 APK、提交或 PR。测试临时目录仅本机可用；原始 Codex 会话分享／导出待保留。
7. **未完成与限制** — 新接口未实现；父引用缺失／非法引用错误策略、版本承诺、缓存及 DTO 待 B/A/B 确认。H06 填表与 H08 真机未执行。现有行为通过不代表新接口、跨次快照或正式业务整卡验收；本轮结果不覆盖原工作区 10 项 RED 测试。

提交授权补记（2026-11-23）：用户明确要求「提交并推送」。授权范围为本次边界测试、来源移交评审稿和本记录共三个文件，推送至 `docs/RF-013-source-boundary-tests`，附 PR DES。上方未提交状态为验证阶段快照，最终提交号和推送状态以 Git 回执为准；本次不创建或合并 PR。

**2026-11-24 PR #30 冲突处理补记：** C；复用原任务分支 `docs/RF-013-source-boundary-tests`，将主线 `dbc514d` 同步至 PR。唯一冲突为本记录顶部双方追加，完整保留 RF-011/013 与 RF-015 记录及共同历史；没有手动修改生产代码、公共接口、数据库或其他成员记录。相对主线仍为原 PR 的三个文件，未扩大功能范围。

验证：Windows，既有 `.runtime/c-venv`，TEMP/TMP 仅本次进程指向本工作区 `.runtime/rf013-boundary/tmp`。沙箱 pytest 持续无输出，已中止；正常本机权限执行同一命令 `python -X utf8 -m pytest server/tests/test_source_handoff_boundaries.py server/tests/test_import_recovery_guards.py server/tests/test_notice_handoff_baseline.py server/tests/test_notice_migration_baseline.py -q -p no:cacheprovider --tb=short --disable-warnings`，**21 passed、5 warnings，3.97s，退出0**。`scripts/check-docs.py`（247 个本地目标，外链未检）、`scripts/check-paths.py` 和暂存 diff 检查通过。证据为实际命令回执及仓库测试源码；未跑全量、前端、Office 或 Android，无 APK；公共接口仍待原有评审，不代表整卡完成。提交和推送状态以 Git 回执为准；不合并 PR。原始 Codex 会话分享／导出待保留。

## RF-015｜候选来源与独立 Task 迁移对照（2026-11-22）

1. **任务信息** — C，基线 `3bcd0d7`，分支 `docs/RF-015-migration-review`。完成 C 侧对照草案，2026-11-23 继续补来源兼容基线及评审拆分，D/B/A 评审待确认。fetch 后远端 main 为 `ce3ecd4`，差异仅为 C 文档与样例，生产源码一致；为保留现有草案未切换或覆盖工作区。未提交或推送。
2. **技术实现** — 在 [RF-002 契约](C_RF002_contract.md) 补充表、外键、旧数据验收、条件化合并顺序及11月23日边界矩阵。新增 `server/tests/test_notice_migration_baseline.py` 两项测试：合成通知旧／批次入口数据的数据库及原件副本、现有初始化重放后的20表逐行比对、Review门禁和原件权限；跨Case原行独立Evidence及幂等绑定。保留既有本地任务表改动和 RF-011/013 目标回归，二者不纳入本切片。未改业务代码或迁移。
3. **设计与关键决策** — 建议候选映射与旧单 Case 关系并存，RF-015 优先复用现有 Evidence；如须重建共享表，由 A/B 确认单一负责人。共享附件关系单列评审，复用 D 已有 Task 验收基线。
4. **遇到的问题及解决** — 除 Case 文档行和知识来源外，`import_sources.evidence_id` 也直接引用 `evidence.id`。已纳入对照。11月23日实测一份两行Document对应两条Evidence，而来源单值仅引用首条，明确不能从这个单值丢弃完整映射。公网fetch因本机代理不可达失败，正常权限单次绕过代理成功；未改全局配置。新增测试未出现业务失败。
5. **测试与验证** — Windows 既有 `.runtime/c-venv`，定向运行 `test_document_lines.py`、`test_document_api.py`、`test_import_recovery_guards.py`、`test_notice_handoff_baseline.py`、`test_review_api.py`、`test_legacy_case_task.py`、`test_legacy_task_link_checker.py`，36 passed、5 warnings。现有 schema 用 `DATABASE_PATH=:memory:` 初始化后查询 `PRAGMA foreign_key_list`，确认 Evidence 和 Task 各有三条直接外键；空库 `foreign_key_check` 零行。未运行新迁移、全量回归或真机。
6. **运行证据** — 本轮命令回执、对照草案、新增测试源码和 D 已提交的旧库基线。11月23日测试只写入 `.runtime/rf015-baseline/tmp` 下合成测试临时数据；不提交数据库或原件。无新 APK、提交或 PR。原始 Codex 会话待保留。
7. **未完成与限制** — D 核拟改表及依据作用域，B 核引用消费，A/B 确认共享迁移归属和合并顺序。确认后在隔离副本实施并验证，当前没有分配迁移编号或签认。11月23日合成数据基于当前schema，现有初始化重放不代表历史schema升级、新候选迁移或并发备份通过；未跑全量、前端、候选API、模型或真机。

**11月23日测试补记（第5项）：**Windows、既有 `.runtime/c-venv`，TEMP/TMP仅当前进程指向 `.runtime/rf015-baseline/tmp`。首次新增基线与D旧Task／关联测试共6 passed、5 warnings；增加独立原件目录复制后，实际运行 `.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_notice_migration_baseline.py server/tests/test_legacy_case_task.py server/tests/test_legacy_task_link_checker.py server/tests/test_review_api.py server/tests/test_document_api.py server/tests/test_document_lines.py server/tests/test_notice_handoff_baseline.py server/tests/test_import_recovery_guards.py -q -p no:cacheprovider --tb=short --disable-warnings`，**38 passed、5 warnings，9.54s，退出0**。数据库完整性、外键、20表含JSON引用逐行比较、原件hash及未确认Review门禁均通过。`scripts/check-docs.py`（245个本地目标）、`scripts/check-paths.py`及`git diff --check`通过，外链未检。不是含未跟踪RF-013 RED文件的工作区全量测试。

提交授权补记（2026-11-23）：用户明确要求「提交并推送」。本次仅提交RF-002契约中的RF-015评审草案、本记录和新增通知兼容基线测试三个文件，分支 `docs/RF-015-migration-review`；原任务表修改及RF-013 RED测试排除。上方未提交状态为验证阶段快照，最终提交和推送状态以Git回执为准。同步主线时保留双方C记录，附PR DES，不创建或合并PR，不实施新迁移。

主线同步补记：任务提交 `2b176e7` 后合入 `origin/main` 的 `ce3ecd4`；仅本记录顶部追加内容冲突，保留RF-015及主线进度复核两节。生产源码和测试未改变，未重复运行已通过的38项定向测试；同步后 `check-docs.py`（247个本地目标）、`check-paths.py`及暂存差异检查通过。远端推送结果以Git回执为准。

### 2026-11-24 续：与 D 核对实际重叠范围

1. **任务信息** — C，RF-015 范围评审；复用适合的 `docs/RF-015-migration-review` 工作区，HEAD `56d6e27`。通过 GitHub 核 main 已到 `dbc514d`，原 #31 与 D 的 #35 均已合并；本轮追加尚未提交，不把旧 PR 合并写成新方案获批。
2. **技术实现** — 更新 [C 契约文末](C_RF002_contract.md) 的四类候选关系字段／约束建议、旧表不改范围、共享附件子切片及接口归属。未改生产、Schema、迁移或 OpenAPI。
3. **设计与关键决策** — 基础只新增候选集合／版本、候选核对状态、Case 结果及完整 Evidence 映射；复用 Case Evidence 模型，跨 Case 不复用 Evidence ID。D 的共享表重建仍会影响新映射外键，必须联合验升级副本；不指定实施者／编号／顺序。共享补充附件的旧关系迁移单列，保持原整卡需求。
4. **遇到的问题及解决** — 最新 D 意见已给出 task_id／Case 互斥归属建议，旧“等待 D 首次列字段”描述不再适用。根据 #35 区分原句、原件与预览能力，并保留旧 ID、材料归属及正式 Task 的 Review 门禁。
5. **测试与验证** — 本轮为文档与静态样例评审，**未执行产品功能测试。**文档／路径／样例和差异检查结果见本轮 RF-011/013 补记；没有运行正式迁移或升级副本测试。
6. **运行证据** — 用户本会话的协调指令、[D 结构意见](https://github.com/Hanxx1/RuleFlow/pull/31#issuecomment-7091645977)、[#35](https://github.com/Hanxx1/RuleFlow/pull/35) 和 [C 给 D 的答复](https://github.com/Hanxx1/RuleFlow/pull/31#issuecomment-7119992978)。仅发布本次获授权的协调评论，未提交／推送本地修改，无新 APK；原始 Codex 会话分享／导出待保留。
7. **未完成与限制** — D 回核实际 DDL、互斥约束、相互外键写入顺序和回滚；B 核引用消费；随后 A/B 审共享迁移归属、编号和合入顺序，D 回填唯一公共表。本地未切分支／更新主线，生产源码依据远端 compare 核查，无未推送工作被覆盖。

### 2026-12-01 续：迁移21候选持久化独立送审

1. **任务信息** — C，RF-015。用户已转达统一迁移方案和旧库实验通过，明确授权先做候选持久化、暂定21并准备PR；公共运行器由A负责，正式确认等D共享结构，公共结构由A/B确认后合入，#63保留。禁用不可达代理并在本机权限fetch后基线 `origin/main=cdccb2f`（含#71），建立独立工作区 `RuleFlow-RF015-persistence`、分支 `feat/RF-015-candidate-persistence`。状态：候选基础实现及定向自测通过，按本次授权准备提交推送和草稿PR，不合并；具体提交/PR以本节对应Git历史和本会话回执为准，RF-015整卡未验收。
2. **技术实现** — 新增 `server/app/db_migrations/v021_candidate_storage.py`、旁置SQL及包入口，仅提供迁移payload，SQL与归档21一致，导出版本/名称/规范化SQL摘要和apply；不修改bootstrap、旧迁移或实现公共运行器。新增 `notice_candidate_storage.py`，复用内部预览，发布前/生成后/写锁内核来源及真实原件hash，一次插入完整不可变集合/候选；来源alias转稳定src引用，人工核对单独CAS保存；支持owner隔离、历史读取和过期待核对。Demo reset只补两表清理顺序。新增31项测试及 [接入说明](../C_RF015_CANDIDATE_STORAGE.md)。旧batch.case_id/result_json和正式Case/Task/Evidence不写入，原件不复制。
3. **设计与关键决策** — 按统一方案拆21与24，不等待D实现21，也不接管D或A模块。运行器拥有写事务/台账/重复跳过，payload只逐条execute。JSON固定UTF-8/排序/紧凑/null/禁NaN；摘要覆盖全快照。保存决策包括ignore均为可修改草稿，不冒充终态回执；source_text无假行，Document使用真实行和实际字节hash。重复分析产生新版本，不声称具备RF-009的持久AI幂等。同一行多alias若会丢失引文字典，明确拒绝。仅内部入口，公开API/Provider未另行接入。
4. **遇到的问题及解决** — 默认fetch代理不可达、沙箱绕代理DNS失败，本机权限单次fetch成功，未改全局网络配置。两次沙箱pytest停在首个测试初始化；faulthandler显示Windows asyncio socketpair/accept阻塞，均中止，改本机权限后隔离测试通过，不计作测试通过。一次测试命令误列不存在的 `test_source_snapshot.py`，收集失败且零测试；修正为实际 `test_notice_source_snapshot.py` 后运行通过。核对中补失败来源门禁与同一行多alias拒绝，无放宽断言或跳过失败。
5. **测试与验证** — Windows、复用 `../RuleFlow/.runtime/c-venv/Scripts/python.exe`（Python3.12.14），合成账户、临时内存/文件SQLite与合成原件，未用真实模型或私人库。最终实际命令：`python -m pytest server/tests/test_notice_candidate_storage.py server/tests/test_notice_candidate_service.py server/tests/test_notice_candidate_generation.py server/tests/test_notice_candidate_preview.py server/tests/test_notice_candidate_validation.py server/tests/test_notice_candidate_content.py server/tests/test_notice_migration_baseline.py server/tests/test_notice_source_snapshot.py server/tests/test_source_handoff_boundaries.py server/tests/test_notice_handoff_baseline.py server/tests/test_review_api.py server/tests/test_review_service.py server/tests/test_review_deadline_evidence.py server/tests/test_demo_seed_evidence.py -q -p no:cacheprovider`，**298 passed、5既有弃用警告，14.67秒，退出0**。包含31项新增持久化测试，双连接竞争发布版本1/2、CAS一成功一冲突、重开恢复、来源变化/缺失/越权、部分插入回滚、payload回滚与FK前提、旧批次保值及owner清理。`check-api-contract.py`、`check-paths.py`、`node scripts/check-demo.mjs`（8份）均通过；`check-docs.py`核295个本地目标通过，外链未查；`git diff --check`通过。未运行完整后端、前端或Android测试。
6. **运行证据** — 本会话真实命令回执、新增测试源码、迁移payload及接入说明；提交/草稿PR可由本节对应Git历史追溯，不预填编号。只读核#63仍open、head为 `54b327b56d0b206bb14a621f2ddbc88be56d25a4`，未变更该PR。旧库18/20→27实验为 [A归档证据](../shared-migration-review/experiment-results.txt)，本轮不重复计为自己的正式运行器测试。原始Codex会话分享链接/导出待用户保留；无APK。
7. **未完成与限制** — 默认启动仍到20；A需接入21模块并补正式运行器的重复初始化/摘要冲突/旧库/回滚联验，最终编号/加载规范由A核定。公开API、真实Provider、预算和持久调用回执未接；函数返回不明时不可自动重跑模型。RF-016/迁移24等待D的22和公共确认，27另排；本轮没有正式Case/Task/Evidence或课程执行。原件须在受控目录防带外覆写，正式确认须再次核验。合入仍待A/B公共评审；#63及课程资料由用户另外协调。

**交付补记（2026-12-01）：**上述8文件实现提交 `16a63a36df4c7ff023381ea666d3b3ab5f00bea1` 已推送 `feat/RF-015-candidate-persistence`，已建立 [草稿PR #72](https://github.com/Hanxx1/RuleFlow/pull/72)，未合并。PR DES已包含实际改动、298项验证、A运行器接入和A/B合入门槛；#63未变更。本补记仅更新真实交付状态，产品代码未再改变，不重复产品测试。

#### 2026-12-01 续：21号迁移接入正式运行器与启动验收

1. **任务信息** — C，RF-015。用户要求优先接好21并验证空库、v20升级和重复启动，D的22另行负责。只读远端核实 [#73](https://github.com/Hanxx1/RuleFlow/pull/73) 为本分支、head `5bdee0d`；#74公共运行器已合入main。fetch后在干净的原工作区 `RuleFlow-RF015-persistence` / `feat/RF-015-candidate-persistence` 执行 `git merge --no-commit --no-ff origin/main`，基线 `caff096`，自动合并无冲突。当前仅本地接入与验证完成，主线同步及新增改动均未提交、未推送，#73未更新、未合并；RF-015整卡未验收。
2. **技术实现** — 新增 `server/app/schema_upgrades/v021_candidate_storage.py`，按#74的 `Migration` 定义注册 `requires=(20,)`；既有payload抽出共用 `STATEMENTS`，六条完整SQL（含三个触发器）与归档DDL一致。业务持久化测试改为消费真实bootstrap，不再手工应用payload。新增 `test_candidate_migration_startup.py` 七项测试；公共运行器测试仅加独立注册目录的fixture前置隔离，保留原断言。更新 [接入说明](../C_RF015_CANDIDATE_STORAGE.md)。公共bootstrap/运行器/旧迁移、mobile和scripts相对main无改动，不加入22。
3. **设计与关键决策** — 采用A已合入的模块发现规范，避免维护第二个启动入口。SQL文本摘要与正式台账摘要分别保留：正式摘要覆盖版本/名称/依赖/语句/检查，本次实际值为 `85ede3d7ac198e513e35676dffc0ec67c97fecc0f7034dd7930e3f99cc125b8c`。非空v20由原初始化（仅暂禁v21+）及真实API合成导入产生，不以删21新表伪造；验证全部旧表行、前20条台账、批次结果及原件hash。重复启动不改任何dump；台账插入失败整版回滚后可重试。
4. **遇到的问题及解决** — 首次沙箱fetch失败，正常本机权限成功。首轮定向61通过、2错误：合成邮箱example.invalid不被校验接受，修正为example.com；第二轮62通过、1失败为快照按repr排序与台账按版本排序不一致，统一比较顺序后通过，保留全部数据断言。首次全量672通过、14失败、6跳过，14项均为备份工具 `OUTPUT_IN_REPOSITORY`：实际探测发现 `C:/Users/Logic/.git`，默认用户Temp位于其下。未修改备份安全检查，改用Public Documents下新建随机测试临时目录，仅给测试进程设置TEMP/TMP，完整重跑通过。
5. **测试与验证** — Windows、既有 `../RuleFlow/.runtime/c-venv/Scripts/python.exe`，合成账户/原件及临时SQLite，无真实模型或私人库。最终完整命令：`python -X utf8 -m pytest server/tests -q -p no:cacheprovider --tb=short --disable-warnings`，**686 passed、6 skipped、5 warnings，53.20秒，退出0**。覆盖文件/内存空库初始化到21、非空20→21、旧数据/引用/原件保值、重复启动、候选及CAS决策重开恢复、真实payload/登记失败回滚与恢复、正式名称/摘要冲突拒绝，以及全部后端回归；跳过项按既有显式在线模型开关保留，未删除或新增skip来取绿灯。`check-api-contract.py`通过，指纹 `57fdbabc46aa98c2bac5380aab0ce2b9798c4451abea73fdc9ba0d7230e99546`；最终文档检查297目标通过（未查外链）、路径检查和8份Demo副本检查通过，diff空白检查通过。
6. **运行证据** — 本会话真实命令回执、七项新增启动测试、原31项存储测试和公共运行器测试；迁移发现探针实际输出version=21/name=candidate_storage/statements=6/requires=(20,)及上述台账摘要。最新main同步待本地提交，未产生新commit或PR变更；历史#72状态不替代本轮已核实的#73。原始Codex会话分享链接/导出待用户保留；无APK。
7. **未完成与限制** — 等用户确认提交推送后更新#73，独立评审后再合入；22未拉入或联验，不代表21/22联合通过。未接公开候选API、真实Provider或正式确认写入；RF-016/24、预算/幂等、27共享附件仍按原公共依赖推进。未执行前端、Android、真机或真实模型验收。

**提交授权补记：**用户随后明确要求“提交并推送”。本次沿原 `feat/RF-015-candidate-persistence` 分支提交主线 `caff096` 同步及上述21号迁移接入、七项启动测试、测试注册隔离和本人记录，推送以更新#73，不合入main。提交前核对暂存差异及空白检查；生产代码与前节686通过/6跳过的全量验证版本一致，不重复产品测试。另提供可直接用于PR的DES，未自行改写远端PR描述或发布评论。最终commit及推送状态以Git回执为准，前述未提交状态保留为开发阶段快照。

#### 2026-12-01 续：引用转换保留普通文本

1. **任务信息** — C，RF-015。用户要求开始最近模块开发，继续最近的候选持久化切片。开工前工作区干净；fetch 后 main 仍为 `caff096`，本任务本地及远端分支均为 `8941f17`。复用 `RuleFlow-RF015-persistence` / `feat/RF-015-candidate-persistence`，本轮修复保留本地，未提交、推送或合并；RF-015 整卡尚未验收。
2. **技术实现** — `server/app/services/notice_candidate_storage.py::_candidate` 原递归替换所有字符串和字典键，导致恰好等于局部引用别名的标题、摘要及规则值被改成来源引用。改为仅转换既定的 evidence_ids、evidence_quotes 的键和规则 AST evidence，覆盖规则、材料、任务、语义字段和日期。`server/tests/test_notice_candidate_storage.py` 新增两项回归：实际生成/发布/恢复链保留文本，以及嵌套规则、语义字段、引文和日期引用转换且输入不变。
3. **设计与关键决策** — 引用身份与普通文字按已存在字段语义处理，不按字符串相等猜测用途。引文值、AST 比较值及自由文本保持原样；不修改 AST 操作符、资格逻辑、DDL、台账摘要、公共 API/Provider、前端或 B/D 模块，无新依赖。
4. **遇到的问题及解决** — 沙箱 fetch 代理不可达，正常本机权限 fetch 成功。首次测试在 fixture 临时目录创建阶段报 WinError 3，未执行业务；创建忽略目录并在正常本机权限复跑后，新增链路测试真实复现 1 failed（标题由 block 别名变为 src）。修复后该测试通过，扩展断言后定向回归通过，未删断言或跳过失败。
5. **测试与验证** — Windows，复用 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`，合成模型、账户和隔离 SQLite。最终执行 `-m pytest server/tests/test_notice_candidate_storage.py server/tests/test_candidate_migration_startup.py server/tests/test_notice_candidate_service.py server/tests/test_notice_candidate_generation.py server/tests/test_notice_candidate_content.py -q -p no:cacheprovider --basetemp=.runtime/rf015-reference-regression --tb=short --disable-warnings`：**176 passed，5 项既有弃用警告**。`scripts/check-api-contract.py` 匹配原基准；`scripts/check-docs.py` 297 个本地目标、`scripts/check-paths.py`、`node scripts/check-demo.mjs` 8 份副本和 `git diff --check` 通过。本轮未重跑全量后端、前端或真实模型，不沿用上轮全量数字作为本轮结果。
6. **运行证据** — 本轮命令回执及上述两项新增测试；测试临时数据位于忽略目录 `.runtime/rf015-reference-*`，无真实资料、新 commit 或 APK。请保留本次原始 Codex 会话分享链接或导出，工作记录不替代原始证据。
7. **未完成与限制** — 修复仅适用于后续生成保存，不自动重写历史候选。公开候选入口、真实 Provider、预算/幂等及 RF-016 确认事务仍依原公共边界推进；未拉入 D 的 v22。公共结构合入与 PR 评审由 A/B 安排，未将本次普通开工指令视为新增公共协议获批或提交授权。

**本轮提交授权补记：**用户随后明确要求“提交并推送”。本次仅提交上述引用转换修复、两项回归测试和本记录，共三个文件，沿 `feat/RF-015-candidate-persistence` 推送。沿用本轮176项定向回归及静态检查结果，业务代码未再修改；提交号和推送状态以Git回执为准。提供PR DES，不创建或合并PR；前述未提交状态为开发阶段快照。

#### 2026-12-01 续：未支持条件的依据引用持久化修复

1. **任务信息** — C，RF-015。用户要求先推进最高优先级任务，继续候选存储收口。成功 fetch 后 main 为 `caff096`，复用干净工作区 `RuleFlow-RF015-persistence` / `feat/RF-015-candidate-persistence`，本地与远端任务基线均为 `b18fff8`。本轮为模块内部问题修复，保留本地，未提交、推送或合并；RF-015 整卡未验收。
2. **技术实现** — `server/app/services/notice_candidate_storage.py::_candidate` 补齐 `analysis.unsupported_conditions` 的既定引用转换，将 evidence_ids 和 evidence_quotes 的键保存为集合稳定 source ref。新增 `server/tests/test_notice_candidate_storage.py::test_unsupported_condition_refs_survive_publication_and_restore`，通过合成模型、真实导入、生成、发布及恢复检查引用可追溯、普通文本不被替换和资格保持 UNKNOWN。
3. **设计与关键决策** — 复用既有按字段转换逻辑；未支持条件同样需要真实来源引用，不能将临时模型别名保存为可追溯依据。条件值及引文正文保留原样。本轮未修改 DDL、迁移摘要、公共 API/Provider、资格引擎、前端或 B/D 模块，无新增依赖。
4. **遇到的问题及解决** — 代码走读发现该字段已在内容校验中接受并核验，但存储转换列表遗漏。先运行新增回归，实际得到 1 failed、33 deselected：持久化 evidence_ids 仍为 block:rf014 别名。补齐字段后相关回归通过，未删除或跳过失败断言。
5. **测试与验证** — Windows，复用 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`，隔离账户/SQLite/合成原件，无真实模型。修复后执行 `-m pytest server/tests/test_notice_candidate_storage.py server/tests/test_candidate_migration_startup.py server/tests/test_notice_candidate_service.py server/tests/test_notice_candidate_generation.py server/tests/test_notice_candidate_content.py -q -p no:cacheprovider --basetemp=.runtime/rf015-unsupported-green --tb=short --disable-warnings`：**177 passed，5 项既有弃用警告，14.63 秒，退出 0**。`scripts/check-api-contract.py` 匹配原基准；`scripts/check-docs.py` 297 个本地目标、`scripts/check-paths.py`、`node scripts/check-demo.mjs` 8 份副本及 `git diff --check` 均通过。未运行全量后端、前端、真实模型或设备测试。
6. **运行证据** — 本轮实际 RED/GREEN 命令回执及新增测试源码；合成临时数据位于忽略目录 `.runtime/rf015-unsupported-red` 和 `.runtime/rf015-unsupported-green`。新提交与 APK 不适用。请保留原始 Codex 会话分享链接或导出，工作记录不替代原始证据。
7. **未完成与限制** — 修复只影响后续生成保存，不自动改写历史候选。RF-015 公共结构合入仍由 A/B 安排评审；公开候选入口、真实 Provider、预算/幂等及 RF-016/24、D 的 v22 联验继续按既有依赖推进。本次开工授权不视为提交、推送或合入授权。

**提交授权补记（2026-12-02）：**用户明确要求“提交并推送”。本次仅提交上述未支持条件的引用转换修复、新增回归测试及本记录，共三个文件，沿 `feat/RF-015-candidate-persistence` 推送。提交前重新 fetch 并核对实际 diff，沿用业务代码未变的177项相关回归及静态检查结果，不将旧结果写成本轮重跑。提供可直接用于 PR 的 DES，不创建或合并 PR。最终提交及推送状态以 Git 回执为准，上方未提交状态保留为开发阶段快照。

#### 2026-12-02 续：#73 两项复审修复

1. **任务信息** — C，RF-015。按用户要求仅处理 [#73 最新复审](https://github.com/Hanxx1/RuleFlow/pull/73#issuecomment-7332791992) 的多短引保存和 v21 测试兼容问题。复用干净工作区 `RuleFlow-RF015-persistence` / `feat/RF-015-candidate-persistence`，基线及远端 PR head 均为 `70fd8e3`；成功 fetch 后 main 为 `2efecac`。本轮修复与测试完成，未提交、推送或合并。
2. **技术实现** — `_candidate` 仅拒绝相同稳定来源与相同短引的完全重复对。遇同一来源多短引，复用已有候选 JSON 的 `content_refs`（local_ref → source_ref_index）和 `quoted_sources` 保存对应关系；分析内保留已有候选局部别名，来源选择仍使用原稳定 `src:` ID。无多短引时保持既有输出。v21 测试按版本筛选定义并读取自身 name/checksum，旧数据比较投影旧列；新增合成后续迁移回归。
3. **设计与关键决策** — 不改 DDL、摘要、运行器或共享接口，无新引用系统/依赖。局部别名仅用于候选内短引绑定，正式确认仍须解析为正式 Evidence。只读核对 D 远端 `origin/feat/RF-038-task-evidence-migration` 的 `test_v022_task_evidence_scope.py::old_database`：双方用暂禁升级的真实 legacy bootstrap 创建 v20，并用旧列投影验证保值；本轮对齐该夹具口径，未宣称与 D 人工沟通或共同验收。
4. **遇到的问题及解决** — 沙箱下凭据/fetch 及测试临时目录受限；正常本机权限读取评论/fetch 成功。首次沙箱测试无结果，已中止，不计入通过；采用工作区忽略目录设置 TEMP/TMP 后定向测试通过。未修改测试断言来绕过失败。
5. **测试与验证** — Windows，复用 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`，合成模型、隔离 SQLite/原件。设置 TEMP/TMP 为 `.runtime/review-temp` 后执行 `-m pytest server/tests/test_notice_candidate_storage.py server/tests/test_candidate_migration_startup.py server/tests/test_migration_runner.py server/tests/test_notice_candidate_service.py server/tests/test_notice_candidate_content.py -q -p no:cacheprovider --basetemp=.runtime/rf015-review-final2 --tb=short --disable-warnings`：**162 passed，5 项既有警告，12.94 秒，退出 0**。覆盖文档行/纯文本同来源多短引保存恢复及人工决策、完全重复零写入拒绝、普通文本/短引/嵌套 AST 比较值保留、v20 升级/重复启动及后续迁移存在时 v21 台账验证。`git diff --check` 通过。未运行全量后端、前端、真机或真实模型。
6. **运行证据** — 本会话实际命令回执与上述测试源码；临时数据位于忽略目录 `.runtime/rf015-review-*`。无本轮新 commit 或 APK；请保留原始 Codex 会话分享链接/导出。
7. **未完成与限制** — D 的真实 v22 未拉入本分支，后续迁移测试使用合成探针，不作为 21/22 联验。未重写旧候选、扩展公开入口或提前实现确认通用机制。修改保留本地待用户确认提交推送，#73 远端尚未更新，合入仍需增量复审。

**本轮提交授权补记：**用户明确要求“提交并推送，更新远端”。仅提交上述两项复审修复、对应测试和本人记录，共四个文件，沿原 `feat/RF-015-candidate-persistence` 分支推送以更新 #73。提交前核对最终 diff；业务及测试代码与本轮162项通过的版本一致，本次不重复运行。提供增量修复 PR DES，不合并 PR；实际提交号与推送结果以 Git 回执为准，上述未提交状态保留为开发阶段快照。

#### 2026-12-02 续：最新主线同步与候选存储收口验证

1. **任务信息** — C，RF-015。用户要求依次开始优先链路开发；成功 fetch 后 main 为 `2efecac`，任务 head 为 `4ccb26e`。复用 `RuleFlow-RF015-persistence` / `feat/RF-015-candidate-persistence`，执行 `git merge --no-commit --no-ff origin/main` 自动合并，无冲突。合并及本次文档保留本地，未创建提交、推送或合并远端 PR。
2. **技术实现** — 同步最新主线的构建和索引核验增量；未新增候选业务代码。纠正 `C_RF015_CANDIDATE_STORAGE.md` 对同来源多短引仍被拒绝的过期说明，使其与 `4ccb26e` 实现一致。
3. **设计与关键决策** — 复用已存在的候选存储及 v21 注册，不重复实现，不提前引入 D 的 v22 或迁移24。RF-014 正式预览接入独立使用最新 main 工作区，避免混入本分支。
4. **遇到的问题及解决** — 默认 fetch 代理不可达，正常本机权限 fetch 成功。首次沙箱 pytest 无输出，已中止；改用本机权限及隔离临时目录得到真实结果。
5. **测试与验证** — Windows，既有 `../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest --rootdir=. --basetemp=.runtime/rf015-closeout-local server/tests/test_notice_candidate_storage.py server/tests/test_candidate_migration_startup.py server/tests/test_migration_runner.py -q -p no:cacheprovider --tb=short`：**70 passed，5项既有弃用警告**。覆盖同来源多短引、恢复与决策 CAS、竞争写入、旧库升级及故障回滚；未运行本分支全量后端、真实模型或设备测试。
6. **运行证据** — 本会话命令回执、既有测试源码及忽略目录 `.runtime/rf015-closeout-local`；本轮无新 commit／APK。原始 Codex 会话分享或导出待用户保留。
7. **未完成与限制** — RF-015 整卡及 PR 合入仍待独立评审。本地保留未提交的 main 合并；正式 HTTP 候选落库、RF-016、迁移24和真实 v21/v22 联验未实施，不把70项定向结果写作全链验收。

**提交授权补记（2026-12-02）：**用户明确要求本轮“提交并推送”。成功fetch后main仍为`2efecac`，RF-015远端仍为`4ccb26e`，未出现外部更新。完成此前保留的main合并，并纳入本轮同来源多短引说明纠正与收口记录；main既有构建／索引及其他成员记录仅随历史同步，不作为C本轮新增修改。代码与70项通过版本一致，不重复运行产品测试；文档304个本地目标、暂存／工作区diff检查已通过。本轮提交／推送SHA以Git回执为准，提供PR DES，不合并PR。后续共享方案随独立RF-014接入说明交付，未提前实施RF-016。

## 2026-11-22｜远端同步、进度复核与下一阶段建议

### 1. 任务信息

用户要求拉取最新代码、检查项目进度并明确下一阶段任务。本轮为 C 侧工程复核，不代领其他成员任务，不代表新增公共方案获批。当前分支 `docs/RF-013-form-context-preparation` 从 `00d70a9` 快进到 `origin/main` 的 `3bcd0d7`（27 个提交）；未创建提交、推送或 PR。

### 2. 技术实现

先检查规则、README、分支和未提交内容，再成功 fetch。原有四份文档修改、合成样例及未跟踪测试以 `pre-sync-20261122-RF013-local-work` stash 保存后恢复；仅一处 C 记录追加冲突，保留主线 H07 修复记录与本机 form-context 准备记录两段，已无未合并索引，恢复原未暂存状态。stash 备份保留。本轮未修改业务代码、数据库、公共 API 或 Android 配置；本节为新增工作记录。

### 3. 设计与关键决策

以源码和提交祖先关系核对现状：PR #18 的 H07 修复 `eef559b` 已进入主线；此前“仍开放”的描述仅为历史快照。CM-002 本机保存、CM-003 恢复/删除只读预览、CM-007 模拟核对、CM-005 账户日程网格以及 D 的兼容/时间样例已在主线；不据此宣布真实候选执行、独立 Task、跨端恢复或原生提醒完成。当前 `form-context` 路由仍不存在，独立 Task 及 Evidence 迁移仍需公共确认。

### 4. 遇到的问题及解决

沙箱内 fetch 首次因代理连接失败，正常权限重试成功。沙箱内 pytest 无输出，中止后改用本机权限、隔离临时目录及合成账户完成验证。首次完整集合额外出现看板最近更新排序、事项画像资格重算两项失败；两项定向连续三轮均通过，随后主线集合全量通过。非稳定失败原因尚未定位，不能认定已修复，不修改断言掩盖问题。

### 5. 测试与验证

Windows；现有 `.runtime/c-venv` Python 3.12.14；测试进程 TEMP/TMP 指向 `.runtime/progress-check-20261122/tmp`，不改全局配置。实际结果：

- `npm.cmd --prefix mobile test`：26 文件，164 passed。
- `npm.cmd --prefix mobile run build`：类型检查及生产构建通过，213 modules；保留 Vite CJS 弃用提示。
- `.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests -q -p no:cacheprovider --tb=short --disable-warnings`：237 passed、12 failed、5 warnings；10 项为本地未实现 form-context 的 RED 目标，均收到 404，另外两项见上节。
- 上述两项逐项指定 node ID 连续运行三轮：每轮 2 passed、5 warnings。
- `.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests -q -p no:cacheprovider --ignore=server/tests/test_form_context.py --tb=no --disable-warnings`：239 passed、5 warnings，25.34 秒。这里只排除未跟踪的 RED 准备文件，未跳过任何主线测试；不是当前含 RED 工作区全量通过。
- `check-api-contract.py`、`check-docs.py`（242 个本地目标）、`check-paths.py`、`node scripts/check-demo.mjs`（8 份副本）及 `git diff --check` 通过。

### 6. 运行证据

基线 `3bcd0d7c597defcf5ad471c4f053f3fbc84b389f`；本次命令回执与保留的同步前 stash。历史设备结论复核来源为 A.md、D_CM005_grid_proposal.md 与 D_public_interface_questions.md，不冒充本轮设备实测。无新 APK、模型调用、部署或设备证据；原始 Codex 会话分享链接或导出待保留。

### 7. 未完成与限制

以下为沿用既定分工和依赖的下一阶段建议，不变更团队日期或签认状态。11-20 门槛仍有缺口，11-29 真联调条件尚未全部满足。

1. C 优先与 B 核对 RF-011/013 的 URL、DTO、版本、引用失败及缓存规则，由 A/B 确认公共边界；获确认后实现只读来源链并使现有 10 项目标回归通过，补父引用、一致快照和零业务写入边界，再由 B 接账户填表。
2. C/D 分别列 RF-015 与 RF-038/039 的拟改表、外键、旧数据检查项；B 核 Evidence 消费，A/B 协调共享迁移负责人和顺序。在唯一公共决策表回填确认，不抢先迁移。
3. 确认后 C 按 RF-008/014/015 → RF-016～018 推进候选与单目标真实确认；D 提供独立 Task 后再接 RF-040、CM-006/007。先打通一条真实路径，再扩多项和部分失败恢复；模拟回执不能替代联调。
4. B 继续已有模板修正，推进 RF-012 保存/备份选择及正式草稿；A 协调 RF-006 未通过的登录恢复、RF-007 文件/提醒设备验收、统一版本和部署/模型条件。BUG-A01 历史暂缓状态保留，由 A 决定恢复处理，不在本轮擅自开工。
5. A 组织 CM-008 同版本联调；C 串来源、候选和课程，B/D 验各自执行器，记录越权、stale、重复请求、部分失败和未知结果查询。两个非稳定后端失败列入后续定位清单。本轮不宣称 11-20、11-29 或整卡验收通过。

## CM-007｜混合建议逐项核对与模拟结果（2026-11-17）

### 1. 任务信息

- 负责人 C；用户在下一阶段检查后要求“开始”，本轮执行推荐的界面／纯逻辑切片。已读取仓库规则、README、近期任务、课程及导入链；fetch 后主线仍为 `00d70a9`。新建 `feat/CM-007-mixed-review-preview`，与 CM-003 的 PR #16 独立，不包含其未合并代码。状态：合成样例核对与模拟结果子项已实现并验证，CM-007 整卡未完成；尚未提交、推送或创建 PR。
- 范围限定 C 模块与独立开发入口，不修改公共导入流程、主导航、正式候选协议、存储或执行器，不将开工理解为公共契约获批。

### 2. 技术实现

- 新增 `mobile/src/features/courses/mixedReviewModel.ts`：本页类型及 `reviewIssue`、`editMixedItem`、`simulateMixedReview`、`resolveSampleReceipt`。逐项选择／归属／内容／新增、更新、关联或忽略；变更内容、归属或操作清除旧确认。模型纯函数不修改原输入；成功与未知项不可编辑，成功不重放、未知先查询，前置成功后才模拟后继。
- 新增 `mixedReviewSamples.ts`：独立合成原文、两门秋季课程及同名春季课、要求冲突、疑似重复Task、校园事务、缺来源资料。每次新建独立对象，适用性保留 UNKNOWN 和缺字段；样例引用不是正式 EvidenceRef。
- 新增 `MixedImportPreview.vue`、`mixedPreview.ts`、`mobile/mixed-import-preview.html` 和14项 `mixedReviewModel.test.ts`；更新本模块 README。统一入口与 `?course=sample-linear` 课程上下文共用同一组件和模型，不按入口把全部建议归入当前课。
- 支持冲突前后对照、归属纠错、忽略、前置等待、部分失败后单项重试、未知结果查询、取消／刷新重置；明确显示模拟性质、未就绪能力和未写入。成功／未知用只读核对摘要，无可改写控件。
- 未改 API、数据库、Workspace、Provider、主应用路由／导入／课程页、B/D 文件或 Android；没有真实输入分析、上传、候选持久化、Case／Task／资料写入或新依赖。

### 3. 设计与关键决策

- 当前公共契约和 B/D 执行能力未定稿，先用可测试合成页面验证交互，不把模型当公共 DTO、回执协议或第二套正式 Task／候选系统。课程入口只是上下文，不是批量归属命令；同名跨学期按稳定样例 ID 区分。
- 缺原文／原句不符、归属无效、空白／超长内容、未确认冲突均拒绝模拟。关联／更新仅在同归属既有样例存在时可选；改变归属自动撤销不再适用的旧操作，内容编辑保留原句并提示重新核对。
- 独立建议可以部分完成，前置未成功（含忽略）不能带动后继；前置归属不一致／丢失／循环不执行。这里仅验证建议顺序，不创建 Task 依赖、不放宽原有依赖范围、不修改 S21 排程整笔回滚。
- 合成“响应丢失”表示结果未知，不能按失败盲目重试；样例查询确认首次成功且尝试次数不变。已成功项锁定；取消明确清空整个样例会话，不代表撤销任何真实已完成业务。

### 4. 遇到的问题及解决

- 浏览器脚本首次使用不支持的 `filter({checked:true})`，实际统计全部7个复选框导致断言失败；修正为 `input[type=checkbox]:checked` 后保留“默认未选”断言。
- 后续精确查找“处理方式”超时，嵌套下拉选项影响可访问名称；为归属、处理方式、内容及场景补明确 aria-label，按原断言重跑通过。
- 人工截图发现成功项的禁用原生下拉框显示空白，改为成功／未知项展示归属、操作、内容与确认前记录的只读摘要；对应验证要求调整为完全没有可编辑内容框且未知项仍能查回执，两尺寸完整重跑通过。未忽略页面错误或放宽业务断言。
- Browser plugin not available，沿前端测试技能复用 Playwright 1.62.1／Edge。前一切片已确认沙箱浏览器／服务互访限制，本轮直接通过工具批准在正常本机权限运行仅绑定127.0.0.1的服务与Edge，未重改系统设置。

### 5. 测试与验证

- Windows、既有 Node／Vitest／Playwright／Edge；`npm.cmd --prefix mobile test -- src/features/courses/mixedReviewModel.test.ts`：14项通过；`npm.cmd --prefix mobile test`：24文件150项通过。该分支不含 CM-003 的10项新测试，不能把150理解为含其测试的合并后总数。
- 14项覆盖样例隔离、空选不全选、独立操作与原输入不变、冲突门禁、缺来源／伪造原句、跨学期归属、编辑后重新确认、逆序前置处理、未选前置等待、无效／跨归属／循环依赖、单项重试与成功去重、未知先查询、忽略零执行、非法选择及空白／超长内容。
- `npm.cmd --prefix mobile run build`：最终类型检查及主应用构建通过，206 modules；默认构建未纳入新样例HTML。另用仓库外 `build-mixed-preview.cjs` 调用现有 Vite build API、指定独立HTML为输入，15 modules及样例JS/CSS产物生成成功；未改主配置或声称已部署。保留既有 Vite CJS 弃用提示。
- 仓库外 `check-mixed-review.cjs` 在 `http://127.0.0.1:5184/mixed-import-preview.html`、390×844与1280×900完整通过：默认未选、两入口上下文、跨学期改归属、变更操作后取消旧确认、冲突核对、来源缺失、独立部分失败／单项重试／成功不重复、UNKNOWN保留、未知不可编辑／先查回执、前置等待、空内容拒绝及取消重置。页面身份、非空、框架遮罩、控制台、横向溢出均通过，人工查看最终手机及桌面截图。脚本监测到业务请求0、Storage.setItem调用0、IndexedDB.open调用0；这些只证明此样例未接业务读写，不是正式存储／隐私全链验收。
- `scripts/check-docs.py`：212个本地目标通过；`scripts/check-paths.py`、`node scripts/check-demo.mjs`（8份样例一致）及 `git diff --check` 通过。未运行后端、真实AI、账户鉴权、正式候选／执行器、Android或真机测试，无APK。

### 6. 运行证据

- 仓库内模型、样例、组件、入口与14项测试；实际测试和构建输出见原始会话。
- 仓库外 `C:/Users/Logic/.codex/visualizations/2026/11/17/01a1e764-ce2d-7412-b594-f5124a379d1e/` 中有 `check-mixed-review.cjs`、`build-mixed-preview.cjs`、`mixed-preview-build/`、`mixed-initial-390.png`／`mixed-initial-1280.png`、`mixed-retry-390.png`／`mixed-retry-1280.png`。仅本机证据，未提交截图或打包产物。
- RF-013 未跟踪测试保留未改，SHA-256仍为 `66043c97597546d861d579733fe63321de6b9c2089014100510b637b20926ed5`。本轮commit／PR不适用；原始 Codex 会话分享／导出待 C 保存，工作记录不能替代。

### 7. 未完成与限制

- 本切片是独立开发样例，尚未接主应用路由、统一导入或课程详情，默认生产包不含样例入口；并非真实课程导入功能完成。主应用入口涉及公共文件时，先明确接入位置和范围再按规则协调。
- 无实际AI识别、用户输入解析、正式EvidenceRef、owner/revision及幂等协议、持久化候选或回执查询；真正的 Case 确认复用 RF-016，Task／资料由 D/B 提供，不以本页模拟器替代。
- 后续：CM-001／RF-002及008输出契约收口 → RF-014/015候选存储 → RF-016～018确认及真实回执 → CM-007消费者适配。可独立继续补充异常样例；联合写入、身份切换与恢复仍需B/D实码和共同评审。
- 未提交或推送，保留独立RF-013文件；提交须用户确认本切片范围。未向团队发消息或代写签认。

提交授权补记（2026-11-17）：用户审阅切片说明后明确要求“提交并推送”。本次授权范围为模型、合成样例、组件、入口脚本、独立HTML、测试、模块README及本记录共8个文件，推送至 `feat/CM-007-mixed-review-preview`。原RF-013未跟踪测试排除。上述未提交状态为验证阶段快照；实际提交号与推送结果以Git记录为准。本次不创建PR或合并主线。


### PR #17 冲突处理与补测（2026-11-18）

1. **任务信息** — C；用户要求处理 PR #17 冲突。在干净的独立 clone `RuleFlow-CM003-delete-preview` 复用工作区，切换至 `feat/CM-007-mixed-review-preview`（`7d64dea`），fetch 后将 `origin/main`（`a7d5986`）以 `--no-commit --no-ff` 合入。本地冲突已解决，尚未提交或推送；远端冲突待提交推送后重新核验。
2. **技术实现** — 仅人工解决本记录及课程模块 README 两处文本冲突，保留 CM-007 与 CM-003 恢复／删除只读预览的完整说明和记录。主线业务代码自动合并，未额外修改；README 待办从“删除影响预览”修正为“删除影响关联核验”，对应已存在只读预览的实际边界。
3. **设计与关键决策** — 合并主线而不重写 PR 历史；双方追加内容均保留。主线后端附件恢复及 Android FileProvider 更新保持原样，不重新设计公共接口或配置。
4. **遇到的问题及解决** — 两个分支在相同位置追加独立内容造成文本冲突；按章节保留双方内容并消除过时重复待办。无业务代码冲突。
5. **测试与验证** — Windows 既有依赖环境；`npm.cmd --prefix mobile test`：25 文件、160 项通过；`npm.cmd --prefix mobile run build`：类型检查与生产构建通过，213 modules。另在 mobile 目录以 Node ESM 调用现有 Vite `build`，输入 `mixed-import-preview.html`，输出 `.runtime/pr17-mixed-build/`：15 modules，独立 HTML/JS/CSS 构建通过；保留已有 Vite CJS 弃用提示。`python -X utf8 scripts/check-docs.py`（212 个本地目标）、`python -X utf8 scripts/check-paths.py`、`node scripts/check-demo.mjs`（8 份样例一致）通过；冲突索引已清空，差异空白检查通过。未重跑浏览器、后端或 Android 测试，本次人工变更仅文档。
6. **运行证据** — 本次真实命令输出、暂存合并差异及本机忽略目录 `.runtime/pr17-mixed-build/`；相对 `origin/main` 仍仅原 PR 的 8 文件存在差异。无新提交、APK 或远端成功回执；原始 Codex 会话分享／导出待 C 保存。
7. **未完成与限制** — 用户已于本轮明确授权“提交并推送，更新远端PR”，本次按授权提交此合并并更新 PR #17 描述；不合并 PR。实际提交号、推送结果及远端可合并状态以 Git / GitHub 回执为准。CM-007 正式接入、公共协议及原有真机验证限制仍适用。

## CM-003｜课程备份只读恢复预览（2026-11-17）

### 1. 任务信息

- 负责人 C；用户在近期任务总结后要求“开始开发”，本次执行建议的恢复预览纯逻辑与界面切片。基线为 fetch 后 `origin/main` / `00d70a9`，分支 `feat/CM-003-course-restore-preview`。状态：只读预览子项已实现并验证，CM-003 整卡未完成；未提交、推送或创建 PR。
- 公共恢复写入、删除影响及跨模块引用协议不在本次范围；本次开工不代替团队签认。

### 2. 技术实现

- 新增 `mobile/src/features/courses/courseRestorePreview.ts`：`previewCourseRestore` 复用既有 `upgradeWorkspace` / `validateWorkspace`，先校验 owner，再解析课程；按稳定 ID 对比新增、相同、冲突，保留档案、要求、来源和历史供对照。`summarizeCourseRestore` 仅计算选中范围的合并／覆盖预期及 100 门容量限制，不返回存储操作或调用保存。
- 新增 `CourseRestorePreview.vue` 和10项 `courseRestorePreview.test.ts`；在本模块 `CoursePreview.vue` 增加入口并更新提示，模块 README 补使用方法与限制。文件最多2 MB；初始不选课程，预览当前／备份内容、历史与预期数量，取消清空；身份变化、当前数据变化及卸载令异步读取失效。主应用比较当前 Workspace，独立入口仅比较内存样例。
- 未修改 Workspace 格式、备份导出／导入服务、公共导航、数据库、API、AI、B/D 模块或 Android；既有直接恢复门禁保持。只读使用已有存储接口，不提供恢复／删除写入。

### 3. 设计与关键决策

- 合并预期保留本机冲突；覆盖预期仅替换选中的同 ID 课程（包含其要求及历史），明确提示可能替换较新历史。名称不作为身份，未选课程、画像及旧课表不纳入写入范围。这是可评审的预览行为，不是已批准的恢复协议。
- v1/v2 备份按既有读取兼容规则预览，不从旧课表制造课程档案；旧版异常携带课程档案时拒绝静默丢弃。非法、跨 owner、未知版本、重复身份及无效要求拒绝；不泄露其他 owner 的课程内容或校验细节。
- 现有课程档案没有正式 Task／资料／时间规则关联字段，本次仅标明这些引用待核对，展示旧课表记录数量，不宣称完成失效引用核验、时段恢复或服务端原文件备份。

### 4. 遇到的问题及解决

- 默认 Git fetch 的本机代理不可达，沙箱禁代理后 DNS 线程启动失败；通过工具批准的正常本机权限、单次禁代理 fetch 成功取得 main，未修改 Git 全局配置。
- 沙箱 Edge 启动因 `TransactNamedPipe` 错误退出；正常本机 Edge 访问沙箱 Vite 超时。停止本次沙箱服务，以工具批准的正常本机权限启动仅监听 `127.0.0.1:5183` 的 Vite 后，相同浏览器脚本通过，没有降低断言。
- 人工查看截图发现读取后文件选择框被清空，改为读取时保留已选文件、关闭或数据变化时再清空；相同脚本两尺寸重跑通过。

### 5. 测试与验证

- Windows、既有 Node/Vitest、Playwright 1.62.1、Edge；Browser plugin not available，按前端测试技能使用已有 Playwright，不新增依赖。
- `npm.cmd --prefix mobile test -- src/features/courses/courseRestorePreview.test.ts`：10项通过；`npm.cmd --prefix mobile test`：24文件146项通过。覆盖同名跨学期、内容／历史冲突、合并及选中覆盖统计、输入不变、跨 owner、v1/v2、损坏／未知版本／过大／非法要求、重复身份、stale／身份变化、无效选择和容量超限。
- `npm.cmd --prefix mobile run build`：类型检查及生产构建通过，210 modules；保留既有 Vite CJS 弃用提示。
- 最终文件选择修正后重跑构建与同一浏览器脚本均通过；`scripts/check-docs.py`（212个本地链接／图片目标）、`scripts/check-paths.py`、`node scripts/check-demo.mjs`（8份样例一致）和 `git diff --check` 均通过。人工查看手机及桌面截图。
- 仓库外 `check-course-restore.cjs` 在 `/courses`、390×844和1280×900运行通过：实际页面新增合成课程、读取真实 IndexedDB 生成合成备份、文件选择、冲突对照、勾选／模式切换、取消及重开清空、跨 owner 不泄露、损坏／旧备份、并发修改后重读失效、合成身份切换清空。预览和取消前后序列化 IndexedDB Workspace 完全一致。页面身份／非空／框架遮罩／控制台／横向溢出检查通过；已人工查看手机截图。身份由合成 Pinia 状态切换，不是实际登录鉴权联调。
- 未执行后端、在线模型、Android、真机、恢复写入、跨端引用或删除测试，无新 APK。旧 RF-013 回归文件未运行、不纳入本切片。

### 6. 运行证据

- 仓库内预览源文件、10项测试及本次命令输出。仓库外浏览器脚本与截图：`C:/Users/Logic/.codex/visualizations/2026/11/17/01a1e764-ce2d-7412-b594-f5124a379d1e/check-course-restore.cjs`、同目录 `restore-preview-390.png`、`restore-preview-1280.png`；仅本机可访问，未提交截图、备份或用户数据。
- 原有未跟踪 `server/tests/test_import_recovery_guards.py` SHA-256 仍为 `66043c97597546d861d579733fe63321de6b9c2089014100510b637b20926ed5`，保留不改。commit／PR 不适用；原始 Codex 会话分享或导出待 C 保存，工作记录不能替代。

### 7. 未完成与限制

- 本次只完成课程备份只读预览；不提供实际恢复，含课程备份仍被旧导入门禁拒绝。删除影响预览、备份选中写入、恢复原子范围、时间／Task／资料引用检查及 B/D 执行回执待对应确认与实现。合并／覆盖预览不意味着这些协议获批。
- 预览校验整个备份的既有 Workspace 格式，任一非法记录会拒绝整份预览，不隔离恢复合法子项。外部引用均待核对，不显示核验成功。没有跨设备或真实鉴权验收，无法保证浏览器清理后的恢复。
- 下一步由 B 核 RF-012 备份范围、owner/revision和历史替换，D 核时间规则／Task影响，A/B协调恢复范围和写入协议后，再做确认写入及删除影响切片。未向团队发消息或代写他人签认；提交、推送待用户授权。

提交授权补记（2026-11-17）：用户审阅提交范围后明确要求“提交并推送”，授权将本次预览逻辑、组件、测试、课程页、模块 README 与本记录共6个文件提交并推送至 `feat/CM-003-course-restore-preview`。原 RF-013 未跟踪测试排除。上述未提交状态为验证阶段快照，实际提交号及推送结果以 Git 记录为准；本次不创建 PR 或合并主线。

### 2026-11-17 续：删除影响只读预览

1. **任务信息** — C；用户在远端进度与下一阶段建议后要求“开始开发”，本次落实 CM-003 删除影响只读流程。实际工作区为仓库旁独立 clone `RuleFlow-CM003-delete-preview`，分支 `feat/CM-003-course-delete-preview`，基于 PR #16 的 `1a1724e`；fetch 时 main 仍为 `00d70a9`。本子项已实现并验证，整卡未完成；本次未提交、推送、创建 PR 或合并。原 RF-013 工作区未修改。
2. **技术实现** — 新增 `mobile/src/features/courses/CourseDeletePreview.vue`，在 `CoursePreview.vue` 总览接入并更新模块 README。读取当前选中课程，展示档案／要求／依据文字／历史数量和要求范围；任务、时间规则、日程、提醒、排程草案与共享资料均明确待核对。仅本地展开／关闭；Escape 与关闭返回触发按钮。身份、课程内容、revision、加载或本机变更提示变化时关闭，stale 时禁用重新展开。未改共享类型、存储、API、数据库、导航、B/D 文件或 Android，无新依赖。
3. **设计与关键决策** — 现有课程没有正式跨模块关联字段，不猜测“无关联”或按同名匹配；仅列当前已读记录与待核验事项。不开放删除、解绑、恢复或模拟成功，不将文字依据当正式 EvidenceRef。沿用既有课程身份与 RF-012 保存边界，未新增公共协议或代写团队签认。
4. **遇到的问题及解决** — 托管 worktree 工具未返回且 Git 中未出现新 worktree，终止等待后改用独立本地 clone；沙箱 clone 的 MSYS 错误由批准的正常本机命令解决。沙箱 npm 离线缓存缺依赖，批准后使用本机已有缓存安装锁文件依赖成功。Browser plugin not available，使用既有 Playwright/Edge；沙箱 Edge 因 `TransactNamedPipe` 退出，正常 Edge 访问沙箱服务超时；停止沙箱服务后在批准权限下启动仅监听 127.0.0.1 的 Vite 并验证。桌面脚本首次在异步重读完成前判断 enabled 失败，改为等待原按钮启用后保留同一断言，两尺寸完整重跑通过；未放宽功能断言。
5. **测试与验证** — Windows、现有 Node/Vitest/Playwright/Edge。`npm.cmd --prefix mobile test`：24 文件 146 项通过；`npm.cmd --prefix mobile run build`：类型检查与生产构建通过，213 modules，保留 Vite CJS 旧提示。仓库外 `check-course-delete.cjs` 对 `/courses` 的 390×844、1280×900 验证通过：页面身份／非空／无框架错误遮罩、控制台无错误、无横向溢出；当前课程数量与历史、同名跨学期独立、未接关联保持待核对、关闭／Escape 焦点返回、本机变更禁用／重读、合成身份切换清空。预览前后所有 Workspace（包含另一个合成 owner）序列化完全一致，IDB put/add/delete/clear 调用 0，业务请求 0；实际登录鉴权未测。人工查看两尺寸截图，最终手机 context 启用 isMobile/hasTouch。`python -X utf8 scripts/check-docs.py`（212 个本地目标）、`python -X utf8 scripts/check-paths.py`、`node scripts/check-demo.mjs`（8 份样例一致）及 `git diff --check` 通过。未运行后端、在线模型、实际恢复／删除、跨模块或 Android 真机测试，无 APK。
6. **运行证据** — 本次工具命令输出及实际新增组件；本机证据目录 `C:/Users/Logic/.codex/visualizations/2026/11/17/01a1e8af-10a6-77f2-9e13-a3acf8338e0a/` 中的 `check-course-delete.cjs`、`course-delete-390.png`、`course-delete-1280.png` 及 `course-delete-viewport-390.png`／`course-delete-viewport-1280.png`。仅合成资料，脚本和截图未提交。commit/PR 不适用；原始 Codex 会话分享或导出待 C 保存，工作记录不能替代。
7. **未完成与限制** — 只读删除影响准备不等于实际影响查询完成。B 仍需核资料引用保护及 RF-012 删除／恢复范围，D 核 Task／规则／日程／提醒／草案影响，A/B 协调公共协议后才能实施正式操作；CM-003 实际恢复、删除及联合验收未完成。此分支包含 #16 前置，后续评审须注明依赖，并保留其他分支 C 工作记录和 README 的独立增量。

提交授权补记（删除影响切片，2026-11-17）：用户明确要求“提交推送，并且编写PR DES”。授权范围为本次删除预览组件、课程页接入、模块 README 与本记录共4文件，推送 `feat/CM-003-course-delete-preview`；准备 PR 描述，未授权创建或合并 PR。上述未提交状态为开发阶段快照；实际提交号及推送结果以 Git 记录为准。用户的默认附带 DES 偏好另写入仓库外本地 AGENTS.md，不纳入项目提交。

## CM-001｜课程公共契约与混合输入样例（2026-11-10）

### 1. 任务信息

- 负责人 C；协作：D 提 Task/时间消费，B 提 Workspace/资料消费，A/B 协调公共评审。
- 目标：补齐课程身份、要求四态、来源历史及混合建议的 C 侧输入，使 CM-002 页面样例和后续跨模块评审有共同素材。
- 基线 `d1d8647`（2026-11-10 fetch 后与 origin/main 一致）；实际分支 `docs/CM-001-course-contract`（按用户纠正使用 CM 任务编号）。状态：**C 侧提案与合成样例已准备，待共同评审，CM-001 整卡未完成**。用户已授权提交并推送这两份文件；实际提交及远端状态以 Git 记录为准，本轮不创建 PR。
- 对应 [近期任务第5.4节](../../plans/SPRINT_01_TASKS.md#54-新增-cm-近期任务卡)；11-13 是共同确认检查点，不会到期自动批准。
- 2026-11-12 继续收口：复用上述分支及已存在的 [PR #9](https://github.com/Hanxx1/RuleFlow/pull/9)（首提交 `dc046af`），不新建提案分支。已获取最新 main `a408d0a` 并以 `git merge --no-commit --no-ff origin/main` 准备同步；本记录冲突已解决，保留原 CM-001 与主线 RF-013 全文。当前合并及本轮补充均**待用户确认后提交**，未推送、未更新 PR、未合并远端 main。下述技术意见为 C 的辅助审阅稿，未取得用户或团队正式签认。

### 2. 技术实现

- 本节是 C 的提案与操作矩阵；[cm001_samples.json](evidence/C_20261110/cm001_samples.json) 提供同名跨学期、一课两规则、要求四态、两课程＋普通事务、共享资料及8组评审场景的合成输入。JSON 中字段名仅用于样例表达，**不是已确定的 DTO、Schema、URL 或持久化格式**。
- 走读 `mobile/src/services/clientWorkspace.ts`、`timetable.ts`、`router.ts` 和 B/D 记录：Workspace v2 按 owner/revision 保存；旧 Course 同时含课程名及一条 weekday/startTime/endTime 规则，`expandCourses` 用旧 Course ID＋日期生成发生时段。当前没有可直接复用的独立学期/课程要求历史实体。
- 未修改正式业务代码、共享类型、路由、Workspace、数据库、AI、Android 或其他成员记录；未实现课程保存或新 API。
- 11-12 本轮主动修改仍仅本记录和 JSON 样例；JSON 升为 `c-course-input-20261112-v2`，增加 `d_review_alignment` 六条 C/D 对照预期，保留原八组 C 场景。最新主线已合入的 D 网格、RF-013 诊断及重试修复随基线同步出现，不是本轮新实现；本轮对其他文件的结果应与 `a408d0a` 完全一致。

### 3. 设计与关键决策

以下是 **C 推荐方案，等待对应消费者及 A/B 确认**。产品方向按开发指导第11节执行；正式决策状态仍以 [D 唯一公共决策表](D_public_interface_questions.md) 为准。本节提供输入，不是第二份已批准协议；评审结果由 D 写回对应 Q 行。

#### 课程身份与关系建议

| 对象 | C 建议的最小关系与版本边界 | 消费/待确认职责 |
|---|---|---|
| 学期 | owner 下稳定身份，显示名称与起止日期；修改名称不换身份，同一名称不作为唯一键。具体作息/周次基准由 D 定义 | B 确认 Workspace 保存/恢复，D 确认周次，A/B 审公共关系 |
| 课程档案 | 稳定课程身份引用一个学期；名称、教师/地点等普通字段与自定义字段分开。一课换名保持身份；跨学期同名保持独立，不用标题去重 | C 提案；B 审保存/迁移；D 消费课程身份；对应 Q01/Q08-d |
| 课程要求 | 课程下稳定要求身份；常用项固定展示（考勤、考试/评分、实验、分组、项目、作业），自定义项有独立身份；同名自定义项先提示用户，不自动合并 | C 实现要求交互，B 核 RF-012 版本保存；对应 Q02/Q10 |
| 上课规则/发生时段 | 课程一对多上课规则，每条规则有身份与版本；具体发生时段保留规则/日期/版本映射。课程档案不复制 D 的排程逻辑 | D 定义规则、取消单次/时区/唯一占用映射，C 消费编辑/影响；对应 Q04/Q08-d |
| Task | 引用 D 的同一 task_id；课程关联与 origin/case_id 分开，不制造 Case。建议首个切片每 Task 最多一个主课程，知识资料可多课关联；多课程共同作业的 Task 关联基数尚待共同决定，不能据此删减需求 | D 提接口，C 核来源/Review，B 核引用；对应 Q01/Q02，正式实现等 RF-038/039 |
| 资料 | 课程与已授权 Document/知识资料多对多关联；取消一课关联保留原件和其他课程关系 | B 实现 CM-004，C 对齐 RF-011/050；对应 Q02/Q05 |

**版本建议：**课程档案、要求历史、时间规则、候选操作分别表达实际依赖的版本，Workspace 整体 revision 继续作为存储并发保护；不把新的实体 revision 当成已有字段。写入检查期望版本，冲突时保留用户输入并重新核对。具体新增版本粒度、保存位置及事务边界归 RF-012/CM-001 评审，不能先改 Workspace v2。

**旧 Course 兼容建议：**不根据同名/同教师猜测合并。先逐条保留旧 Course ID 与原规则/依据，迁移预览让用户确认哪些规则属于同一课程及学期；保留旧 ID 到新课程/规则的映射，以免旧发生时段和备份引用失效。未能确认的记录保持旧课表能力，不隐式生成正式课程档案或 Task。D 评展开/占用映射、B 评升级恢复，迁移编号与合并顺序由 A/B 协调；本轮不迁移。

#### 要求四态与历史建议

| 显示状态（样例值） | 保存/显示含义 | 来源与确认要求 |
|---|---|---|
| 未记录（unrecorded） | 未提供有效要求；值可空，不展示为“无要求” | 可以没有来源；不能自动转为明确无要求 |
| 待核对（needs_review） | 提取歧义、冲突、来源缺失/失效，或尚未人工确认 | 保留可用原句、缺失原因和候选值；缺依据不补造行号 |
| 明确无要求（explicit_none） | 针对当前项明确声明不要求，不是空字符串 | 须用户确认并保存教师原文或用户声明；界面区分两类来源，不伪装官方依据 |
| 已确认（confirmed） | 用户已核对的当前有效内容，不等于学校审核通过 | 保存确认版本及来源；有来源的提取仍须确认，不由 AI 自动提升 |

状态文字是产品要求，英文值只是样例标签。新 AI 建议一律先进入待核对，不能直接改为后两态。简单编辑和复杂规则编辑使用同一份版本化内容；自定义字段不扩展 Rule AST 白名单、不执行表达式。小组只记录成员/分工和任务引用，不建在线协作权限系统；真实成员信息不进入公开样例。

历史建议按“旧值/状态/版本 → 新值/状态/版本＋操作者来源＋变更理由＋依据快照”追加。新通知先展示差异，不覆盖用户确认值；例如样例中的“闭卷→开卷”须并排显示双方依据并由用户采纳。原件失效时显示引用失效及历史摘要，不声称可以下载；是否使当前要求降为待核对及是否允许用户改为自身声明，需 B/C 在 RF-012 明确，不能篡改原确认历史。

#### 来源与老师任务的确认路径

1. 复用 RF-013 的授权来源读取和 Document/原行；本机用户声明保留明确 user_input 性质。样例 source/line ID 不是正式 EvidenceRef，不填进现有 evidence_ids。
2. 老师要求/任务先成为候选，用户明确选择目标课程及内容。课程详情只是可修改的上下文，不能把两课程＋普通事务全部默认写进当前课。
3. 通知 Case 路径继续复用 RF-016 与已有 Review 确认，候选 source_ref 经 owner、文档行和版本校验才映射为各 Case 的 Evidence；确认课程归属不等于确认行动或资格。
4. 无 Case 的课程任务由 D 的 RF-038/039 能力提供。C 建议单独确认老师原句及用户决定，由 D/C 共同确定同一 Evidence 模型如何绑定目标 task_id；在该协议未通过前不借用其他 Task/Case 的 Evidence、不创建假 Case、不把 source_ref 直接传入现有 Task API。
5. 来源/原件无效、老师要求不明和资格 UNKNOWN 分开提示；用户选择时间安排不能把 UNKNOWN 改为 TRUE。Task 截止、上课时间与执行日程分别管理，修改要求仅提示受影响任务/草案，不静默改时间。

#### 操作矩阵与混合执行边界

| 操作 | 确认前/取消 | 确认后的建议边界 | 版本、失败与消费者 |
|---|---|---|---|
| 新建/编辑课程、要求 | 页面编辑保留内存草稿，取消零正式写入；默认不调用 AI | 用户核对后按 RF-012 已确认保存策略提交；人工修改保留历史 | C 实现；stale 保留输入，跨 owner 拒绝；正式保存待 B/A/B 确认 |
| 混合导入/归属纠错 | 逐项选新增、更新、关联或忽略；有冲突另行核对；未选项不执行 | C 协调候选确认，Case 复用 RF-016，Task/资料委托 D/B；实际可用能力未就绪即显示待接入 | 保留操作标识、输入/目标期望版本及每项回执；具体 DTO/错误值待 Q10 |
| 确认与重试 | 没有执行回执不能报成功；取消不建 Case/Task/资料关系 | 独立操作分别执行；依赖项仅在前置真实成功且返回有效目标后执行 | 同键同内容复用成功结果，异内容冲突；成功项不重复执行，不覆盖后续人工值。传输超时先查回执；无查询能力记结果未知，不盲目重发 |
| 共享资料更新/解除 | 展示影响、版本及授权范围；取消不改原件 | B 执行关联/范围检索；课程解绑不级联删除共享原件，旧引用失效可见 | B 确认引用有效性；C 的 RF-050 不重复实现 B 课程关联 |
| 删除课程 | 先逐项展示要求历史、Task、时间规则、日程/提醒、资料关联影响 | 按用户选择委托 B/D；不能承诺本机/服务端统一事务。Task/日程默认不自动删除 | 保留每项已执行/失败/未执行结果；失败后不展示“全部删除成功”。恢复/补偿细节待 Q05/Q10 |
| 导出/恢复课程备份 | 告知包含档案/要求历史/规则/引用，不含服务端文件原件；恢复先预览 | 用户按明确课程范围选择合并或覆盖，不影响其他课程、画像或服务端原件 | 同名跨学期不合并；旧版/损坏/跨 owner 拒绝或按另审方案处理；离线引用待核对。具体范围/写入待 RF-012 |

操作标识建议沿用 RF-014～018 的同一机制，使用“候选身份＋操作版本＋具体目标”区分独立子项；更改归属/内容是新决策，不复用旧成功回执。具体键、摘要、保留期及回执查询接口仍须共同评审。**单项内部维持原事务原子性**，不得将混合输入的部分成功语义套到 S21 排程提交；排程中途失败仍整份回滚且可重试。

#### 样例与共同评审清单

合成输入及预期见 [JSON 样例](evidence/C_20261110/cm001_samples.json)，均未执行新契约：

| 样例 | 可复用内容 | 最少验证目标/对应决策 |
|---|---|---|
| C-CM-01 | 秋/春两门“线性代数” | 不误合并；Q01/Q08-d |
| C-CM-02 | 同一课程周一/周三两规则 | 两规则均保留；双来源同次占用不得重复计；Q04/Q08-d |
| C-CM-03 | 同一来源两课程作业＋摄影活动＋共享资料 | 逐项归属、更正/忽略、取消零写入；Q01/Q02/Q10 |
| C-CM-04 | 已确认闭卷与新开卷建议，另有要求四态 | 原句可追溯、不覆盖人工值、未知不变无要求；Q02/Q10 |
| C-CM-05 | 资料同时关联两课，删除其中一课后取消 | 展示影响、共享原件保留；Q05/Q10 |
| C-CM-06 | 旧备份、离线引用、其他 owner | 先预览冲突/失效，不自动覆盖/转移权限；Q05/Q08-d/Q10 |
| C-CM-07 | 独立执行项部分失败、断网后重试 | 失败可单独重试、成功不重复、依赖等待、单项原子；Q01/Q02/Q10 |
| C-CM-08 | owner 不符、stale、来源行不符、同键异内容 | 拒绝零写入且不泄露其他用户资料；Q01/Q02/Q10 |

评审时仍需把每种写操作的正常成功、拒权、stale、同键同内容、异内容、取消和注入失败回滚细化为具体请求/响应；本轮样例是输入和目标预期，不是这些接口已经通过的报告。

需要用户转达的具体确认（尚未发送团队消息）：

- **D：**确认课程/学期/规则身份分离，补规则发生映射与双来源去重；确认首切片 Task 课程关联基数及无 Case 老师任务的依据绑定/创建路径，沿 Q01/Q02/Q04/Q08-d/Q10 收口。
- **B：**确认本机课程档案/要求历史与 RF-012 的 owner/revision、退出、备份/恢复范围；确认资料多课关联及引用可见性。样例中 Document 只是引用，不证明原件已缓存。
- **A/B：**协调公共关系/权限/迁移及 RF-015 与 RF-038/039 顺序；确认旧课表逐条兼容/人工合并方案的范围，不以本节代签。
- **C 后续：**据实际反馈更新本条记录，由 D 回写唯一决策表；CM-002 固定样例页面可先消费这些合成输入，但正式保存、混合执行和 CM-003 跨模块恢复仍等对应确认。

#### 2026-11-12 对 D-CM-01～06 的 C 侧技术核对稿

核对对象为 `a408d0a` 中 [唯一公共决策表的六组样例](D_public_interface_questions.md#六组合成样例核对2026-11-11)（来自 [PR #12](https://github.com/Hanxx1/RuleFlow/pull/12)，提交 `0f25a99`）。PR #9 本次读取仍 open、未合并，讨论列表为空；未发现新增团队签认。本节“建议接受”仅表示提案在 C 业务侧的一致性判断，**待 C 用户审阅，不是 C／A／B／D 正式批准，不改变唯一表状态**。

| D 样例 / Q 编号 | 对应 C 输入与差异 | C 侧建议及明确确认点 | 仍需相关成员确认 |
|---|---|---|---|
| D-CM-01 / Q01、Q08-d | C-CM-01；两学期同名线性代数 | 建议接受。owner 下课程与学期分别有稳定身份；显示名不作去重键，改名不换课程身份。课程名/学期本身不生成 Task 或占用。跨学期沿用时由用户明确创建/关联，不沿用旧规则或证据 | B：Workspace 身份、版本及恢复；D：学期/周次与映射；A/B：公共关联、权限和旧数据兼容 |
| D-CM-02 / Q04、Q08-d | C-CM-02；原 C 周三为14:00–15:30，D 为14:00–15:00 | 建议接受 D 的本组合成钟点，JSON 周三终点同步改为15:00，只校正评审输入，不代表真实课程改时。两条规则分别有稳定身份，修改追加历史；生效且未取消的样例周，在已核验同次发生映射下周一/周三共2次占用。无映射标待核对，不按标题和钟点静默合并 | D：规则/日期/版本映射、冲突检查；B：本机revision；A/B：两端权威及冲突优先级。具体发生ID和恢复重映射仍未定 |
| D-CM-03 / Q01、Q02、Q07、Q10 | C-CM-03 原为“选择后取消”，C-CM-07 为部分失败；D 为确认 K1 作业及K2实验 | 建议接受，保留两条独立路径。取消路径仍零写入；确认路径明确选择线代作业/程序设计实验报告，归属逐项核对，Evidence/Task门禁具备且两项成功才期望2个Task，0个Case、0个日程占用。JSON另含共享资料建议，未选中也不关联。更改归属后须重新确认；课程归属选择不代替任务/行动确认，失败项可单独恢复 | D：无Case Task依据绑定、执行器及回执；B：来源消费；A/B：Q07新选择入口、版本/幂等/部分失败协议。不把旧空task_ids当作新“未选中” |
| D-CM-04 / Q02、Q05 | C-CM-05；新增 D 的“已有Task/日程”前提，未编造ID和钟点 | 建议接受。C负责列删除影响和逐项选择；预览/取消不变更任何课程、资料、Task、规则、日程或提醒。真正执行只消费获确认的B/D操作；保留K2关联和共享原件；单项失败保留准确回执，不报全部成功 | B：共享原件/引用保护；D：Task、规则、日程、提醒影响；A/B：解绑/删除、失败恢复和取消后的规则生命周期 |
| D-CM-05 / Q05、Q08-d、Q10 | C-CM-06；旧备份＋当前已改规则＋跨账户/失效引用 | 建议接受预览语义。跨账户引用拒绝且不显示私有详情；失效引用待核对、不补造Task；预览保留当前占用，不叠加旧时段。用户明确解决冲突并选范围后才能写；离线不伪称引用已核验。损坏包、越权子项是整包拒绝还是隔离合法子项，不在此默定 | B：RF-012 owner、合并/覆盖及备份范围；D：时间重算与草案失效；A/B：写入原子范围、ID重映射及部分失败处理 |
| D-CM-06 / Q02、Q06、Q10 | C-CM-07/08补充“周五已排、拟周四截止”路径；无确切日期/钟点 | 建议接受并澄清回执顺序。先核对截止原句/用户声明和受影响Task，展示新旧依据与冲突，用户未另确认排程时保留周五占用。未执行的新操作若stale则拒绝零写入；若同键同内容已成功则取原回执，不因重放再次改写。断网不等于失败，先查结果，查不到显示结果未知；归属/内容更改不能复用旧成功键 | C/D：非Case老师任务依据与确认；D：冲突/执行结果；A/B：幂等查重与版本校验顺序、键作用域、回执查询协议。异内容同键拒绝，传输重试不能覆盖后续人工值 |

**课程要求补充（Q02/Q10）：**沿用四态及追加历史提案；“用户已确认”不代表官方审核。AI无原句、来源失效/冲突时不得显示为可信确认结果。四态如何与当前值有效性共同表达、原件失效后是否降级，以及读取/编辑/备份的正式粒度，仍待 B/C 和 A/B 按 RF-012 确认。本轮不把样例内存模型直接升级为 Workspace schema。

**送 D 回写的范围（尚未发送）：**请按本节六行对应 Q01/Q02/Q04/Q05/Q06/Q07/Q08-d/Q10 记录 C 用户审阅后的实际意见；未获得意见的子项继续待确认。原 JSON 的八组 C 场景和新增六条对照均只是声明性验收预期，不能填入实际 Task ID、正式 EvidenceRef、执行回执或“已通过”。

**最近阻塞清单：**CM-002 正式保存等 B 的 RF-012 owner/revision/退出/恢复及课程/要求保存粒度；CM-006 等 D 的课程Task、规则/占用身份与公共协议；CM-007 等 RF-014～018 候选/确认和 B/D 执行回执；CM-003 等删除、恢复与跨端失败范围。对应未决项不阻止页面/纯样例继续，11-13 不会自动变为批准。

### 4. 遇到的问题及解决

- 旧 Course 是单条时段记录，不能直接把两个同名条目合并成课程。保留兼容与显式确认建议，未修改旧存储或发生时段 ID。
- 文档中的“未合并/三项缺口开放”是历史状态：当前基线已含 B/C 成果及 D 的三项排程修复、固定网格；本轮提案依最新代码，不重复开发。不将 D 局部用户确认扩大为团队协议签认。

### 5. 测试与验证

- 本轮仅有文档和合成 JSON，未执行新契约/课程业务、真实迁移、前端构建、浏览器、Android、在线模型或跨模块执行测试。
- **未执行测试。**本次未新增或运行产品功能测试；以下仅为文档/合成数据检查，不能证明推荐协议的执行行为。
- 用 `python -X utf8 -` 从标准输入运行只读 JSON 检查（完整命令在本次会话）：20个对象 ID 唯一，学期/课程 owner 一致，规则/要求/建议的课程引用存在，来源行真实包含所引原句，四种状态齐全，8组场景的输入引用存在，退出0。不向生产服务发请求，不产生业务回执。
- `python scripts/check-docs.py`：206个本地 Markdown 链接/图片目标存在，退出0；未访问外部 URL。
- `python scripts/check-paths.py`：活跃源码未出现工作站盘符/用户路径，退出0。
- `node scripts/check-demo.mjs`：8份现有离线样例副本一致，退出0；不是浏览器或 APK 验收。
- `git diff --check` 退出0；新增 JSON 另经上述解析/引用检查，人工阅读其实际内容。最终改动限于本条记录与合成 JSON，未新增生产依赖。
- **2026-11-12 补充：未执行测试。**本轮仅做文档与合成输入一致性验证，没有运行课程业务、接口、迁移、前端或设备测试。实际执行 `.runtime/c-venv/Scripts/python.exe -X utf8 <仓库外check-cm001-review.py> .`：PASS、退出0，20个输入对象ID唯一，学期owner一致，引用/原句有效，四态齐全，原8场景与新增6行对照完整，两项选中Task归属不同课程，D周一/周三钟点一致，取消路径保留。检查同时确认主线C记录全文保留、相对 `a408d0a` 仅两份提案文件不同。
- 11-12 另实际运行 `scripts/check-docs.py`：210个本地链接/图片目标存在；`scripts/check-paths.py`：通过；`node scripts/check-demo.mjs`：8份副本一致；`git diff --check` 和 `git diff --cached --check`：通过，均退出0。JSON预期不是实际Task/日程写入或协议通过结果。

### 6. 运行证据

- 本分支实际 diff、本条关系/操作矩阵及 JSON 合成输入；检查命令和输出在本次 Codex 会话。未生成 APK、截图、接口回执或真实文件备份。
- commit/PR、团队讨论或签认链接：待补充。请成员 C 保存本次原始 Codex 会话分享链接或导出；工作记录不能替代原始会话证据。
- 11-12 实际核对远端提案 `dc046af`／PR #9、主线 `a408d0a` 与 D 的 `0f25a99`／PR #12。只读检查脚本实际位于仓库外 `C:/Users/Logic/.codex/visualizations/2026/11/12/01a1ce77-130c-7842-a56d-f18286d84a19/check-cm001-review.py`，未随项目提交；其PASS与静态检查输出在本次原始Codex会话。本轮未新增commit/PR、未发送PR评论或团队消息，尚无用户/团队签认链接。

### 7. 未完成与限制

- 未实现 CM-002 页面、课程持久化/备份恢复、混合候选执行、独立 Task、知识多课关联或网格真实数据接入。本轮交付性质为 CM-001 的 C 侧设计与样例准备。
- CM-001 整卡需要相关成员按同一版本确认关系/操作及错误样例；确认前不进入高风险公共改动。本轮未更新 D/B 文件，也未修改三份团队计划或既有验收标准。
- 下一切片为 CM-002 档案/要求固定样例与编辑交互；先使用模块内展示模型，不接正式存储，不将其视为批准接口。正式导航若需改 `router.ts` 等公共文件，先声明范围并协调；不得为了页面可达提前迁移。
- 上述“下一切片”为11-10初稿安排；11-12已知 CM-002 固定页面切片 `c42da9b` 已在独立分支推送，本轮不合入该代码或复制其工作记录。当前下一步是 C 用户审阅本节六行技术意见，由相关成员共同确认并由 D 汇入唯一表；正式存储及执行仍按本节阻塞清单管理。
- 分支当前为**主线同步合并已解决冲突、待提交**状态（`MERGE_HEAD=a408d0a`）；这不是向main合并或PR已更新。保留本地独立 `server/tests/test_import_recovery_guards.py`，SHA-256仍为 `66043c97597546d861d579733fe63321de6b9c2089014100510b637b20926ed5`，不暂存、不提交。用户尚未授权本轮提交推送，待审阅后执行。
- 提交授权补记：随后用户明确要求“提交”，授权在本任务分支提交已解决冲突的主线同步与 C 侧对照稿；本次不推送或更新 PR，不合并远端 main。上述“待提交”为检查时状态，实际提交以本条记录所在 Git 历史为准。提交前检查无未解决冲突、无未暂存的已跟踪改动，暂存 diff 检查通过；除 C 记录与 JSON 外，其余同步文件均与 `a408d0a` 一致。

### 2026-11-12 PR #9 与 CM-002 主线的冲突处理

1. **任务信息** — C；用户明确授权仅解决 PR #9 冲突、提交并推送原分支 `docs/CM-001-course-contract`。起始提交 `284b77d`，fetch 后最新 main 为 `112094e`（已合入 CM-002／PR #13）。本轮不执行 PR 最终合并，不代表任何公共契约获批；实际修复提交以本记录的 Git 历史为准。
2. **技术实现** — 仅主动编辑本文件。合并 main 时仅有一处开头新增记录冲突，逐段保留完整 CM-001、CM-002 和主线全部 RF 记录；保留 main 的“11-10历史快照”标题及说明，去除冲突中旧标题的重复位置。JSON 样例原样保留，生产代码及其他成员文件均与 `112094e` 一致。
3. **设计与关键决策** — 未使用 ours/theirs 整文件覆盖；只组合冲突两侧新增章节并保留 Git 自动合并的共同正文。通过保存两侧原文并逐段比较验证历史保留，CM-001、CM-002、历史快照各出现一次。旧测试失败、通过及限制原文保留，不将历史状态改写为本轮验收。
4. **问题及解决** — PR #9 与 main 分别在文件开头插入 CM-001／CM-002，Git将相邻标题与共同正文判为冲突。解决后无未合并路径、无冲突标记；本地独立 RF-013 未跟踪测试另存仓库外备份，未暂存或修改。
5. **测试与验证** — **未执行产品功能测试。**本轮仅文档冲突修复。只读一致性检查通过：完整保留最新主线记录、20个合成对象引用和原句、四态、8组C场景与6行C/D对照。文档链接检查通过（212个本地目标），路径检查及8份离线样例副本一致性通过；普通/暂存diff检查通过。RF-013独立测试SHA-256仍为 `66043c97597546d861d579733fe63321de6b9c2089014100510b637b20926ed5`。
6. **运行证据** — 本次真实命令输出及Git合并diff；仓库外本机会话证据目录为 `C:/Users/Logic/.codex/visualizations/2026/11/12/01a1ce77-130c-7842-a56d-f18286d84a19/`，保存 `pr9-before-284b77d.md`、`main-before-112094e.md`、冲突标记快照、只针对实际冲突的处理脚本及 `rf013-before-pr9-conflict.py`。原始Codex会话分享或导出待C保留；未生成APK或业务回执。
7. **未完成与限制** — 推送后核对PR head与可合并状态，A最终审阅合并；未更改其他契约状态或实现任何功能。推送分支不等于合入main，CM-001仍受既有团队评审限制。

## CM-002｜课程列表、详情与编辑交互样例（2026-11-10）

### 1. 任务信息

- 负责人 C。用户恢复 CM 开发后，继续此前暂停的 `feat/CM-002-course-pages`，fetch 后快进至 `origin/main` 的 `65977de`；未混入 RF-013 文档分支提交。
- 状态：**固定样例页面与基础编辑交互已实现并验证；CM-002 整卡未完成，未实现正式保存。** 本次尚未提交、推送或发起 PR。
- CM-001 的 C 侧提案位于独立提交 `dc046af`、PR #9；它仍是待共同评审方案，不视为已签认。没有将该分支的记录复制覆盖当前记录。

### 2. 技术实现

- 新增 [课程模块说明](../../../mobile/src/features/courses/README.md)、`CoursePreview.vue`、`demoModel.ts`、`demoModel.test.ts`、`preview.ts`，独立入口 [course-preview.html](../../../mobile/course-preview.html)。展示模型仅供模块样例使用，不是公共 schema。
- 用户转达 A／相关成员已确认导航接入范围后，修改 `mobile/src/router.ts` 增加懒加载 `/courses` 路由，修改 `HomeView.vue` 将“常见问题”快捷按钮替换为“我的课程”，新增课程图标 `mobile/public/assets/icons/features/icon_courses.svg`。帮助入口保留，底部四个导航不变；课程页可返回工作台。
- 列表支持学期筛选、独立课程身份；详情四区为总览、课程要求、任务、资料。支持新增样例、编辑名称/学期/教师/地点/小组成员与分工、取消编辑。
- 常用要求固定展示考勤、考试与评分、实验、分组、项目、作业；支持自定义字段。区分未记录、待核对、明确无要求、已确认；确认/待核对需要内容和依据，明确无要求需要依据且不得混留要求内容。人工修改追加旧值和旧依据，不覆盖旧要求历史。
- 所有数据为合成样例及本页人工输入，仅存组件内存，刷新重置。不访问账户、Workspace、后端或正式课表，不创建 Task/Case/Document，不改数据库、共享接口及 B/D 模块。

### 3. 设计与关键决策

- 按近期任务允许的 A 类切片先做页面/纯逻辑，正式保存等待 CM-001/RF-012。开发入口可直接运行，不需要提前修改主应用公共导航。
- 导航最初等待协调，随后用户明确答复“已确认，可以接入路由和工作台入口”，据此实施上述两个公共文件的最小改动；这项确认不扩展为 CM-001/RF-012 存储及公共协议签认。
- 任务/资料区明确“未查询”，不将消费者未接入显示成“没有任务/资料”。上课规则只说明等待对接，不重复实现 D 的排程占用。

### 4. 遇到的问题及解决

- 首次浏览器验证的功能断言均走通，但控制台出现缺省 favicon 的 404，最后健康断言失败；在独立入口补 data 图标后按原断言完整重跑通过，未忽略控制台错误。
- 主应用导航检查也发现 `http://127.0.0.1:5174/favicon.ico` 缺失，错误 location 已核实；当前主入口未配置图标且没有该静态文件。未改动主入口或扩大为全局资源修复；导航脚本严格的“无控制台错误”断言仍失败，不能声称主应用全部浏览器检查通过。
- 沙箱内本机 HTTP 访问报套接字权限错误，改用获工具批准的本机 Vite/Edge 运行验证；没有关闭业务安全检查。

### 5. 测试与验证

- `npm.cmd --prefix mobile test -- src/features/courses/demoModel.test.ts src/features/planning/ScheduleTimeGrid.test.ts src/views/GuideView.test.ts`：3 文件、18 项通过，其中新增模型测试 4 项覆盖跨学期身份、历史保留、未知/无要求门禁和重新打开样例。
- 导航接入后重新运行上述 18 项测试及 `npm.cmd --prefix mobile run build`，均通过；构建实际生成 `CoursePreview` 的 JS/CSS 懒加载块，主应用构建已包含课程样例页。独立课程预览 HTML 不作为单独生产入口，构建通过不表示已部署或正式存储已完成。Vite CJS 弃用警告仍存在。
- Browser 插件不可用，使用已安装 Playwright 1.62.1 + Edge 无头模式；URL 为 `http://127.0.0.1:5174/course-preview.html`，视口 390×844、1280×900。
- 实际走通学期筛选→同名春季课未记录→秋季课要求编辑→展开原始依据历史→阻止带内容的“明确无要求”→取消→新增自定义字段→任务/资料提示→取消档案编辑→新增下一学期同名课→回列表→刷新重置。两个尺寸无横向溢出；有页面标题/正文，无 Vite 错误覆盖层，无 pageerror/console error。
- 接入导航后重跑独立入口完整交互脚本，仍 PASS。另用 `check-cm002-navigation.cjs` 检查主应用 390×844／1280×900：工作台四个快捷按钮、帮助入口可达、课程图标加载、点击进入 `/courses`、详情要求区、返回工作台、直接访问/刷新 `/courses`、保留四个底部导航等断言通过；无横向溢出、无错误覆盖层和 pageerror。**脚本最终退出 1**，唯一 console error 为前述主应用 favicon.ico 404，保留失败断言，未报告全部通过。
- 未执行全量前后端回归、正式持久化重开或 Android 真机测试；浏览器仅验证合成样例。

### 6. 运行证据

- 仓库外本机会话证据目录：`C:/Users/Logic/.codex/visualizations/2026/11/10/01a1c334-39e1-7a90-bd33-02770c634d0a/`，实际生成 `check-cm002.cjs`、`cm002-mobile-list.png`、`cm002-mobile-requirements.png`、`cm002-desktop.png`；未随项目提交，其他设备不可直接访问，需共享时另行归档。
- 导航验证另生成同目录 `check-cm002-navigation.cjs`、`cm002-home-entry.png`、`cm002-integrated-requirements.png`；脚本失败输出包含 favicon 错误地址及断言，未抹去失败证据。
- 上述命令输出及 Playwright PASS 输出在本次 Codex 原始会话中。原始会话分享链接/导出归档：待补充，成员需保留。提交和 PR：待补充。

### 7. 未完成与限制

- 未接入日程网格点击、正式档案及要求存储/备份/恢复、真实 EvidenceRef、正式档案修订记录、快速/复杂规则编辑分层、小组作业真实关联及 B/D 消费者；样例来源不可用作真实业务证据。主应用 favicon 404 在下述 11-12 补测中已处理。
- 正式保存后的重开/账号切换/权限/revision/历史不覆盖仍待 CM-001/RF-012 实施后验证；内存样例刷新重置不能代替这项验收。
- 下一步审阅已接入的页面交互；取得对应契约确认后实现持久化切片。RF 的本地 `server/tests/test_import_recovery_guards.py` 原样保留，未修改，不属于本 CM 切片。

### 2026-11-12 页面切片收口与补测

1. **任务信息** — C；继续 `feat/CM-002-course-pages`，安全快进基线至 `a408d0a`。固定样例页面切片已完成本轮验证、待交叉评审；CM-002 整卡未完成。未提交、推送或创建 PR。用户明确转达 A／相关成员已确认允许在公共 `mobile/index.html` 补充 favicon 声明，该授权不扩展为正式存储或公共契约确认。
2. **技术实现** — `demoModel.ts` 增加仅用于样例的 `CourseProfile`、`profileHistory` 和 `updateCourseProfile`；保留旧名称、学期、教师、地点、小组，课程 ID 和要求/依据保持不变，相同内容保存不增加历史。`CoursePreview.vue` 在总览展示档案旧值，`demoModel.test.ts` 新增两项历史/校验回归。更新模块 README 和独立入口注释；`mobile/index.html` 复用独立样例入口的 `data:,` 空图标声明以阻止缺省 favicon 请求，无新增品牌图标或依赖。
3. **设计与关键决策** — 档案历史继续只存在组件内存，刷新重置，不声称正式审计或持久化完成。未修改 API、数据库、Workspace、Provider、B/D 模块或 Android。主线更新前以具名 stash 保存三份原有已跟踪改动；恢复时 C 记录发生内容冲突，合并保留 CM-002 与主线 RF-013 全部记录；stash 仍保留作备份。RF-013 未跟踪测试原样保留，不纳入课程切片。
4. **问题及解决** — Git fetch 因本机代理不可达失败，GitHub 只读提交查询确认最新主线仍为 `a408d0a`，使用已获取的 `origin/main` 快进。沙箱 Edge 启动时命名管道错误退出，正常本机权限下 Edge 无法访问沙箱 Vite；停掉本轮启动的沙箱服务，以工具批准的正常本机权限重新运行 Vite 和相同浏览器脚本后通过。未修改业务校验或降低断言。历史 favicon 控制台失败已由本轮相同导航脚本完整重跑关闭。
5. **测试与验证** — 在 Windows、既有 Node/依赖环境运行 `npm.cmd --prefix mobile test`：**22 文件、123 项通过，退出0**（课程模型6项）；`npm.cmd --prefix mobile run build`：类型检查及生产构建通过，204 modules，退出0，仍有既有 Vite CJS 弃用提示。Browser 插件未提供（Browser plugin not available），使用已有 Playwright 1.62.1／Edge，Vite 地址 `http://127.0.0.1:5174`。运行仓库外 `check-cm002.cjs` 和 `check-cm002-navigation.cjs` 均 PASS／退出0，覆盖学期隔离、四区、要求编辑/原依据保留、无要求门禁、自定义字段、取消/新增、档案两次修改与不变保存、要求未被覆盖、刷新重置、首页四入口/帮助/课程图标、往返/直达/刷新和底部导航。390×844、1280×900 无横向溢出、Vite 错误覆盖层、pageerror 或 console error；已人工查看手机首页及档案历史截图。未运行后端全量、真实账户存储/网络/模型、Android 或真机测试，无新 APK。
6. **运行证据** — 本轮脚本及截图实际位于仓库外 `C:/Users/Logic/.codex/visualizations/2026/11/12/01a1ce77-130c-7842-a56d-f18286d84a19/`，包括 `check-cm002.cjs`、`check-cm002-navigation.cjs`、`cm002-profile-history.png`、`cm002-home-entry.png`、`cm002-integrated-requirements.png`、`cm002-mobile-list.png`、`cm002-mobile-requirements.png`、`cm002-desktop.png`。仅本机可访问，未随项目提交；构建、123项测试和浏览器PASS输出见本次原始会话。原始 Codex 会话分享／导出待 C 保存，开发记录不能替代它。
7. **未完成与限制** — 正式保存与重开、owner/revision、真实 EvidenceRef、备份恢复及 B/D 真数据联动仍待 CM-001/RF-012 对应决策与实现；未改写他人的唯一公共决策表、未将 PR #9 或 #12 当作课程契约已批准。后续先交叉评审当前页面切片，同时按 D-CM-01～06 收口 C 的课程身份/确认流程意见，再进入获确认的持久化切片。

补充静态验证：使用既有 `.runtime/c-venv/Scripts/python.exe -X utf8` 运行 `scripts/check-docs.py`（207个本地链接/图片目标）、`scripts/check-paths.py`，以及 `node scripts/check-demo.mjs`（8份副本一致）和 `git diff --check`，均通过。最终无未解决的 Git 冲突、无暂存内容；独立 RF-013 测试文件 SHA-256 前后均为 `66043c97597546d861d579733fe63321de6b9c2089014100510b637b20926ed5`，确认未修改。

提交授权补记（2026-11-12）：用户已审阅页面切片说明并明确要求“提交推送”。上述“未提交/推送”为验证阶段状态；本次仅交付 CM-002 的页面、模型、测试、入口及本记录，排除独立 RF-013 失败回归文件，不创建 PR 或合并。实际 commit 与远端分支状态以 Git 历史和推送结果为准。

### 2026-11-14 快捷／完整要求编辑切片与保存方案建议

1. **任务信息** — C；用户要求开始开发。基于已获取的 `origin/main` / `58224fd` 创建 `feat/CM-002-requirement-editing`，完成模块内文本编辑分层，CM-002 整卡未完成。未提交、推送或创建 PR。用户先表示保存方案已确认，随后询问推荐方案，尚未提供可实施的具体存储决策；下述保存方案仍是建议，不代写团队签认。
2. **技术实现** — 修改课程模块 `CoursePreview.vue`、`demoModel.ts`、`demoModel.test.ts` 和模块 README。快捷／完整编辑共用草稿，切换不丢输入；完整方式提供更大的多行文本框及修改前／本次输入核对。保留四态和依据门禁、取消零修改，保存后按原换行显示；相同内容保存不新增历史，要求和依据各限制 2000 字。新增两项模型回归，无新增依赖。未修改 Workspace、账户、数据库、API、公共导航或 B/D 模块。
3. **设计与关键决策** — 完整编辑仍是文本整理和对照，不解析或执行 Rule AST、不生成 Task。持久化建议：复用 IndexedDB Workspace 的账户隔离和事务 revision 校验；新增独立课程档案身份，保留现有承载时段的 `Workspace.courses`，由 D 后续关联；课程档案或要求更新与相应旧值历史原子保存。先沿用退出清除账户本机数据策略，并在退出前提示备份；样例与正式数据分离。正式实现须评审 Workspace 版本升级、旧数据兼容及引用关系；本期优先保存／重开，恢复预览及删除影响归 CM-003。该建议尚未实施，历史不承诺防篡改，owner 不替代服务端授权。
4. **遇到的问题及解决** — 再次 fetch 因本机代理不可达失败，使用上一轮成功 fetch 的主线，未声称再次取得最新远端。沙箱 Edge 因 `TransactNamedPipe` 退出；经工具批准，以正常本机权限运行 Edge 后发现无法访问沙箱 Vite，停止该服务并以同权限启动仅绑定 `127.0.0.1:5182` 的 Vite。首次交互脚本在精确查找文本框名称时失败，定位为字数提示加入 label；将计数设为描述、显式保留字段名称。后续精确查找状态选择器同样失败，补充明确名称；相同断言完整重跑通过，没有放宽断言。
5. **测试与验证** — Windows、既有 Node / Playwright / Edge。实际执行 `npm.cmd --prefix mobile test -- src/features/courses/demoModel.test.ts`：8 项通过；`npm.cmd --prefix mobile test`：22 文件、125 项通过。最终 `npm.cmd --prefix mobile run build`：类型检查及生产构建通过，204 modules，保留既有 Vite CJS 弃用警告。浏览器使用 Playwright（Browser plugin not available），在独立开发入口 `/course-preview.html`、390×844 与 1280×900 两个视口验证：页面身份及非空、无 Vite overlay、草稿切换、修改前后对照、取消、无要求门禁、多行保存及旧依据保留、无变化保存、刷新重置、无横向溢出、无 pageerror/console error，均 PASS。已人工查看手机完整编辑截图。未执行主应用导航回归、后端测试、真实账户保存／模型、Android 或真机；无 APK。
6. **运行证据** — 仓库外脚本 `C:/Users/Logic/.codex/visualizations/2026/11/14/01a1d7ce-22af-7812-bb5d-dc4caabc9cda/check-requirement-editor.cjs`，截图同目录 `requirement-full-390.png`、`requirement-full-1280.png`。脚本、截图仅本机可访问，未随仓库提交；测试和构建输出见本次原始会话。原始 Codex 会话分享或导出待 C 保存。既有未跟踪 `server/tests/test_import_recovery_guards.py` 保留，不纳入本轮交付。
7. **未完成与限制** — 本切片仍是内存样例，刷新重置；正式 EvidenceRef、持久化重开、账号切换／退出、备份恢复、结构化复杂规则及 B/D 真数据联动均未实现。本轮只给保存建议，公共数据修改仍等用户转达具体团队确认结果；不将通用开工授权或“有什么好的方案”视为新方案已获批。提交前需用户确认改动。

收尾检查：`scripts/check-docs.py`（212 个本地链接／图片目标）、`scripts/check-paths.py`、`node scripts/check-demo.mjs`（8 份副本）及 `git diff --check` 均通过。独立 RF-013 测试文件 SHA-256 仍为 `66043c97597546d861d579733fe63321de6b9c2089014100510b637b20926ed5`，与既有记录一致。

提交授权补记（2026-11-14）：用户要求“提交编写PR DES”，本次提交范围为课程组件、模型、模型测试、模块 README 及本记录共五个文件，并提供 PR 描述。独立 RF-013 未跟踪测试继续排除；实际提交号见 Git 历史。本次不创建或合并 PR，未将保存方案建议改为已确认。

### 2026-11-14 本机课程正式保存切片

1. **任务信息** — C；用户要求开始下一阶段，并明确转达“已确认上述范围，可实施”：复用 Workspace、档案与旧课表分开、owner/revision 校验、历史原子保存、退出清理及旧数据迁移。确认来源为本次用户答复，未提供团队讨论链接；该确认不扩展至 Task、时间规则、知识库或服务端 Evidence 协议。fetch 后 `origin/main` 仍为 `58224fd`，创建 `feat/CM-002-course-persistence`；随后将已推送的前置编辑切片 `143a0f9` 快进纳入本任务分支，未合并 main。状态：本机保存／重开切片已实现并验证，CM-002 整卡未完成；未提交、推送或创建 PR。
2. **技术实现** — 从 `demoModel.ts` 提取无合成数据的 `courseModel.ts`，旧导入保留兼容再导出；`courseRecords.ts` 校验课程、要求及历史。`clientWorkspace.ts` 增加记录版本 v3 和 `courseProfiles`，原 `courses` 与旧占用逻辑不变；v1/v2 读取转换，显式保存时在原 IndexedDB revision 事务中写回。`CoursePreview.vue` 主应用读写当前身份本机数据、独立预览保持内存样例，新增异常／加载状态、冲突草稿保留及重新读取核对，切换身份清空旧编辑输入，卸载／身份失效的待提交写入被事务门禁拒绝。`router.ts` 更新本页标题；`MeView.vue` 增加退出清理确认；`ClientProfileView.vue` 仅更新备份／清理文案。更新既有 Workspace 测试版本预期，新增 `coursePersistence.test.ts`，无依赖、服务端或 Android 修改。
3. **设计与关键决策** — Workspace v3 为数据记录版本，不更改 IndexedDB 数据库版本／store。避免读取时自动写迁移，减少覆盖新数据风险；课表／画像仍由同一 Workspace revision 协调，其他页面变更可能使课程保存被拒绝，需重读核对。课程新旧值与来源文字同一次提交，不静默截断历史；100 门课、每课100项要求、每档案／要求500条旧值，超限明确拒绝。来源是本机用户声明，界面提示外部来源待核对，不伪造服务端 EvidenceRef 或向 Task 传入样例依据。沿用退出删除当前账户 Workspace，先提示备份。导出含课程及历史；CM-003 预览未完成前，旧直接恢复入口拒绝导入含课程的备份或覆盖已有课程，避免无预览写入；无课程旧备份保留原能力。
4. **遇到的问题及解决** — 沙箱 fetch 无法连接本机代理，通过工具批准的正常本机网络成功获取，主线无新增提交。走读发现旧 `validateWorkspace()` 会丢弃未知字段，故同时更新模型、校验、读写及备份路径，未只向旧记录追加课程字段。首次浏览器检查发现主应用文档 title 为空，在课程组件挂载／卸载时设置／还原标题后，相同页面身份断言通过。原“样例／刷新重置”提示按主应用与独立预览分开，避免真实保存界面显示错误状态。
5. **测试与验证** — Windows、既有 Node／Vitest／Edge。定向执行 `npm.cmd --prefix mobile test -- src/features/courses/coursePersistence.test.ts src/features/courses/demoModel.test.ts src/services/clientWorkspace.test.ts src/services/timetable.test.ts`：4文件27项通过。全量 `npm.cmd --prefix mobile test`：23文件136项通过；`npm.cmd --prefix mobile run build`：类型检查及生产构建通过，206 modules，保留既有 Vite CJS 弃用提示。新增11项覆盖 v1/v2 惰性迁移、重开与隔离、旧历史、非法数据零写入、陈旧版本、身份失效、模拟存储失败、恢复门禁和旧备份兼容。浏览器使用 Playwright／Edge（Browser plugin not available），Vite 仅绑定 `127.0.0.1:5182`，390×844、1280×900 验证主动保存／刷新、档案及要求历史、自定义字段、跨学期同名、取消零写入、冲突草稿保留／核对、无变化要求保存、合成账户切换／退出清理、真实 IndexedDB 并发一成功一拒绝、失效写入拒绝、旧v2首次保存升级及旧4条课表保留、样例不入账户数据，均通过，无 pageerror／console error／横向溢出或 Vite overlay。账号由本机合成 Pinia 状态提供，不代表真实登录／鉴权联调；未执行后端、真实模型、Android、设备或 CM-003 恢复验收，无 APK。
6. **运行证据** — 仓库内模型与测试；仓库外 `C:/Users/Logic/.codex/visualizations/2026/11/14/01a1d7ce-22af-7812-bb5d-dc4caabc9cda/check-course-persistence.cjs`，同目录截图 `course-saved-390.png`、`course-saved-1280.png`。浏览器脚本与截图仅本机可访问，未提交；命令结果见本次原始会话。原始 Codex 会话分享／导出待 C 保存。RF-013 未跟踪测试 SHA-256 仍为 `66043c97597546d861d579733fe63321de6b9c2089014100510b637b20926ed5`，保留并排除本轮交付。
7. **未完成与限制** — 尚无课程导入／恢复预览、删课影响、正式 EvidenceRef、B/D 真数据关联或跨设备同步；浏览器清理或退出会失去本机数据，本期导出可保管但含课程备份暂不能恢复。v3 备份不能由旧版 App 读取。本机旧值历史不等于防篡改审计；上限到达后拒绝新保存，不能无提示删旧历史。CM-001 其他决策不因此整体获批；前置 `143a0f9` 尚未合入 main，评审时应先合前置切片或明确审阅本任务包含的改动。提交／推送仍待用户授权。

补充收尾：退出确认补测最初通过脚本导入路由跳转后，URL 为 `/me` 但仍显示课程 DOM，按钮等待超时；保留该失败，不把路由导入当作真实页面交互。改用底部“我的”链接及浏览器返回后，同样两尺寸全链重跑通过，退出确认包含课程清理说明，取消后课程保留。仅“我的”页面账户摘要 HTTP 使用合成响应；保存、迁移和清理仍运行真实 IndexedDB。已人工查看最终手机首屏截图。`scripts/check-docs.py`（212个本地目标）、`scripts/check-paths.py`、`node scripts/check-demo.mjs`（8份副本）及 `git diff --check` 均通过。构建产生既有 LF/CRLF 提示，无 diff 空白错误。

提交授权补记（2026-11-14）：用户明确要求“提交推送并写DES”，授权将本次本机保存切片及本记录提交并推送至 `feat/CM-002-course-persistence`，提供 PR 标题和描述；实际提交号及远端状态以 Git 记录为准。范围共12个文件，排除独立 RF-013 未跟踪测试；不创建或合并 PR。

### 2026-11-28 续：已保存课程的未保存输入保护

#### 1. 任务信息

C；用户明确要求“先进行 CM 最近的模块开发”。基于现有可直接实施的 CM-002 本机课程页面，修复切换编辑项、分区及离页时静默丢失未保存输入的问题。fetch 后 main 为 `e2cd59d`，从该基线建立独立工作区 `RuleFlow-CM002-draft-guards`、分支 `fix/CM-002-unsaved-course-edits`。状态：正式课程入口与独立样例的输入保护切片已实现、自测通过，待评审；CM-002 整卡未新增验收结论。未提交、推送或创建 PR；先前 RF-014 文档工作区独立保留。

#### 2. 技术实现

新增 `mobile/src/features/courses/courseDraftGuard.ts` 与同目录 8 项测试，在 `CoursePreview.vue` 接入档案／要求／自定义字段的输入基线、放弃确认、主应用路由离开守卫和 `beforeunload` 提醒。统一编辑器清理，保存成功重置已保存部分，失败保留输入；同分区点击不关闭编辑器，保存要求后未添加的自定义字段继续受保护。账号变化沿原生命周期清除草稿与基线。新增 `scripts/test-course-draft-browser.cjs` 实际浏览器回归，更新课程 README 和本记录。未改 Workspace schema、服务端 API、数据库、公共 AI、路由配置、B/D 模块或 Android；无新项目依赖。

#### 3. 设计与关键决策

输入保护只存在页面内存，复用既有显式保存及 revision 冲突机制，不引入草稿存储。未修改输入或还原原值时不提示；用户拒绝放弃保持编辑位置和原输入。账户切换直接隔离旧身份，不询问将旧草稿保留到新账户。保存过程中不允许课程页内丢弃或路由离开，刷新注册提醒；浏览器终止或系统回收无法保证弹框或恢复。原课程 Task／资料区及删除／恢复只读边界保持不变。

#### 4. 遇到的问题及解决

沙箱 fetch 代理不可达，正常权限重跑成功。最初复用原前端依赖目录：相对目标错误、沙箱创建 junction 被拒，修正绝对路径并正常权限创建后，定向测试通过；首轮构建发现现有依赖目录缺少锁文件已声明的 `@capacitor/local-notifications`，不是本次代码类型错误。随后在新工作区运行 `npm.cmd --prefix mobile install --ignore-scripts --no-save --package-lock=false`，npm 将 junction 替换为新工作区的独立依赖目录，未改依赖清单或锁文件；最终构建通过。沙箱 Edge 启动失败；正常权限浏览器起初无法访问沙箱 Vite，将两者放到同一本机环境后回归通过。上述失败不计通过。

#### 5. 测试与验证

Windows，Node／现有 Vitest、Vue 与 Edge。实际执行：

- `npm.cmd --prefix mobile test -- src/features/courses/courseDraftGuard.test.ts src/features/courses/coursePersistence.test.ts src/features/courses/demoModel.test.ts`：3 文件、27 项通过，含新增 8 项。
- 依赖恢复后 `npm.cmd --prefix mobile test`：**43 文件、316 项通过**；`npm.cmd --prefix mobile run build`：vue-tsc 及 Web 生产构建通过，253 modules，保留既有 Vite CJS 弃用提示。
- 本机 Vite 仅绑定 `127.0.0.1:5186`，用 `PLAYWRIGHT_MODULE` 指向本机已有测试工具后执行 `node scripts/test-course-draft-browser.cjs`：通过。覆盖真实 `/courses` 新增及 IndexedDB 保存、取消拒绝保留、要求／分区／列表／路由切换拒绝保留、同分区不清空、真实 revision 冲突失败后保留与重读重试、已保存内容刷新重开、要求保存后自定义草稿仍受保护、确认放弃保留原记录、合成身份切换清空、独立样例及 390×844 窄屏无横向溢出；无 pageerror。刷新保护以可取消 beforeunload 事件验证，未声称所有浏览器／设备关闭时必定弹框。
- `scripts/check-docs.py`：274 个本地链接目标通过（外链未检）；`scripts/check-paths.py` 通过；`node scripts/check-demo.mjs`：8 份样例副本一致；`node --check scripts/test-course-draft-browser.cjs` 通过。已阅读实际组件 diff 和新增代码，`git diff --check` 通过，新增文件另行检查文本空白。未运行后端测试、真实登录鉴权、模型、Android 或真机；没有 APK。

#### 6. 运行证据

新增测试源码与浏览器脚本可复核，实际命令输出在本 Codex 会话。忽略目录 `.runtime/course-draft-browser/courses-mobile.png`（独立样例）与 `courses-desktop.png`（合成身份切换后的真实页面）已生成；手机截图已目视检查，未见裁切或重叠。截图仅为合成数据，不是跨成员／设备验收证据。未另存测试日志；原始会话分享链接或导出待成员保留。无提交／PR／APK。

#### 7. 未完成与限制

仅完成 CM-002 输入保护切片，不实现自动保存、进程回收恢复或跨标签页草稿同步；浏览器原生离开提醒受平台限制。真实账号登录／退出链和 Android 返回键／系统终止未验。CM-003 实际删除／恢复、CM-004 资料及 CM-006 Task／时间仍依赖对应公共契约与 B/D 实码，不将本次 UI 修复记为课程全链完成。不修改其他成员记录；本轮改动保留本地等待评审及提交授权。

提交授权补记：用户随后明确要求“提交并推送”。本次仅提交课程页面、草稿保护模块及其 8 项测试、浏览器回归脚本、课程 README 和本记录，共 6 个文件，沿 `fix/CM-002-unsaved-course-edits` 推送。原 RF-014 文档工作区和 `RuleFlow` 任务表改动均排除；提供 PR DES，不创建或合并 PR。前述未提交状态为开发阶段快照，最终 commit 与推送状态以 Git 回执为准。提交前复核实际 diff，业务代码未再修改，沿用本节已记录的 316 项前端测试、构建和浏览器结果，未重复执行产品测试。

### 2026-11-30 续：课程资料只读消费接入切片

#### 1. 任务信息

C；用户要求“开始推进”CM 真实业务接入。本轮基线为 fetch 后 `origin/main` `ea07cb6`，独立工作区 `RuleFlow-CM002-material-query`，分支 `feat/CM-002-material-query-consumer`。状态：C 侧可注入客户端的只读消费与界面已实现、自测通过；生产默认客户端和真实后端链未接，CM-002/004 整卡未完成。未提交、推送、创建 PR 或合并，原工作区未提交修改保留。

#### 2. 技术实现

新增 `mobile/src/features/courses/courseMaterialReadState.ts`、`CourseMaterialReadPanel.vue` 及同名测试文件；修改 `CoursePreview.vue` 资料分区，新增可选 `materialReader` 页面内部依赖。只消费 B 分支 `feat/CM-004-course-materials-core` / `68b098a` 的 list/search 形状；按稳定课程 ID 读取，区分未查询、读取中、空列表、失败与重试，显示资料／索引失效状态。上下文变化同步清空结果并使旧异步请求失效；检索输入变化也清除旧命中，无权资料不保留私有标题／正文。新增 `scripts/test-course-material-reader-browser.cjs`，更新课程 README。没有默认样例客户端，没有业务写入、公共 HTTP／DTO／数据库／迁移／公共 AI／Android 或 B/D 模块改动；未新增项目依赖。

#### 3. 设计与关键决策

B 的课程资料服务尚未接正式认证路由／迁移，不能调用全库搜索后过滤来声称课程授权已落实。因此本切片完成 C 拥有的读取／交互适配，保持现有主应用“未接入”事实；B 客户端可按结构注入，正式装配仍待公共方案确认。页面 owner 仅为消费上下文，认证和课程／Document 版本核验归服务端。Workspace revision 只用于本机失效，不冒充 B 的 scope_revision。前端额外拒绝不在已核验课程列表中的命中，不能代替后端授权；来源文字仅待核对，未构造正式 EvidenceRef。

#### 4. 遇到的问题及解决

沙箱创建依赖 junction 拒绝，正常权限创建后新增测试通过；复用的旧依赖缺少 main 已声明的 local-notifications、cfb、pdf-lib、pdfjs-dist、tesseract.js，初次生产构建失败。核验并移除本任务 junction，保持原依赖目录，按现有锁文件执行 `npm.cmd --prefix mobile ci --ignore-scripts --no-audit --no-fund`，安装239个包，未改清单／lockfile，最终构建通过。浏览器首次因沙箱 Edge 启动失败，随后正常权限 Edge 无法读取沙箱 Vite，首屏超时；将服务与浏览器放在同一本机权限环境后验证通过。Vite HMR WebSocket 仍被浏览器本机网络策略阻止，但测试 HTTP 模块加载和页面交互正常；未修改浏览器安全设置。

#### 5. 测试与验证

Windows，既有 Node、Vitest、Vue、bundled Playwright 和 Edge。实际执行：

- `npm.cmd --prefix mobile test -- src/features/courses/courseMaterialReadState.test.ts src/features/courses/CourseMaterialReadPanel.test.ts`：**2 文件21项通过**，其中状态测试18项、组件文本测试3项。
- 完整依赖安装后 `npm.cmd --prefix mobile test -- src/features/courses src/services/clientWorkspace.test.ts src/services/timetable.test.ts`：**10 文件85项通过**。覆盖课程档案／保存／草稿保护／备份预览／混合样例及本切片，不是全项目前端测试。
- `npm.cmd --prefix mobile run build`：vue-tsc 和 Web 生产构建通过，515 modules；有既有 Vite CJS 和大 chunk 提示。
- `node scripts/test-course-material-reader-browser.cjs`（`COURSE_TEST_BASE=http://127.0.0.1:5187`，`PLAYWRIGHT_MODULE` 指向本机 bundled Playwright）：**通过**。真实 Vue 组件＋合成注入客户端，检查列表／检索、无权内容隐藏、空结果、失败／重试、账号切换迟到响应、课程记录失效及320/390/1280px无横向溢出；无 pageerror。已查看390px截图。
- 同一服务运行 `node scripts/test-course-draft-browser.cjs .runtime/course-material-reader/draft-regression`：**通过**；真实 IndexedDB 合成课程新增／保存／刷新、未保存输入保护、版本冲突保留与重读、路由离开保护、账号切换及独立样例窄屏回归。
- `node scripts/check-demo.mjs`：8份样例副本一致。`scripts/check-docs.py`：274个本地链接／图片目标通过，未查外链。`git diff --check`、新增文件逐一 `git diff --no-index --check` 和浏览器脚本 `node --check`：通过。

以上没有真实课程资料 HTTP、服务端认证／迁移、真实模型、完整后端或 Android 验收，不沿用 B 的领域服务测试计作本轮通过。

#### 6. 运行证据

实际源码、测试和浏览器脚本，以及本次 Codex 会话命令回执；本机截图 `.runtime/course-material-reader/materials-390.png`、`draft-regression/courses-mobile.png`、`draft-regression/courses-desktop.png` 已生成，均为合成数据且未提交。基线 `ea07cb6`，无本轮 commit／PR／APK。原始 Codex 会话分享链接或导出待用户保留。

#### 7. 未完成与限制

主应用尚无 materialReader 装配，默认不会访问真实资料，不能宣称真实查询已上线。需要 B／A 确认认证客户端、课程登记及 list/search URL、scope_revision／Document 版本反馈、正式迁移和合入顺序；后续回到同一组件完成真实账号联调。当前只读 surface 不含关联、解绑、停用、恢复或回执写入，未替代 B 的完整客户端；不代写 D 的 Task／时间能力。CM-003确认写入、CM-006、CM-007正式执行仍按各自契约接入；本轮未修改其决策状态。

提交授权补记（2026-11-30）：用户明确要求“提交并推送”。本次仅提交上述课程页接入、只读组件／状态模块及其21项测试、浏览器脚本、课程README和本人记录共8个文件，推送 `feat/CM-002-material-query-consumer`。提交前复核差异，生产代码未再修改，沿用本节85项相关回归、Web构建、浏览器和静态检查结果；最终提交号及推送状态以Git回执为准。提供PR DES，不创建或合并PR；真实HTTP客户端／迁移／账号联调继续待接。

#### PR #63 撤权后的列表缓存修复（2026-11-30）

1. **任务信息** — C；按用户对 [PR #63](https://github.com/Hanxx1/RuleFlow/pull/63) 的可复现反馈，仅修复先可读、后搜索返回无权时仍展示旧标题的问题。基于 `a840024`，沿用 `feat/CM-002-material-query-consumer`；用户已授权独立提交推送，提交号以本次 Git 回执为准，待独立复核，不合并。
2. **技术实现** — `courseMaterialReadState.ts` 在搜索得到合法的 `unauthorized` 记录后，先用去除私有标题、摘要和依据的受限记录替换列表同 ID 的缓存，再拒绝该搜索结果；其他资料不受影响。新增状态回归，并在既有浏览器脚本加入无需手动刷新即移除原标题及“当前版本已核验”的断言。
3. **设计与关键决策** — 列表读取后权限仍可能撤销，明确无权反馈必须使列表缓存立即失效，不能只拒绝搜索命中。保留既有身份、课程、请求代次检查；不扩展与 B 重叠组件，不增加 API、DTO、迁移或正式客户端。
4. **遇到的问题及解决** — 新增回归在修复前实际失败：缓存仍为 `valid`，含旧标题、摘要和依据（18 passed、1 failed）。沙箱 esbuild 读取配置被拒，以正常本机权限运行测试；未改断言取绿灯。浏览器仍出现既有本机策略阻断 Vite HMR WebSocket 提示，HTTP 加载与用例正常，无 pageerror。
5. **测试与验证** — `npm.cmd --prefix mobile test -- src/features/courses src/services/clientWorkspace.test.ts src/services/timetable.test.ts`：10 文件 **86 passed**。`npm.cmd --prefix mobile run build`：vue-tsc 与 Web 构建通过（515 modules，既有 CJS／大 chunk 提示）。以本机 bundled Playwright、Edge 和回环 Vite 执行 `node scripts/test-course-material-reader-browser.cjs .runtime/course-material-reader/pr63-revocation`：通过，含撤权后旧标题与核验状态消失、无权响应不展示、320/390/1280px 和原列表／检索／身份失效回归。全部使用合成注入客户端，不代表真实 HTTP 认证联调；未执行完整前端、后端或 Android 测试。
6. **运行证据** — 本次测试命令回执、状态用例与浏览器脚本、PR #63。截图和服务日志位于忽略目录 `.runtime/course-material-reader/pr63-revocation/` 与 `.runtime/course-material-reader/vite-pr63*.log`，不提交。原始 Codex 会话分享／导出待保留。
7. **未完成与限制** — 正式 API、DTO、迁移及统一组件方案继续由 A/B 协调；本轮仅修复已明确反馈的缓存撤权问题，不宣称真实课程资料接入完成，无 APK。

### 2026-12-02 续：CM-002 课程资料失效状态与缓存同步修复

1. **任务信息** — C；用户确认开始上轮建议的独立页面消费修复。开工检查主线工作区干净，正常本机权限fetch成功，main仍`2efecac`；新建工作区`RuleFlow-CM002-material-invalidation`、分支`fix/CM-002-material-cache-invalidation`。本轮模块内部修复和自测完成，未提交/推送/创建PR；不表示CM-002/004正式HTTP链或整卡完成。此前`4a0693a`/`15e82dd`任务分支保持独立。
2. **技术实现** — 修改`mobile/src/features/courses/courseMaterialReadState.ts`：所有非valid列表/检索记录只保留身份、标题和状态，unauthorized继续改为受限标题；合法检索响应中的既有非valid状态在拒绝命中前更新本课程同ID缓存，撤销旧valid标记/摘要/依据。保留请求代次/上下文检查，列表外记录不新增，检索不自动提升失效记录。扩展`courseMaterialReadState.test.ts`15项和`CourseMaterialReadPanel.test.ts`6项，扩展`scripts/test-course-material-reader-browser.cjs`及课程README。仅六文件改动，未改组件模板、API/DTO、Provider、数据库、公共服务或B/D模块，无新增依赖。
3. **设计与关键决策** — 只沿用现有七种状态，不提前实施待确认pending_verification映射。维持原整次不可信检索响应拒绝语义，先同步已知失效状态以免列表继续声称已核验；其他有效条目仍可用于下一次检索。失效条目由显式刷新重新核验，后续搜索不能自动恢复。无效/重复/未知状态响应先整体校验，失败不部分修改缓存；前端限制不替代服务端权限或版本核验。
4. **遇到的问题及解决** — 首次沙箱离线npm安装因缺zlibjs缓存/EPERM失败；批准的正常本机权限使用既有缓存，独立工作区`npm ci --offline --no-audit --no-fund`成功安装239包，不共用/改动其他目录依赖。新增回归修复前实际**10 failed、24 passed**，显示列表仍valid并保留旧摘要/依据，及失效列表仍存正文；最小修复后转绿。浏览器有既有本机策略阻断Vite HMR WebSocket提示，HTTP组件加载/交互正常，无pageerror；未修改策略或TLS。依赖安装提示既有tar/glob弃用及安装脚本提示，未更新依赖。
5. **测试与验证** — Windows、既有Node/npm/Vitest/Vue。修复后两文件定向最初37 passed；补真实状态驱动的SSR组件渲染后**43 passed**。`npm.cmd --prefix mobile test`：**50文件417项通过**（新增21项）；`npm.cmd --prefix mobile run build`：vue-tsc和生产构建通过，523 modules，保留既有Vite CJS/大chunk提示。正常本机权限回环Vite`127.0.0.1:5198`，使用现有bundled Playwright/Edge运行`node scripts/test-course-material-reader-browser.cjs .runtime/course-material-invalidation`：**通过**；覆盖五种非撤权失效同步/旧命中清理、其他有效资料检索、最后有效资料失效禁用、跨课程迟到失效反馈、既有撤权/账号切换/空结果/失败重试及320/390/1280px无溢出。使用真实Vue组件和合成注入客户端，不是正式HTTP认证联调。人工查看390px缺原件截图。脚本语法、8份Demo副本、路径和diff检查通过；未执行后端/真实服务、真实账号、模型或Android测试。
6. **运行证据** — 本次真实RED/GREEN命令、状态/组件用例及浏览器脚本。截图位于忽略目录`.runtime/course-material-invalidation/materials-390.png`和`materials-invalid-390.png`，均为合成资料，不提交。无真实私人数据/密钥、commit/PR或APK；原始Codex会话分享链接或导出待用户保留。
7. **未完成与限制** — 无后台推送/轮询；只有服务实际返回合法失效状态时本地缓存才更新，不能从空检索/网络失败推断资料缺失。检索混有失效/范围不合法项时仍拒绝整次命中，保留其他有效资料可在后续请求继续检索。默认认证资料客户端、正式HTTP/迁移、B服务完整核验接缝仍按A/B确认推进，未实现新公共状态或代改其业务。仅本地修复成果，未获本轮提交推送授权。

**本轮提交授权补记（2026-12-02）：**用户明确要求“提交并推送”。再次fetch后远端main仍为`2efecac`；仅提交本节缓存修复、两份状态/组件测试、浏览器脚本、课程README及本人记录，共六文件，推送`fix/CM-002-material-cache-invalidation`。产品/测试代码未再修改，沿用本轮417项前端通过、生产构建及浏览器回归结果，不写成本次重跑；提交前补跑文档及空白检查。该分支直接基于main，可独立评审，不依赖尚未合入的CM-004两项分支；与B课程整合后仍需联验。提供PR DES，不创建或合并PR；具体提交号及推送状态以Git回执为准，上方未授权/未提交状态保留为开发阶段快照。原始Codex会话分享链接或导出待保留。

### 2026-12-02 续：CM-004 真实资料版本核验接入准备

1. **任务信息** — C；用户要求优先检查CM后明确“开始”，按建议推进CM-002/004课程资料真实接入。正常本机权限fetch成功，main仍为`2efecac`；新建独立工作区`RuleFlow-CM004-verification`、分支`feat/CM-004-material-verification`。本轮完成内部版本核验适配及公共接入评审方案，未提交、推送或创建PR；正式课程资料链与整卡未验收。
2. **技术实现** — 新增`server/app/services/course_material_verification.py`，`inspect_course_material_version`按owner读取Document、比较课程关系保存的revision/hash，再调用RF-050真实原件/元数据/片段核验；只对valid返回版本，同一SAVEPOINT内读取，保留外层事务。新增`server/tests/test_course_material_verification.py`共23项；新增[接入方案](../CM004_VERIFICATION_INTEGRATION.md)。未修改B服务、公共知识检索、API/OpenAPI、迁移、前端、Android或D模块，无新依赖。
3. **设计与关键决策** — 先完成C内部可独立验证的版本门禁。课程归属及关系授权仍由可信宿主/B负责，不把owner查Document误写成课程授权。旧索引无建索引元数据保持未知，坏关联/解析未就绪使用内部pending_verification；该状态不是已批准UI/HTTP DTO。核查B远端`b770bc5`后发现双回调会丢失完整核验原因，且主线页面不接受pending_verification、主线search尚无document_ids过滤；将B/C适配、迁移/元数据、正式URL/DTO、原件保护及装配范围写入具体提案，未代记团队确认。
4. **遇到的问题及解决** — 首轮沙箱61项均在临时目录setup阶段报WinError 3，未执行业务；创建忽略目录并按批准的正常本机权限复跑，既有38项通过、新增23项因测试夹具错误读取account返回值的id而setup失败。改用实际导入Document.owner_id，不改产品账户格式；最终六文件回归通过。新增文件空白检查仅有既有Git LF/CRLF提示，no-index退出1代表存在新增差异，未发现空白错误。
5. **测试与验证** — Windows、既有`../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`，实际命令：`-m pytest server/tests/test_course_material_verification.py server/tests/test_knowledge_index_verification.py server/tests/test_knowledge_service.py server/tests/test_knowledge_api.py server/tests/test_document_api.py server/tests/test_document_lines.py -q -p no:cacheprovider --basetemp=.runtime/cm004-verification-final --tb=short --disable-warnings`：**76 passed、5 warnings、9.70秒、退出0**，含新增23项。真实文本导入API/合成账户/隔离SQLite/临时原件，覆盖版本、字节/片段、缺原件/索引/元数据、越权零文件/metadata访问、异常清理和外层事务保留；读取前后dump与字节不变。OpenAPI匹配原指纹`57fdbabc46aa98c2bac5380aab0ce2b9798c4451abea73fdc9ba0d7230e99546`，8份Demo副本及路径检查通过，文档301个本地目标通过（不含外链）；新增三个文件逐一空白检查及原跟踪diff检查完成。未运行完整后端、B组合服务、正式路由/迁移、前端/浏览器、真实账号、模型或Android测试。
6. **运行证据** — 本轮实际命令回执、新增23项测试源码、内部模块与接入说明。合成临时数据在忽略目录`.runtime/cm004-verification-tests`及`.runtime/cm004-verification-final`；无真实校园资料/密钥、提交、PR或APK。原始Codex会话分享链接或导出待用户保留，工作记录不能替代原始证据。
7. **未完成与限制** — 主应用仍无真实客户端装配；本函数未调用B服务、不登记课程范围或检查课程成员关系，不提供检索/关联/解绑，不建正式索引元数据台账。HTTP URL/DTO、最终连续迁移编号及与B事务/原件保护的接入范围需A/B协调确认后实施，具体见方案；不将“开始”当作具体公共协议签认。B/D能力沿既有主责推进，CM-003/006/007未新增实现；未获提交推送授权，保留本地。

**提交授权补记（2026-12-02）：**用户明确要求“提交并推送”。再次fetch后main仍为`2efecac`；提交范围仅内部资料版本核验模块、23项新增测试、接入方案及本记录，共四文件，推送`feat/CM-004-material-verification`。业务和测试代码未再修改，沿用本节76项通过结果，不写成本轮重跑；补记后的文档检查302个本地目标通过。提供PR DES，不创建或合并PR；正式HTTP/迁移/B服务适配仍待具体公共范围确认。最终SHA与推送状态以本次Git回执为准，上方未授权/未提交为开发阶段快照。请保留原始Codex会话分享链接或导出。

### 2026-12-02 续：CM-004 B/C资料列表与检索组合验证

1. **任务信息** — C；用户明确要求“开始推进”前述B/C组合验证。fetch后main仍`2efecac`，B分支仍`b770bc5`；从已推送C提交`4a0693a`建独立工作区`RuleFlow-CM004-composition`、分支`feat/CM-004-material-composition`。本轮完成显式组合实验、诊断和可转达结论，未提交/推送/创建PR；正式课程资料链未验收。
2. **技术实现** — 新增`server/tests/cm004_composition_checks.py`18项，固定读取B的完整SHA `b770bc5a9b43318147972c3c2abf273b1519b9f8` 中两个资料/检索模块到pytest临时目录；私有加载并绑定B同提交检索依赖。测试子类仅覆写verify调用C内部完整核验，其余领域流程复用B；另用未覆写B验证两处状态诊断。新增[组合验证说明](../CM004_COMPOSITION_CHECKS.md)，仅更新本人原CM-002/004记录，未改生产代码/API/迁移/前端/B/D模块，无新依赖。
3. **设计与关键决策** — 尚未合入的B Git对象不成为默认测试依赖：文件采用显式命令收集，缺指定对象报错，无自动fetch或skip。完整verifier是测试接缝，不是B正式实现；领域草案表仅在隔离SQLite初始化。元数据仅注入测试中实际观察到的新索引记录，课程范围/权限仍由B处理；不拿全库命中做前端范围过滤。
4. **遇到的问题及解决** — 真实复现B双回调状态损失：字节改变返回pending_verification而非document_changed，全部片段丢失返回index_version_unknown而非index_missing。拟议测试接缝保留C完整状态，未越界修改B；两个诊断断言明确仅描述现状，不冒充产品验收。最初建分支名test/后在未修改文件前调整为feat/CM-004-material-composition，遵循本地类型命名。运行无特殊环境失败；使用已验证正常本机权限和本次独立临时目录。
5. **测试与验证** — Windows、既有`../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`。首轮显式组合15 passed、5 warnings；增加SQL容量范围、幂等/stale及回执故障回滚三项后最终命令：`-m pytest server/tests/cm004_composition_checks.py server/tests/test_course_material_verification.py server/tests/test_knowledge_index_verification.py server/tests/test_knowledge_service.py server/tests/test_knowledge_api.py server/tests/test_document_api.py server/tests/test_document_lines.py -q -p no:cacheprovider --basetemp=.runtime/cm004-composition-final --tb=short --disable-warnings`：**94 passed、5项既有警告、15.15秒、退出0**，含18项组合实验（2项为现状诊断）。真实导入/合成账户/临时原件及隔离库验证实际行引用、同owner课外及跨owner隔离、空范围/无命中、5001条课外片段不占本课容量、多课共享解绑、失效不检索、同键复放/冲突、stale零写入和真实触发器注入的事务回滚。OpenAPI原指纹、8份Demo副本、路径及diff检查通过；未跑完整后端、正式HTTP/迁移、前端/浏览器或Android。
6. **运行证据** — 本次实际命令回执、18项组合检查、固定B源码SHA和组合说明；忽略目录`.runtime/cm004-composition-first`、`.runtime/cm004-composition-final`仅含测试临时资料，不提交。无真实私人资料/密钥、新commit/PR或APK。原始Codex会话分享或导出待保留。
7. **未完成与限制** — 主应用无新增装配；未实现正式建索引元数据、课程关系迁移、认证客户端或默认服务接缝；18项包含测试子类和注入元数据，不是完整生产链。B回核完整核验依赖及pending_verification投影，A协调具体接口和连续迁移顺序后才能正式改公共范围；技术结论见说明，不代记团队接受。此前提交授权仅覆盖4a0693a，不沿用到本轮，改动保留本地。

**本轮提交授权补记（2026-12-02）：**用户明确要求“提交并推送”。仅提交组合检查脚本、组合验证说明和本人记录三文件，沿`feat/CM-004-material-composition`推送；前置为已推送的`4a0693a`，评审合入先核验模块、后组合验证，或以核验分支作为本PR比较基线。测试脚本未修改，沿用本节94项通过结果，不写成本轮重跑；提交前补跑文档/空白检查。提供PR DES，不创建或合并PR；公共接缝/HTTP/迁移批准仍独立处理，最终提交号及推送状态以Git回执为准。上方未授权/未提交保留为开发阶段快照。

## C07｜我的课程体验、草稿冲突与只读预览（2026-12-11）

### 1. 任务信息

成员 C；关联 CM-002/003/007/008，目标为 C07 v1.0 冻结设计的授权范围实施。用户提供四份正式文档后明确要求“开始完成开发”。成功重新 fetch，最新 main 与冻结基线均为 `750232401ac742174c46a4d01bfc73180de83548`；独立分支 `feat/C07-courses-ux`，HEAD 仍为基线，改动未提交。无本轮 commit/PR、推送、合并或发布。实际状态：本地实施与自测完成；统一导入上下文存在接入依赖，整卡未验收。原工作区的计划文档改动保留。

### 2. 技术实现

产品修改仅 `CoursePreview.vue`、`CourseDeletePreview.vue`、`CourseRestorePreview.vue`。课程页直接复用 AppHeader/SectionHeader/SettingsDisclosure/AppState/UnavailableFeatureCard，隐私和备份受限信息常驻；单列表学期筛选区分真实空态/筛选空态。档案补充信息按新增/已有规则展开，要求保留四态、快捷/完整编辑、独立计数及旧值历史。页面内三方核对保留草稿，未修改字段采用最新值，冲突字段明确选择，要求作为状态/内容/依据整体核对；反复读取不清除未解决冲突。保存继续复用现有 owner/revision 事务，要求无变化保存也检查最新版本。目标消失时保留可读草稿，取消返回列表。删除/恢复预览仍零写入，支持版本失效、Escape 与关闭焦点返回。320px 为 2×2 Tab，390/430px 四列；正式 Task/资料未接通如实显示，已有 client/reader 注入分支保留。新增 `scripts/test-c07-courses-browser.cjs`，更新既有草稿浏览器用例以检查新增门禁。

### 3. 设计与关键决策

所有业务变更局限 C 的课程组件，不修改公共组件源码、router/App、账户 Store、Workspace 服务、B 资料模块、D Task/排程、API/DTO、数据库、Android 或依赖。用最新课程对象承载保存，保留其他页面的历史与无冲突字段；课程要求整体选择避免拼出状态与依据不一致的记录。最新 `ImportView.vue` 没有课程上下文消费者，故仅显示当前课程和真实 `/imports/new` 入口，并提示不会自动带入；未加入无消费者的 query。**W07 跨页上下文尚未实现**，提案由 A 协调 C/B/D 确认显示/归属/身份切换与服务端授权契约后另行实施，不推定新协议已获批。开工查到 B04 #104 已合入，在途工作有 C01–C06、B01–B03、D01–D04 等，未冒称已联系团队。

### 4. 遇到的问题及解决

沙箱网络/浏览器权限和工作树写权限通过正常本机执行解决；原 Vite 缓存指向复用依赖目录，改用仓库外隔离配置，未改项目配置。真实浏览器发现筛选 accessible name 不明确，增加显式名称。复核补上反复读取未解决冲突、失效目标草稿展示/取消、陈旧反馈撤下和要求无变化保存版本核对。一次测试误把“已选最新且未继续编辑”视为双方冲突，修正为继续修改本地值后测试再次冲突，未放宽产品断言。资料旧脚本固定默认 Vue 缓存，隔离配置下产生双 Vue 实例导致超时；仓库外包装器只映射到当前服务实际 Vue URL，原测试源码及断言不变后通过，失败日志保留。

### 5. 测试与验证

- 最终 `npm.cmd --prefix mobile test -- --minWorkers=1 --maxWorkers=2`：66 文件、616 项通过，退出 0；含课程既有 10 文件 107 项，未相加。保留既有 Vue 生命周期测试环境警告。
- 最终 `npm.cmd --prefix mobile run build`：vue-tsc 和生产构建通过，576 modules，退出 0；Vite CJS/大 chunk 提示保留，无独立 lint 脚本。
- `node scripts/test-c07-courses-browser.cjs <output>`：真实 `/courses`、隔离 IndexedDB、Edge 158.0.4370.61、合成数据，21 组通过、23 张截图、pageerror 0、退出 0。覆盖同名跨学期、筛选消失、创建取消、双页面 CAS/重试、三方冲突/再读/再次变化、要求整条选择/历史/计数、只读预览取消/owner/revision 失效、真实本机退出清理、长字段、目标消失、320/390/430px；读取失败/延迟明确为故障注入。
- 既有 `test-course-draft-browser.cjs` 通过，含独立样例、路由离开、刷新、custom 草稿和身份重置；对观察到外部变化的旧用例改验保存禁用，新增用例仍实际验证未观察到的跨页面陈旧事务被拒绝，未绕过 CAS。
- 既有课程资料 management/reader 浏览器脚本在上述仓库外缓存适配后均通过、退出 0；仅合成客户端消费者回归，非 B 正式服务联验。保留开发 HMR WebSocket 提示。
- 最终 `check-docs.py`、`check-paths.py`、`check-demo.mjs` 与 `git diff --check` 的结果以本轮 `static-final.log` 为准；已先检查 417 个文档目标存在、活动源码无个人盘符、8 份 Demo 一致。
- 环境 Node 24.20.0 / npm 11.19.0；账户身份由 Store 注入，退出调用实际 Store，本机隔离与清理通过但不作为真实服务端登录会话证据。未运行后端测试，未改后端；未生成 APK，未执行 Android 真机/软键盘/安全区验收。

### 6. 运行证据

仓库外 `C07-v1.0-implementation-evidence/`：`EVIDENCE.md`、`browser-results.json`、`unit-final.log`、`build-final.log`、`browser-verified.log`、`draft-browser.log`、`material-*-adapted.log`、基线与后版截图、原始中间失败日志、源码快照和 SHA256 索引。基线图由冻结三组件快照加载真实路由获得；后版冲突场景样本不同，仅作结构对照。已查看关键截图，不代独立验收。分享日志去除临时开发 HMR token，不含账户凭据或数据库。原始 Codex 会话分享链接/导出待用户留存，本记录不替代原始交互证据。

### 7. 未完成与限制

W07 课程上下文接收及逐项归属/服务端授权契约待 A 协调 C/B/D；C07 本轮不扩大到 ImportView 或执行器。B 资料正式客户端、D 课程 Task/时间/排程均未接通；实际删除/恢复未开放。真实服务端认证端到端、Android、APK、B/D 消费者联验、GPT 独立验收、A 最终验收未完成。C01–C06 历史事项不关闭。本轮不提交或推送，保留本地可评审改动。


### C07 评审整改补记｜P2 身份提示、错误分类与自动失效焦点（2026-12-11）

1. **任务信息** — 用户先要求核查，实际复现 P1/W07 与三项 P2 后明确要求“修复”。沿 `feat/C07-courses-ux`，基线及 HEAD 保持 `7502324`；本轮仅修三个 P2，未提交/推送/创建 PR。W07 按既有团队确认要求保持不通过，不将修复指令解释为 A/C/B/D 契约已确认。
2. **技术实现** — 三个 C 课程组件：访客提示改为本机空间及不自动迁移，登录账户才显示退出清理；页面局部错误类型区分 validation/read/conflict/save，依据实际操作边界提供建议，字段校验不再要求读取最新记录；删除/恢复失效仅在焦点原位于预览内时恢复，可用触发按钮优先，禁用时回到可聚焦预览区域，异步处理前检查挂载与焦点变化。课程页额外处理身份切换导致子组件卸载，恢复到稳定页面区域。新增 `scripts/test-c07-p2-browser.cjs`，原 C07 浏览器脚本补版本冲突建议断言。
3. **设计与关键决策** — 保持 owner/revision、草稿、零写入和实际业务边界；焦点原在外部时不抢焦点。错误类型仅在页面内部使用，未修改持久化服务或公共错误协议。W07 没有新增传参/接收/归属协议，仍须 A 协调唯一修改者、身份切换、多课程/普通事务和执行授权后另行实现。
4. **遇到的问题及解决** — 核查时两个预览的 owner/revision/unavailable 六种变化均落回 BODY，显式关闭函数的 focus 未覆盖 watch 分支。本轮补 watch 失效路径及页面卸载路径，并对禁用触发按钮设置稳定替代目标。未发现需要改共享组件或服务的情形。
5. **测试与验证** — `npm.cmd --prefix mobile test -- --minWorkers=1 --maxWorkers=2 features/courses`：10 文件/107 项通过、退出 0；`npm.cmd --prefix mobile run build`：类型检查及生产构建通过、退出 0，保留既有 CJS/大 chunk 提示。`test-c07-p2-browser.cjs`：19 项通过（访客/账户两态、校验/读取/保存建议、六种组件失效焦点恢复及外部焦点保持、两种真实路由身份切换），读取/保存故障为显式注入、身份为合成 Store 测试。`test-c07-courses-browser.cjs`：21 组通过、23 张截图、pageerror 0，含实际双页面 IndexedDB 冲突的专属提示。未重跑完整前端/后端、资料独立脚本或 Android；上轮616项全量结果不作为本轮新全量结果。
6. **运行证据** — 仓库外 `C07-p2-fix-evidence/`：`results.json`、`course-regression/browser-results.json`、本轮 unit/build/browser 日志、源码快照、相对上轮快照的增量 diff 和 SHA256。上轮 `C07-v1.0-implementation-evidence.zip` 保留原版，不覆盖旧证据。原始会话分享/导出待保留。未生成 APK。
7. **未完成与限制** — P2 三项本地修复与自测通过；W07/D09 仍不通过，缺 A/C/B/D 确认的上下文契约，未实施跨模块接线。真实认证/Android/软键盘/辅助技术设备与 B/D/A 联验仍未验证，未替代 GPT 独立验收或 A 最终验收。


**C07 提交推送授权补记：**用户在上述本地实施与 P2 修复汇报后明确要求“提交并推送”。提交前重新 fetch 核实 main 仍为 `750232401ac742174c46a4d01bfc73180de83548`，远端同名 `feat/C07-courses-ux` 尚不存在；三个组件与两个新增测试脚本逐字节匹配最终 P2 已验快照，产品/测试未再变更。本轮按授权提交推送7文件，并提供仓库外 `C07-PR-DES.md`；最终 commit/远端回执以实际 Git 输出为准。此授权不包括创建 PR、合并或发布，W07/D09 仍不通过，其他未完成/未验证项保持。

### 2026-12-19 续记｜#116 增量修复

1. 任务信息：C，`feat/C07-courses-ux`，#116 本地定向回归通过，待增量复审。
2. 技术实现：`CoursePreview.vue` 与 `CoursePreview.conflict.test.ts`。冲突区直接读取表单，选择保留仅记录选择，采用最新保存时才写回。
3. 设计与关键决策：不改变冲突判定与持久化协议。
4. 问题及解决：冲突后继续编辑会被旧快照覆盖，现保留并展示实时输入。
5. 测试与验证：Windows、Node 24.20，`npm.cmd --prefix mobile test -- CoursePreview.conflict.test.ts -t "live draft"`，修复前复现，修复后 2 条通过。档案名称及要求状态、内容、依据均验证冲突显示和保存值。
6. 运行证据：本分支上述测试和本次 Codex 会话输出，远端 CI 以新 Head 的 Actions 记录为准。
7. 未完成与限制：仅验证本次评审场景，未做 Android 真机验收，未合入主线。

### 2026-12-19 续记｜C07 课程列表与要求页优化

1. 任务信息：C，CM-002 课程前端，在 #116 的 `d312605` 上建立 `feat/CM-002-course-page-polish`，本地已验证。
2. 技术实现：修改 `CoursePreview.vue`，新增 `CourseIcon.vue`、`coursePresentation.ts` 及对应测试。按学期列出教师、地点和要求统计，课程标题匹配本地图标，颜色按课程 ID 固定。要求页提供四态标记、编辑、自定义要求和分层历史。
3. 设计与关键决策：未记录与待核对分计，明确无要求保留独立语义。保留身份、备份、读取恢复和草稿冲突保护，不更改 Workspace 或本机课表。
4. 问题及解决：历史记录全部展开挤压其他要求，改为先显示上次内容与依据，再展开更早记录。详情保留可访问的编辑按钮。
5. 测试与验证：Windows / Node 24.20，`npm.cmd --prefix mobile test -- --minWorkers=1 --maxWorkers=2 features/courses` 12 文件 111 条通过，`npm.cmd --prefix mobile run build` 通过（既有 CJS 与大包提示）。在 main 248cfbf 与两条页面分支组合的隔离副本上运行 `test-c07-courses-browser.cjs` 21 组及 `test-c07-p2-browser.cjs` 19 项通过。Edge 320/390/430px 实测筛选、历史展开和自定义要求，无横向溢出。
6. 运行证据：仓库外工作区 `课程与知识库_前端实测/` 的 a、b 截图，`.figure11-run/check-courses/browser-results.json` 和 `.figure11-run/check-p2/results.json`，本次 Codex 会话输出。
7. 未完成与限制：依赖 #116 的页面版本，仅本地 Web 和合成课程。未执行 Android 真机、远端 CI 或主线合入，本次未扩大跨模块范围。

## 当前进度与下一工作入口（2026-11-10 历史快照）

本节只索引下方原任务记录，不新建平行验收结论。当时安排为：**暂停 CM 开发，先完成 C 的近期 RF 工作**；后续已恢复 CM 页面开发，最新进展见上方 CM-002 的 11-12 补记。团队任务编号、分工、检查点及验收标准保持原约定。

### 已核对的版本与交付

| 范围 | 真实成果与版本 | 当前状态/限制 |
|---|---|---|
| RF-001 C 走读 | 早期服务/API走读和启动证据见原条目；2026-11-10另完成现有前后端本机试用与390×844浏览器入口检查，源码d1d8647 | 已有C侧有限走读/运行证据；未替全员或Android基线验收 |
| RF-002 C 契约/评审 | `786815c`/`8094f38` 首轮及补测、`f34e70e` 交叉评审已在main；PR #2/#6 已合并，可由Git历史核对 | C提案/消费意见已有；Q01/Q02团队签认仍以D唯一决策表为准，未实现多候选存储/确认 |
| RF-011/013 来源移交 | `6a6b20b`及PR #7已在main；现有API三项测试与只读form-context提案 | 新接口仍未获B/A/B确认、未实现；H04/H05/H06/H08未验 |
| RF-013 H07诊断 | `b179902`、[PR #10](https://github.com/Hanxx1/RuleFlow/pull/10)、`docs/RF-013-recovery-validation`已推送 | 按open过滤查询确认PR开放；5项边界符合、3项OPEN_GAP，两类缺口未修复；没有本轮评审获批依据 |
| CM-001 C侧准备 | `dc046af`、[PR #9](https://github.com/Hanxx1/RuleFlow/pull/9)、`docs/CM-001-course-contract`已推送 | PR开放且未进入本次main；提案/样例不是团队定稿。仅保留历史成果索引，CM继续暂停 |
| CM-002 | 曾创建 `feat/CM-002-course-pages`，未提交课程页面或业务代码 | 暂停，不因分支存在记为功能已实现；不纳入当前编码范围 |

本轮 `git fetch origin --prune` 后，远端main为 **`65977de`**，当前工作分支仍为 **`docs/RF-013-recovery-validation` / `b179902`**；工作区开工时干净。`git branch -r --contains`显示RF-013诊断和CM-001分别仅在对应远端任务分支，尚未进入main。复用当前RF-013分支补充文档，未合并main、cherry-pick、重写历史或修改其他成员记录。

最新main新增 `9b1d2ae`：导入进度查询在 created_at 相同时增加 rowid 降序，定位最新重试；随提交新增对应回归用例。已读实际diff，**未在该新版本执行测试**；不能将本分支的12项通过套用到最新main。它只改重试查询，不修复附件HTML误成功或解析失败来源关联缺失。下一代码切片必须重新fetch并核对这个公共main.py基线，避免覆盖它。`65977de`同时包含D的网格移动显示修复，该成果不归C认领，也不据此恢复CM开发。

### 下一阶段顺序（建议，尚未启动实施）

| 顺序/任务 | 下一份可评审交付 | 必要前置与验收 |
|---|---|---|
| 1：RF-013 H07收口 | 请B/A/B核对已复现的两类缺口、附件失败展示/错误语义和正式来源关系；PR #10作为共同证据 | 现有探针和修复矩阵可直接评审；在本记录补确认人/日期/范围，不把文档或PR开放当已批准 |
| 2：RF-013最小修复 | 确认后另开 `fix/RF-013-attachment-recovery`，优先两个可分审的小切片：附件HTML不可当有效文件；解析失败Document与来源保持正式关系 | 新分支从届时最新main开始，声明main.py及相应测试占用；保留普通HTML通知导入、owner/consent、父来源、错误隐私及事务保护。三项OPEN_GAP须有失败→通过断言；不迁移/批修旧库，不新建候选系统 |
| 3：RF-011/013正式读取最小链 | B及A/B确认form-context后，实现只读正文/原行/原件引用读取和H04/H05；B接1C后共同验H06 | 先确认URL/DTO、legacy_text、expected_revision及失败源读取；保持同owner/当前batch/正式关系/原件hash校验，无模型调用或正式Case/Task创建 |
| 并行准备：RF-002/003、RF-008～010 | C补受影响来源/证据样例，推进Q01/Q02及RF-012消费确认；可整理Fake Provider的最小能力输出/引用/失败样例 | 只做当前消费者所需准备，不修改未确认公共Provider/Schema。Q03～Q10按实际依赖，不等待全表才能做无关验证 |
| 后续：RF-014～018、RF-020/021、RF-040 | 多候选与确认、材料匹配、独立清单分别按原任务卡拆小切片 | 候选正式存储等RF-002/008及迁移顺序；材料等RF-011/012；独立清单真实接入等D的RF-038/039，不做假Case或第二套Task |

优先保持一个主要实现切片。团队计划11-13契约/基线检查、11-20基础模块门槛保留；本节不更改日期、不承诺未获确认部分届时完成。若前置未过，按具体消费者列受阻，其他已授权验证/样例继续。

本次只同步进度与技术说明，**未重新执行产品功能测试**，不更新历史测试数字为“最新全量通过”；文档检查结果见RF-013续记。尚未提交本次文档更新，未推送或修改PR；重要原始会话分享/导出仍需C保留。

## RF-013｜导入恢复与 C/B 来源移交准备（2026-11-09）

### 1. 任务信息

- 负责人 C；目标是明确已保存批次到 B 填表 1C 的读取边界，并验证可复用的现有 API。
- 基线 `ce597a1`；实际分支 `docs/RF-013-source-handoff`。状态：接口提案与前置集成验证完成，待 B 对齐及 A/B 公共审查；RF-013 整卡未完成。
- 本轮编写及验证时尚未提交、推送或创建 PR；随后用户明确授权提交并推送此任务分支，实际提交与远端状态以 Git 历史为准。旧交叉评审 PR #6 在核对时仍开放，不把它的内容复制到本任务分支或当成公共签认。

### 2. 技术实现

- 新增 [C_RF013_source_handoff.md](C_RF013_source_handoff.md)：记录现有批次/Document 读取能力、旧粘贴正文缺口、最小只读接口提案、版本/权限/恢复语义及 H01–H08 验收矩阵。
- 新增 [test_notice_handoff_baseline.py](../../../server/tests/test_notice_handoff_baseline.py)：3 项集成测试覆盖同名附件身份隔离、失败来源替换保留原件、元数据存在但原件丢失。
- 没有修改生产业务代码、公共 DTO、数据库、Provider、B 页面或 Android 配置，没有实现 form-context API。

### 3. 设计与关键决策

- 先复用当前 Document 元数据、行与原件鉴权读取。建议单独只读 form-context 提供账户来源，避免直接扩展旧批次响应；URL/DTO 未获团队确认。
- 来源无独立 revision，不编造该字段；建议使用 batch revision、source_id、内容 hash，并保留 Document revision/hash。
- 旧粘贴正文没有 Document 行映射，不将填表显示行号当 Evidence。附件用途与模板版本由 B 的指纹校验和用户确认负责。
- 正式 API 变更待用户转达团队确认；RF-011 引用/删除保护和 RF-012 草稿边界仍保留依赖，不先迁移。

### 4. 遇到的问题及解决

- `git fetch origin --prune` 因 127.0.0.1 代理连接失败；使用 GitHub 只读工具核对最新提交仍为 ce597a1，PR #6 开放且讨论列表为空。未修改代理配置。
- 首次沙箱 pytest 无输出，已中止（退出1，无测试结论）；正常本机权限重跑后通过。未为获得通过删除断言或跳过用例。
- 编写阶段发现测试账户返回的 owner ID 位于 user.id，运行前修正临时文件定位；未改生产逻辑。

### 5. 测试与验证

环境：Windows PowerShell，已有 `.runtime/c-venv`（CPython 3.12.14）。内存数据库、合成账户与 TXT 字节；conftest 使用独立临时文件根并禁用在线模型。

```powershell
$env:TEMP=(Resolve-Path .runtime/c-rf013/tmp).Path
$env:TMP=$env:TEMP
.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_notice_handoff_baseline.py server/tests/test_document_api.py server/tests/test_link_candidates.py server/tests/test_analysis_retry.py -q -p no:cacheprovider
```

正常本机权限运行：**12 passed，5 warnings，2.53s，退出0**。其中新增3项、原有9项；警告为 FastAPI/Starlette/AnyIO 弃用。H01–H03 针对现有接口，不能证明新移交接口或 Office 填写通过。未执行全量后端、前端/浏览器、真实 OCR/网页/模型、真旧库升级或 Android 真机；本轮无 APK。

其他检查：`scripts/check-docs.py` 通过（149 个本地链接/图片引用）；`git diff --check` 通过。`scripts/check-api-contract.py` 沙箱首次指纹匹配但临时目录清理报 WinError5、退出1；正常本机权限重跑通过、退出0，仍匹配既有指纹 `aa40e470df16fa9b2143aa452c92dab9debaa18467e3b9a7694cbeb95df838ed`，未更新基准。

### 6. 运行证据

- 新增测试源文件及本次 Codex 命令输出；未生成共享日志或截图，不编造证据路径。
- 远端参考：[PR #5](https://github.com/Hanxx1/RuleFlow/pull/5)（B 分支 62ec31a）、[PR #6](https://github.com/Hanxx1/RuleFlow/pull/6)；不是本轮新增功能证据。
- 本任务实际 commit 见本文件所在任务分支的 Git 历史；本轮未创建 PR。原始 Codex 会话分享链接或导出待成员 C 保存。

### 7. 未完成与限制

- 待 B 确认正文/附件读取 DTO、legacy_text 消费及共同样例；待 A/B 审只读接口、用途授权及文件/草稿边界，确认后再实现。
- 初始记录时H04–H08未执行；2026-11-10仅H07已补合成探针，结果见下方续记，仍有未修复缺口。H04/H05新接口、H06消费和H08真机仍未执行，真实同通知多份原表待样本。未宣称HTML登录页识别、自动重试、移交UI或正式草稿已完成。
- RF-002/003 最终签认与 RF-015/038/039 迁移顺序仍待团队决定；D 排程缺口不在本轮修复。

#### 2026-11-10 续记：H07 现有失败链验证与修复准备

**1. 任务信息**

- RF-013 原任务续记，负责人 C；用户明确暂停 CM 开发，优先 RF 近期工作。用户反馈 B 与 A/B 尚未确认 form-context，选择“先做现有链路验证与修复准备”；不将该指令理解为新共享接口或公共文件修复已获团队确认。
- 诊断执行时fetch后的origin/main为 `d1d8647`；独立分支 `docs/RF-013-recovery-validation`，未带入CM-001分支改动。状态：H07合成失败链诊断与修复方案准备完成，已发现开放缺口；RF-013整卡未完成。其后已获授权提交推送，实际提交 **`b179902`**；本次进度核对发现 [PR #10](https://github.com/Hanxx1/RuleFlow/pull/10) 已存在且开放，尚未进入main。不是本次文档更新创建的PR，也不表示修复或接口方案已获批。

**2. 技术实现**

- 新增 [probe_rf013_recovery.py](evidence/C_20261110/probe_rf013_recovery.py)，从自身路径定位仓库，复用真实 FastAPI 路由、内存 SQLite、临时原件、合成账户及 TestClient。仅外部获取与一次解析错误使用受控替身；无真实网络/OCR/模型。
- 探针记录8项边界观察：附件发现、拒绝前不抓取、403保留父来源、手工替换、登录HTML、错误HTML、解析失败原件保护及正式关联。遇到开放目标缺口返回退出2；退出1表示探针异常，不把发现缺陷包装成测试全通过。
- 未改生产业务、API/Schema、数据库、原前端、Provider、Android 或其他成员记录；没有实现 form-context，没有继续 CM 功能。当前本机试用服务的数据未用于实验。

**3. 设计与关键决策**

| 定位 | 实测事实 | 待评审的最小修复建议/影响 |
|---|---|---|
| `main.py::import_attachment_candidate` 调用普通 `add_import_url_source` | 候选路径为 form.pdf，但返回 text/html 时按普通网页解析并存为 ready；登录页/错误页两例均增加可分析来源 | 在已确认获取的附件路径上检查返回类型，遇 HTML 不作为成功文件；保留原 URL、父来源、安全错误码，提示手动下载上传。普通通知网页导入仍允许 HTML，不全局禁用网页解析；不按“登录”关键词猜授权，也不绕过登录。具体错误码和“HTML包装下载页”展示语义待 B/A/B 确认 |
| `main.py::add_import_file_sources` 的异常顺序 | Document 已保存、parser失败后，在插入 source_documents 之前抛错；失败源 metadata 有 document_id，但正式关联为0条 | 对已经校验并落盘的 Document，在失败来源保存后也建立同 owner、当前 source 的正式关联；格式/签名校验失败且无 Document 时不伪造关联。需审查事务失败和引用删除影响；不修改 Document 原件保护、解析状态或既有成功路径 |
| form-context 的后续消费 | 不能只信任 metadata 的 document_id，也不能假定所有失败源无原件 | 新接口仍待确认。读取时区分“解析失败但原件在”“未取得文件”“原件缺失”；不能通过放松 owner/批次/正式关系校验掩盖上述缺口。历史孤立关系的检测/补齐另提方案，不先批量修库 |

两类修复均需触及公共高冲突文件 `server/app/main.py`，应先给 B/A/B 核对附件结果消费与来源/原件关系，再在明确范围内修复；不擅自认定团队已确认。无须为本轮诊断新增依赖或迁移；正式修复是否需要其他结构调整仍按评审结论，不预占迁移编号。

拟修复验收：登录/错误HTML不得成为成功附件，普通HTML通知仍能导入，合法TXT/已适配文件附件不回归；未授权/越权/跨批次/非法候选在抓取前拒绝；403和解析失败有准确状态，成功父来源不丢失；解析失败原件仍可由owner下载、正式关系存在，其他owner拒绝；校验失败没有伪造Document；中途关联写入失败不留下假成功。将这些目标落实为生产修复的回归断言后，探针对应OPEN_GAP才可关闭。

**4. 遇到的问题及解决**

- 复现两类产品缺口、共3个OPEN_GAP观察：登录HTML/错误HTML被标ready，以及解析失败原件没有正式来源关联。当前未修复，不调整断言或放松校验来获得绿灯。
- 探针使用外部响应替身，403由受控HTTPException模拟；它验证导入层的错误处理，不证明真实网站跳转/权限/网络获取已验收。解析失败由有效TXT通过文件校验后注入，未运行OCR或真实Office解析失败样本。

**5. 测试与验证**

环境为既有 `.runtime/c-venv`、Windows；正常本机权限运行以避免历史沙箱临时目录创建/清理限制。所有数据库/原件均在探针或pytest的独立临时空间。

```powershell
.runtime/c-venv/Scripts/python.exe -X utf8 docs/development/records/evidence/C_20261110/probe_rf013_recovery.py
.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_notice_handoff_baseline.py server/tests/test_document_api.py server/tests/test_link_candidates.py server/tests/test_analysis_retry.py -q -p no:cacheprovider --tb=short
```

- 探针退出 **2**：5项目标边界符合、3项开放缺口；这是缺陷复现，不是验收通过。未授权422、另一owner404、跨批次404、非法候选422，额外抓取0次，原批次revision和来源数不变。403子来源failed/url_http_error，父原件可读，手工移除失败源再上传成功后保留父来源、case_id仍为空。
- 登录HTML和错误HTML：均 source_status=ready、stored_mime=text/html、Document存在、analyzable_count=2，不满足“不是已取得的有效附件”的目标。不能据此推断所有HTML都是登录页；合成输入类型事先已知。
- 解析失败：source failed、DOCUMENT_PARSE_FAILED，原件字节一致，跨owner404，原始异常未泄露；metadata含Document ID，但对应source_documents_count=0。
- 定向pytest：**12 passed，5 warnings，2.37s，退出0**，覆盖既有来源/Document/附件/重试保护；5条为已有FastAPI/Starlette/AnyIO弃用警告。它们未覆盖新发现的3个缺口，不能替代修复验收。
- `python scripts/check-docs.py`：203个本地目标存在；`python scripts/check-paths.py`：活跃源码路径检查通过；`node scripts/check-demo.mjs`：8份样例副本一致；`git diff --check`通过，均退出0。新增探针已实跑并人工阅读，不以仅检查已跟踪diff替代新增文件审查。未运行全量后端、前端/浏览器、新共享接口、并发、旧库迁移、真实网络/模型或Android验证。

**6. 运行证据**

- 可复现脚本随本分支保留；本地 `.runtime/c-rf013-recovery/probe.json` 为实际8项观察，`.runtime/c-rf013-recovery/regression.txt` 为定向pytest输出，均位于忽略目录，不保证其他机器存在。
- 真实执行命令和输出在原诊断Codex会话；未生成截图/APK/产品回执。诊断提交 `b179902`、PR #10已核对；团队确认链接仍待补充，请C保留原始会话分享或导出。

**7. 未完成与限制**

- 两类缺口尚未修复；下一步先确认上述公共文件修复范围和错误语义，再进入最小修复及失败→通过回归。尚未获得B/A/B对来源移交提案的确认，H04/H05新接口、H06填表消费、H08真机仍未执行。
- H07只完成合成边界验证与修复准备；真实附件网站、格式覆盖、页面恢复交互、生产数据兼容和正式移交仍需后续验证。不将本次12项回归或5项探针符合写成RF-013整卡完成。

本次进度同步仅修改C的工作记录与RF-013技术说明（按用户“更新我的相关开发文档”要求），未重跑产品测试，未实施修复。实际检查：`python scripts/check-docs.py`通过（204个本地链接/图片目标）；`python scripts/check-paths.py`通过；`node scripts/check-demo.mjs`通过（8份副本一致）；`git diff --check`通过，均退出0。这些是文档/静态检查，不是最新main功能回归。本次两份文档改动尚未提交、推送，未更新PR或合并分支。

#### 2026-11-10 开发启动：RF-013失败回归（RED阶段）

**1. 任务信息** — C；用户要求开始下一阶段开发，首切片选择已复现的RF-013两类缺口。公共 `main.py` 修复范围的团队确认问题已提出，尚未收到答复；先新增失败回归，不把开工指令当作团队已签认。当前仍在 `docs/RF-013-recovery-validation` / `b179902`，原两份未提交文档更新保留；尚未创建修复分支或提交。

**2. 技术实现** — 本地新增 `server/tests/test_import_recovery_guards.py`（未跟踪，**不随本次文档更新交付**）：7个参数化后用例，覆盖附件HTML/XHTML不可成功、普通HTML通知与合法TXT附件、授权/owner/跨批次/索引拒绝、parser失败原件及正式关系、无效PDF不伪造Document。使用既有隔离fixture及合成数据，无新依赖、生产代码、共享接口或数据库修改。

**3. 设计与关键决策** — 从诊断观察转为可作为修复门禁的目标断言，HTML两种场景外另补XHTML；不预定新错误码，仅要求真实失败状态及安全错误码。保留普通通知HTML能力和既有来源保护。正式修复仍需范围确认，后续在最新main基线建立独立修复分支，不把当前RED测试直接提交到文档PR。

**4. 问题及处理** — 托管worktree创建调用长时间未返回，已终止等待；之后 `git worktree list` 确认仅原工作区，没有已创建的新工作区。未使用CLI绕过创建托管worktree；先在当前工作区仅新增回归文件，既有两份文档未被覆盖。测试失败为目标产品缺口，未删除断言、跳过用例或修改fixture掩盖。

**5. 测试与验证** — 实际运行：

```powershell
.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_import_recovery_guards.py -q -p no:cacheprovider --tb=short
```

正常本机权限运行，**4 failed、3 passed、5 warnings，2.63s，退出1**。三种HTML/XHTML的failed目标断言因实际ready失败，parser失败文件的正式关联断言因实际0条失败；其他三个保护用例通过。5条警告为既有FastAPI/Starlette/AnyIO弃用。结果适用于当前b179902（业务基线d1d8647），未在最新main65977de重跑、未进入GREEN阶段，不是功能验收完成。

**6. 运行证据** — 本地未提交的回归源文件与真实命令输出；忽略目录 `.runtime/c-rf013-recovery/red-regressions.txt` 保留本机日志。该RED文件和日志不在本次文档提交范围，其他成员不能从本次文档更新取得该文件；已提交的诊断脚本 `b179902` 仍可用于复现原两类缺口。无APK、截图或产品回执。原始会话分享/导出待C保存。

**7. 未完成与限制** — 等待B/A/B对两类公共修复范围的确认后再修改main.py；form-context不在本轮范围。下一步保护当前文档改动与RED证据，从最新main建立修复分支，完成最小修复、失败→通过及相关旧链路回归，再更新RF-013原记录。新RED文件尚未提交，不建议单独推入当前文档PR；CM继续暂停。

提交准备范围仅为 `C_notice_case.md` 与 `C_RF013_source_handoff.md` 两份文档，仍如实保留RED结果及待确认状态；测试源文件留在本地，待正式修复与GREEN回归后随修复分支交付。本次准备不表示已提交、推送或获得公共修复确认。

仅记录真实工作。首轮成果已于 2026-11-05 提交并推送（`786815c`），对应 [PR #2](https://github.com/Hanxx1/RuleFlow/pull/2)，2026-11-06 核对仍为 open、未合并。本次补测记录随同一分支提交，具体版本见 Git 历史。重要原始 Codex 会话分享链接或导出归档待 C 保存，本记录不能替代原始会话证据。

#### 2026-11-17 H07 最小修复与回归

**1. 任务信息** — C；用户在本次会话明确转达“已确认上述范围，可实施”：仅在 `main.py` 修复附件 HTML/XHTML 误成功与解析失败原件缺正式来源关联，保留普通网页、授权、owner 和事务规则，不改 API/数据库。此确认不扩展至 form-context、公共 AI、候选存储或 CM 联合写入。`git fetch origin --prune` 成功，最新 main 为 `00d70a9`，从该基线创建 `fix/RF-013-attachment-recovery`。状态：H07 两类缺口最小修复已实现，验证结果见下；RF-013 整卡未完成。未提交、推送或创建 PR。

**2. 技术实现** — 修改 `server/app/main.py`：原 URL 路由委托内部 `_add_import_url_source`，仅附件入口传入 `attachment=True`；下载返回 HTML/XHTML 时在解析、Document 保存前记 failed 来源及 `ATTACHMENT_HTML_RESPONSE`，既有逻辑继续记录父来源。普通 HTML 通知仍可导入。文件解析失败／无文字时保留 Document 与错误码，以 failed 来源保存，不再提前抛出而跳过正式关联。`_store_import_source` 将可选 Document 关联与来源插入放在同一数据库事务。原本本地未跟踪的 `server/tests/test_import_recovery_guards.py` 纳入本次修复交付范围，保留原7项断言，新增4项参数化后回归；未修改其他成员文件、前端、Provider、依赖、Schema、数据库迁移或 Android。

**3. 设计与关键决策** — 附件返回网页一律显示尚未取得有效文件，不猜测登录状态、不自动跟随登录；这也不声明支持将网页当作附件。公共路由签名不增加附件开关，避免产生新查询参数或改变 OpenAPI。原件解析失败仍不可分析，但正式关联保护原件不被当成无引用文件删除；用户移除来源后才可按既有权限显式删除原件。来源和关联插入失败一起回滚；不批修历史孤立关系，不伪造旧数据引用。

**4. 遇到的问题及解决** — 沙箱 Git 首次无法连接本机代理；通过 GitHub 只读工具核对 main 后，在工具批准的正常本机权限执行 fetch 成功。首次沙箱 pytest 无输出，已中止，未计作完成；使用项目忽略目录 TEMP/TMP 及正常本机权限运行原命令取得真实结果。未修改代理、TLS、依赖或放宽断言。

**5. 测试与验证** — Windows、既有 `.runtime/c-venv`（CPython 3.12）、内存 SQLite、合成账户与临时文件；网络获取与解析异常由定向测试替身注入。所有命令从仓库根执行，TEMP/TMP 指向本机忽略目录 `.runtime/c-rf013-20261117/tmp`。

```powershell
.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_import_recovery_guards.py -q -p no:cacheprovider --tb=short
.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_import_recovery_guards.py server/tests/test_notice_handoff_baseline.py server/tests/test_link_candidates.py server/tests/test_document_api.py server/tests/test_analysis_retry.py -q -p no:cacheprovider --tb=short
.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests -q -p no:cacheprovider --tb=short --disable-warnings
.runtime/c-venv/Scripts/python.exe -X utf8 scripts/check-api-contract.py
.runtime/c-venv/Scripts/python.exe -X utf8 docs/development/records/evidence/C_20261110/probe_rf013_recovery.py
```

- 修复前原7项在最新后端基线复现：**4 failed、3 passed、5 warnings，退出1**。三种附件HTML/XHTML误为ready，解析失败正式关联为0。
- 最小修复后原7项加相关旧来源、原件权限及重试排序回归：**20 passed、5 warnings，退出0**。
- 补充删除保护、混合文件隔离、关联失败事务回滚及手工替换后，本文件 **11 passed、5 warnings，退出0**。原7项失败断言未删除或改弱。
- 后端全量：**235 passed、5 warnings，28.85s，退出0**。覆盖当前主线旧链路及本轮11项回归；不是前端、真机或真实模型验收。
- 原H07探针 **8项PASS、0项OPEN_GAP，退出0**；仍是合成诊断，不是真网站或产品整卡验收。
- OpenAPI 指纹与已接受基线 `aa40e470df16fa9b2143aa452c92dab9debaa18467e3b9a7694cbeb95df838ed` 一致；未重写基准。5条警告为既有FastAPI／Starlette／AnyIO弃用。
- `scripts/check-docs.py`（212个本地目标）、`scripts/check-paths.py`、`node scripts/check-demo.mjs`（8份副本一致）及 `git diff --check` 均通过，退出0；这些静态检查不替代产品验收。

**6. 运行证据** — 实际命令输出见本次原始会话；仓库内修复、11项回归与既有H07探针可供复现。没有创建提交、PR、截图、APK或共享日志链接。原RF-013测试源文件因本轮新增4项回归已变化，旧SHA-256不再代表当前文件；原始7项断言保留。原始Codex会话分享／导出待C保存，本记录不能替代。

**7. 未完成与限制** — 两类修复只影响后续导入，不自动补历史孤立来源关系。真实网站／OCR／Office格式、失败恢复页面和Android分享未验，无新APK；本轮未运行前端。form-context及H04/H05、B消费H06、真机H08仍需对应确认及实现，RF-013整卡不标完成。CM的PR #16/#17保持独立，未修改或合并。提交与推送须用户另行确认本次具体diff。

提交授权补记（2026-11-17）：用户明确要求“提交并推送”，授权将上述 `main.py`、11项回归测试及本记录共三个文件提交并推送至 `fix/RF-013-attachment-recovery`。上文未提交状态为验证阶段快照；实际提交号及远端状态以 Git 历史和推送结果为准。本次不创建 PR 或合并主线。

#### 2026-11-17 form-context 样例与失败回归准备

**1. 任务信息** — RF-011/013，负责人C。用户要求开始来源读取下一阶段，并在具体范围确认问题中明确选择“尚未确认，先准备接口样例和回归测试”。已fetch最新main `00d70a9`；核对H07修复 `eef559b` 的PR #18仍open、未合并。本轮从main创建分支，后按实际准备范围命名为 `docs/RF-013-form-context-preparation`，不包含PR #18代码。状态：可评审样例及RED回归准备完成，正式接口未确认、未实现；未提交或推送。

**2. 技术实现** — 新增 `server/tests/test_form_context.py`，10项参数化后目标回归；新增 `evidence/C_20261117/form_context_samples.json`，四组请求／响应合成样例、可用性状态及待确认清单；更新 `C_RF013_source_handoff.md` 第6节和本条原RF任务续记。未改生产代码、API、数据库、其他成员文件、OpenAPI指纹、前端或Android；没有模型调用或新依赖。

**3. 设计与关键决策** — 拟必传expected_revision；旧正文不伪造行定位；metadata不替代owner、当前批次及正式Document关系；缺失原件、解析失败和未取得原件分开。错误码、字段及整次引用拒绝策略都是供评审的目标，不把本轮准备当作批准。Document hash对应原件，不能当拼接行文本hash；下载后的原件hash仍需消费者核验。失败原件测试fixture显式建立正式关系，以独立检验读取契约，不假装主线已含PR #18修复。RED文件尚不适合作为通过门禁直接合入main。

**4. 问题及解决** — 当前主线无form-context路由，10项测试均因目标路由返回404而未满足预期；没有删除断言、跳过用例或返回Mock结果消除失败。原有提案顶部保留历史描述，并新增11-17当前状态，区分已推送待评审的H07修复与尚未批准的读取接口。

**5. 测试与验证** — Windows，既有 `.runtime/c-venv`，正常本机权限；TEMP/TMP指向忽略目录 `.runtime/c-form-context-20261117/tmp`。实际执行：

```powershell
.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_form_context.py -q -p no:cacheprovider --tb=short --disable-warnings
```

实际 **10 failed、5 warnings，3.33s，退出1**，均为无路由的RED结果。目标覆盖legacy_text/hash/无伪行、真实行引用与同名文件隔离、必传版本与stale、账户隔离、四类伪造关系拒绝、缺失原件及失败原件区分、重复读取及数据库零写入。未运行正式接口、全量后端、前端、网络/模型、并发或Android验收；旧235项通过属于PR #18，不套用于本分支。

补充静态核对：实际用Python读取JSON并验证4组ID唯一、GET/no-store、合成正文SHA-256、原件size/hash及行归属，均通过；这是样例一致性检查，不是接口执行。`scripts/check-docs.py`（214个本地目标）、`scripts/check-paths.py`、`node scripts/check-demo.mjs`（8份副本一致）及 `git diff --check` 均通过，退出0。未修改 `server/app` 或 `docs/testing/api-contract.sha256`。

**6. 运行证据** — 本分支真实测试源码、合成样例和本次命令输出。四组JSON是期望响应，标识符和request_id是合成占位，不是实际运行回执或EvidenceRef。没有提交、PR、APK、截图或共享日志；原始Codex会话分享／导出待C保存。

**7. 未完成与限制** — 需B与A/B确认URL／DTO、读取用途、错误与引用失败策略、缓存及OpenAPI增量；确认后才能实现服务／路由，并补父引用、并发快照及无网络/模型调用边界。历史缺关联数据不自动修复；H06填表消费及H08真机仍未执行。PR #18与本轮独立；未合并或改写其分支，也未修改CM #16/#17。提交推送须用户另行授权具体文件范围。

#### 2026-11-22 开工复核

1. **任务信息** — C，RF-011/013，`docs/RF-013-form-context-preparation`，基线 `3bcd0d7`。完成现有来源链的两项边界验证，公共接口待确认。
2. **技术实现** — 更新目标测试，使用 H07 合入后上传 API 实际建立的失败原件关系；更新来源移交评审稿。未修改正式业务代码。
3. **设计与关键决策** — 建议读取事务提供单次一致视图，版本字段只作批次版本检查；跨次填表复核依赖逐表来源身份、指纹及状态。父来源缺失与越界父引用分开处理，方案待 B/A/B 评审。
4. **遇到的问题及解决** — 隔离探针在模拟附件获取时读到 1 条来源，获取完成后同一 revision 有 2 条。删除父来源成功后仍可读到带原父 ID 的子来源。将这两个现有行为列为评审和回归输入。
5. **测试与验证** — Windows 既有 `.runtime/c-venv`，隔离 SQLite、合成附件与测试临时目录。`pytest` 定向运行临时边界探针、`test_import_recovery_guards.py`、`test_notice_handoff_baseline.py`，共 15 passed、5 warnings。`pytest server/tests/test_form_context.py -q -p no:cacheprovider --tb=no --disable-warnings` 为 10 failed、5 warnings，目标路由仍缺。未跑全量、Office 或真机。
6. **运行证据** — 本次测试回执与[来源移交评审稿](C_RF013_source_handoff.md)。一次性边界探针已移除，未提交或推送，无 APK。原始 Codex 会话分享或导出待保留。
7. **未完成与限制** — B 确认逐表复核和父来源缺失的消费规则，A/B 确认公共接口、异常、版本承诺及允许改动后实施。状态码、恢复写入和 OpenAPI 基准尚待确认。

#### 2026-11-24 B 消费反馈后的字段对照

1. **任务信息** — C，RF-011/013，复用当前评审工作区 `docs/RF-015-migration-review`，HEAD `56d6e27`；这是相邻公共关系的文档核对，不进入业务实现。用户已转达 B 支持一次一致读取＋逐表复核；未变表保值、改版旧值仅供对照、普通失败逐表方向已接受。公共接口仍待最终审查。
2. **技术实现** — 在 [来源移交第7节](C_RF013_source_handoff.md) 明确 B 的要求→目标 source_id 集合绑定、C 的真实来源／行职责；把提议的单一 availability 改为 original/extraction 两个状态对象并补父引用状态。调整原合成 JSON，保留四例并增加“解析失败但原件存在”和“原件丢失但历史行可读”两例。未改本地10项 RED 目标、B 页面或正式接口。
3. **设计与关键决策** — 同字节两 source 不合草稿；重传新 source 不按 hash 自动继承。本机未上传文件身份仍由 B 处理。通知依赖变化保值但撤销导出确认；parent missing 不等于原件 missing；present 不是下载成功保证，客户端下载后核 hash。授权／正式关系错误整次拒绝，普通失败按表所需操作处理，解析失败不直接判不可填写。
4. **遇到的问题及解决** — 旧 availability 把解析与原件可用性合成单态，与 B 消费不符，改为独立对象。旧提案与样例保留历史依据，新修订明确优先范围；#33 继续标缺陷复现，未写成已修复。
5. **测试与验证** — **未执行产品功能测试。**Windows 既有 `.runtime/c-venv/Scripts/python.exe -X utf8 scripts/check-docs.py` 通过（249个本地目标，不检查外链）；同环境运行 `scripts/check-paths.py` 通过；`git diff --check` 通过。使用 stdlib JSON／hashlib 核对六例样例的独立状态枚举、来源／行归属、合成文本 hash、no-store 和无来源内容的错误体，全部通过；这是静态样例校验，不是新API响应测试。未调用新接口、Office、模型或真机，无新 APK。
6. **运行证据** — 用户本会话转达意见、修订提案和六例合成 JSON、[C 给 B 的回核评论](https://github.com/Hanxx1/RuleFlow/pull/30#issuecomment-7119982970)。样例不是运行响应；评论已发布，不等于 B 已回复。原始会话证据待保留。
7. **未完成与限制** — B 回核状态字段／绑定快照与新来源身份行为；A/B 与 C 审 URL、权限、错误、缓存、OpenAPI 及正式修改范围。刷新和重新登录恢复仍归 RF-012。原任务表10行补记和未跟踪 RED 测试保留；本轮未提交／推送或创建新分支。

#### 2026-11-24 续：内部来源快照服务开发与回归

1. **任务信息** — C，RF-011/013，用户要求「基于以上对接继续下一任务开发」。远端 B/D 尚无新增回核，正式公共审查仍未完成；选择不改共享文件／路由的内部服务切片。成功 fetch 后，从最新 main `dbc514d754b6197970b720451206f257751fd906` 创建本地 `feat/RF-013-source-snapshot-core`。原4份 C 文档／样例、本地任务表和 RED 文件原状带入，未覆盖；本轮未提交／推送或创建 PR。
2. **技术实现** — 新增 `server/app/services/notice_source_snapshot.py`，`read_source_snapshot` 在单次数据库读取中校验 owner、batch revision、来源／Document／真实行和父关系，构造 C 内部读取结果。原件／解析状态独立，文件只 stat 不读取；保留页码与已有坐标，不返回路径或任意 metadata。新增 `server/tests/test_notice_source_snapshot.py` 21项，更新来源提案7.4。未改 main.py、共享模型、数据库表、Provider、B/D 页面、缓存中间件或 OpenAPI 指纹。
3. **设计与关键决策** — SAVEPOINT 保持读取视图且不提交调用方外层事务；先校验全部关系，后探测合法原件。文件缺失和暂不可核验分别处理，正文可读不等于原件可下载。通过实际双连接 WAL 验证「单次一致读取」和「相同revision下两次来源集合不同」可同时发生。没有发布新HTTP契约，不用内部结构代替A/B审查。
4. **遇到的问题及解决** — 沙箱 fetch 因本机代理不可达失败；获工具授权在正常本机权限使用同一 Git 命令拉取成功，未改全局Git或网络配置。沙箱pytest无输出，已中止、没有测试结论；正常本机权限下合成隔离测试通过。补齐既有行坐标保留后，再运行主线后端回归；没有删断言或改业务来消除失败。
5. **测试与验证** — Windows、现有 `.runtime/c-venv` Python环境，进程 TEMP/TMP 指向 `.runtime/source-snapshot-core/tmp`。首轮内部服务20项通过、5 warnings；补坐标用例后的21项包含在以下最终回归中：`.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests --ignore=server/tests/test_form_context.py -q -p no:cacheprovider --tb=short --disable-warnings`，**263 passed、5 warnings，37.10s，退出0**。仅排除原有未跟踪HTTP RED目标文件（路由仍缺），未排除主线测试，因此不是含RED工作区全量通过。`check-api-contract.py` 指纹保持 `aa40e470df16fa9b2143aa452c92dab9debaa18467e3b9a7694cbeb95df838ed`；文档检查251个本地目标通过（不含外链）、路径及diff检查通过。未运行前端、真实模型、Office、Android或新迁移。
6. **运行证据** — 新模块、21项测试及本轮命令回执；测试只用隔离数据库／临时原件，无真实个人资料。原任务表 SHA-256 `7505058CA3E850F2C2931D6D5FF955FBB62505AF2556BE1E6C9B6C0E65A65DC7`、RED文件 `27D006800279F59864FE1ECDFD96F99A9E2F850123F2E33467EAEBBF06470547` 前后相同。本轮无提交、PR或APK，原始Codex会话分享／导出待保留。
7. **未完成与限制** — 内部服务尚未接正式入口，form-context API及原10项HTTP目标未完成；内部错误仍需批准的HTTP映射，缓存及OpenAPI变更须最终审查。当前函数要求项目既有sqlite3.Row连接、已认证owner与合法根目录，不能作为任意数据库／匿名读取入口。文件探测不保证后续下载成功、未锁定导出全过程；B的草稿重选修复和刷新恢复、RF-015持久化／D共享迁移均未实施。下一步在B回核并获A/B公共范围确认后接入路由及B消费者，不提前创建迁移。

提交授权补记（2026-11-24）：用户明确要求「提交并推送」。本次提交内部来源快照服务、21项测试、C来源提案／六例样例、RF-015范围答复及本人记录，共6个文件；原 `SPRINT_01_TASKS.md` 改动与未跟踪 `test_form_context.py` 排除并保留。开发阶段的未提交描述保留为历史状态，最终commit和远端分支以Git回执为准。提供PR DES，不自动创建PR或合并。

### C06｜手动新建、旧办理清单与兼容详情（2026-12-11，本地实施）

#### 1. 任务信息
- C；依据用户提供 C06 v1.0 冻结文档及“开始实施C06”授权。分支 `feat/C06-case-pages-ux`，基线 `750232401ac742174c46a4d01bfc73180de83548`。代码已本地实施、自测；尚未提交、推送或创建 PR，非整卡验收完成。

#### 2. 技术实现
- 修改 `mobile/src/views/Page.vue` Case 分支；新增 `mobile/src/views/C06Page.test.ts`。统一页头与概览返回、五项导航；名称 trim 和 300 字符校验、七分类与默认其他、取消/登录入口、创建提交状态保护；材料要求与文件分区、可读大小；复用 TaskTimeline 与 EvidenceBottomSheet；增加统一执行计划入口；真实 questions/conflicts 只读展示及空状态说明。
- 页面保留 owner/请求代次隔离，局部持有 plan/resources；等待全局账户重置调度，避免账户切换时旧结果覆盖。未修改共享 Store、TaskTimeline、PlanView、VaultView 或后端。

#### 3. 设计与关键决策
- 无后端幂等接口，网络断开/5xx/408 等采用未知结果状态，禁止当前表单重发，引导列表核对；明确 4xx 拒绝保留内容可重试。创建成功与导航失败单独处理。
- conflicts 表及 API 字段确认为 field、left_evidence_id、right_evidence_id、state；未发现正式生成链，因此不据空记录声称检测通过。UNKNOWN 不转换为 FALSE。
- 远端已 fetch。GitHub 在途 PR 核对：C04 #109、D01 #110、B03 #103 未合入；后续需合并后联验，本次不代其验收。

#### 4. 遇到的问题及解决
- 初始沙箱网络代理/DNS失败；沙箱外禁用失效代理后 fetch 成功。
- 测试 beforeEach 意外返回 mock，Vitest 将其视为清理回调执行并制造失败；改为无返回值后保留全部断言通过。
- 沙箱内 Edge 启动失败；沙箱外本地合成数据测试成功。

#### 5. 测试与验证
- `npm.cmd --prefix mobile test`：67 文件、623 项通过，含 7 项 C06 专项：空白/超长名称、trim/默认分类/重复提交、明确失败恢复、未知结果锁定、创建成功导航失败、账户切换迟到创建、resources 403。
- `npm.cmd --prefix mobile run build`：类型检查与生产 Web 构建通过；存在既有大 chunk/CJS 警告。
- Playwright Edge：对真实页面组件拦截合成 API，材料/来源/questions/conflicts/空流程覆盖 320、390、430px，无横向溢出及 pageerror，17 张截图；实际查看材料 390px、长原文弹层截图。非后端真实业务数据验证。
- 后端未改，未运行后端测试；Android、软键盘、真实 Task 更新/依赖、Vault 返回上下文、真实图片定位及原图失败尚未验证。

#### 6. 运行证据
- 仓库外 `C06-v1.0-implementation-evidence`：frontend-tests.log、build.log、browser-results.json、17 张页面截图；本轮实际 diff 与专项测试源码。截图为合成输入，不能用于声称真实业务闭环。
- 提交、PR、APK：不适用；原始 Codex 会话分享或导出待用户保存。

#### 7. 未完成与限制
- GPT 独立复验、Android 真机、B/D/A 跨成员联验及 A 最终验收待进行。
- 浏览器未覆盖全部创建异常截图、真实任务状态修改失败恢复、全部资源加载/权限异常截图、真实 bbox/原图错误、Vault 返回异常。单元测试不能代替设备证据。
- 未引入后端幂等；离开并重新进入创建页会新建表单，结果未知时用户仍应先核对列表。C04/C05 历史问题未关闭。当前为可评审首版，不能标记整卡完成。

#### C06 同任务复审修复（2026-12-11）
1. **任务信息**：C；按用户指出的顶部入口重叠、材料重复空状态、questions 分析缺失三项缺陷，在原 `feat/C06-case-pages-ux` 本地分支修复；尚未提交/推送。
2. **技术实现**：仅调整 `Page.vue`：新增局部 `.c06-detail-actions` 纵向 flex 布局、12px gap；材料双空只显示组合空状态，单侧为空只显示对应区域提示；questions 将分析对象缺失或 questions 非数组显示为“分析信息尚不可用”，真实空数组与非空问题列表另行展示。
3. **设计与关键决策**：保留原入口及跳转目标。补充元素矩形间距检查，不再只依赖页面横向溢出断言。未修改公共样式/共享 Store 或 API。
4. **遇到的问题及解决**：此前横向溢出检查未识别入口重叠，用户实际截图指出缺陷，本轮修复并补直接回归断言。原开发服务仍在运行，新增启动尝试转到 5227；浏览器使用原 5226 服务加载同一工作树最新源码。
5. **测试与验证**：C06 专项及 publicBenchmark 共 19 项通过；生产构建和类型检查通过，既有 CJS/大 chunk 警告保留；git diff --check 通过。浏览器覆盖 320/390/430px：流程入口矩形间距至少 10px、无横向溢出；材料双空/仅要求/仅文件/两者都有四种组合，空状态数量分别为 1/1/1/0；questions 分析缺失/缺 questions/空数组/真实问题四种情况，真实问题只出现一次，共 24 个状态组合通过。无 pageerror。
6. **运行证据**：仓库外 `C06-review-fixes-evidence` 的 review-checks.json、browser-results.json 及 41 张本轮截图，复现脚本 `C06-review-browser.cjs`。实际查看三个宽度流程页、390px 材料双空及分析缺失截图。浏览器 API 为合成输入，不是后端业务联验证据。
7. **未完成与限制**：本轮只关闭上述三个本地复审缺陷；Android、B/D/A 联验、独立验收及此前未验证项保持。原始 Codex 会话分享/导出仍待保留。

**C06 提交授权补记（2026-12-11）：**用户明确要求“提交并推送”。本轮提交范围仅为 Page.vue、C06Page.test.ts 和本人的 C_notice_case.md，包含 C06 首版及上述三项复审修复。提交与远端 SHA 以本轮实际 Git 回执追溯；未授权创建 PR 或合并。原有设备、真实业务链路及跨成员验收限制保持。

### 2026-12-19 续记｜#115 增量修复

1. 任务信息：C，`feat/C06-case-pages-ux`，#115 本地定向回归通过，待增量复审。
2. 技术实现：`Page.vue` 与 `C06Page.test.ts`。资源读取成功并通过当前请求检查后再复制事项。
3. 设计与关键决策：沿用原事项引用，不修改共享 Store 或提醒流程。
4. 问题及解决：过早复制导致页头持续显示 UNKNOWN，现读取本机计算后的值。
5. 测试与验证：Windows、Node 24.20，`npm.cmd --prefix mobile test -- C06Page.test.ts -t "copies the resolved"`，修复前复现，修复后 1 条通过。模拟资源加载期间资格从 UNKNOWN 更新到 TRUE，页头数据正确。
6. 运行证据：本分支上述测试和本次 Codex 会话输出，远端 CI 以新 Head 的 Actions 记录为准。
7. 未完成与限制：仅验证本次评审场景，未做 Android 真机验收，未合入主线。

## RF-001｜C 模块走读子项

### 1. 任务信息

- 负责人：C；A 组织 RF-001 整体。日期：2026-11-05。
- 目标：明确导入→证据→Review→Task 的模块入口、运行方式与公共边界。
- 基线：`ac9e07c`；分支：`docs/RF-002-case-contract`。状态：C 侧走读、服务层验证和 2026-11-06 后端/API 补测完成；Web 启动未验证，团队 RF-001 不标完成。

### 2. 技术实现

- 走读 `features/imports`、`AnalysisResultView.vue`、`AnalysisReviewPanel.vue`、`services/review.ts`、`main.py` 的批次/旧导入/确认/附件/资源接口、`documents.py`、`review.py`、bootstrap/migrations 及相关测试。
- 请求链与数据关系并入 [RF-002 契约提案](C_RF002_contract.md)，避免重复写走读报告；没有修改正式业务代码。
- 建立忽略目录 `.runtime/c-venv` 和 `.runtime/c-first-batch`；找到了本机 bundled Python 3.12.14，Node v24.20.0；前端无 node_modules，未安装前端依赖。

### 3. 设计与关键决策

- 复用现有 Case、Document、Evidence、Review、Task，区分网页附件候选、行动步骤候选和待设计的候选事项。
- 第一轮仅文档/样例/实验，不改共享接口、迁移、公共 AI 或 Android 配置；分支从 fetch 后的 origin/main 创建。

### 4. 遇到的问题及解决

- PATH 无 python/py/uv；通过应用依赖定位工具找到 bundled Python，建项目内隔离 venv。
- 缺 pytest/FastAPI/httpx 等；安装先受 WinError10013 网络限制，网络放行后仍遇 PyPI TLS UNEXPECTED_EOF，未完成安装。pip 最后给出 ResolutionImpossible，但上游获取失败，不能认定是实际版本冲突；没有关闭 TLS 或修改 lockfile。
- 改用 stdlib unittest 直接运行生产纯服务模块，保留 API/运行环境阻塞。此方式不代替 FastAPI 集成测试。
- 2026-11-06：显式使用系统已配置的本机代理，默认 pip 解析仍在分离元数据请求时遇 TLS EOF；使用兼容解析器后按原 requirements/lock 安装成功，保留 TLS 校验。后续 `pip check` 无依赖冲突。

### 5. 测试与验证

- `git fetch origin --prune` 成功，origin/main 仍为 ac9e07c；读取 D 分支 d159808 的公共问题表，没有导入 D 的文档或修改其文件。
- 2026-11-05 未启动成功；2026-11-06 已通过现有脚本启动真实后端并完成 HTTP 健康、注册、验证、登录和事项往返，脚本结束后停止服务。29 项定向测试通过；具体命令与边界见 RF-002 补测记录。未执行 Web、浏览器、真机或在线模型测试。

### 6. 运行证据

- 请求链路径见契约；实验脚本见下；本机运行日志在忽略目录 `.runtime/c-first-batch/`，不是团队可直接访问的共享链接。
- 首轮成果 commit `786815c`、PR #2；本次启动证据为脚本输出，未拍截图。原始会话分享/导出：待补充。

### 7. 未完成与限制

- 后端依赖安装和 API 基线验证已补齐；Web 与团队 RF-001 共同样例口径尚未验收。Android 构建及分享验收依赖 A 的 RF-006。

#### 2026-11-10 现有项目试用补记

对上述历史“Web未验证”作范围补充：已在 `d1d8647` 源码启动Vite及FastAPI供本机试用，后端使用 `.runtime/local-preview` 的独立试用库/文件目录，未配置真实LLM。使用本机已有Playwright＋Edge headless在390×844加载首页，点击“执行计划→查看时间网格样例”，并分别加载填表演示与本机课表；无pageerror、无Vite错误遮罩，最后课表页面无横向溢出，后端health为200/local-text-only。首页/网格截图曾在原会话展示。命令及截图证据在原会话，仓库内尚无这次UI验证的可复现脚本/截图索引；未把外部截图或试用库提交。

没有运行完整前端测试/构建、账户完整链路、多浏览器/多尺寸或Android，不能将四个入口检查当成RF-001全员验收。试用时发现沙箱Vite占端口却不响应，清理本次启动的无响应进程后改用本机后台进程成功；没有改生产代码。该条只记录当时启动与验证事实，不保证未来进程持续存活或产物可用于设备验收。

## RF-002｜来源、候选事项与 Case 兼容契约

### 1. 任务信息

- 负责人：C；D 共审 Task/Evidence，A/B 审公共关系。日期：2026-11-05；基线/分支同上。
- 目标：说明现有关系、候选确认前后引用、旧数据兼容和依赖，给出可评审样例。
- 状态：C 侧提案与实验已有阶段成果，2026-11-06 已补后端/API 验证，待 RF-001 共同口径及 D/A/B 确认；整卡未完成。首轮成果 `786815c`、PR #2；本次补测文档在同一分支更新。

### 2. 技术实现

- 新增 `C_RF002_contract.md`：现有/建议关系图、实体基数、最小字段、六类场景、授权/版本/幂等/事务、旧数据与消费者影响、D Q01–Q10 的 C 侧建议及后续依赖。
- 新增 [probe_contract.py](evidence/C_20261105/probe_contract.py)：stdlib unittest，直接调用现有 bind_document、Review 服务和既有 apply_migrations。使用 AST 读取受控仓库 auth/bootstrap 中各唯一静态 SQL 字面量以建立内存 schema，不导入 API、不执行 AST 代码；foreign_keys=ON、合成账户/行、无文件原件或网络。
- 没有实现多候选 API、没有修改生产 schema/迁移；在测试内存库重放既有迁移不等于真实旧库升级验证。

### 3. 设计与关键决策

- 候选确认前用 source_ref，之后映射为 Case 范围 Evidence；同原件可共享，Evidence 不跨 Case 直接复用。
- 保留旧 ID、状态和 Review 门禁。建议事项选择和行动确认分阶段；最终交互、字段、URL、迁移顺序尚待审。
- 公共决策继续以 D 的唯一表为准，本提案只提供 C 意见；没有代替成员签认或对外发送消息。

### 4. 遇到的问题及解决

- 实验复现 case_attachment_documents 的 document_id 主键限制；绑定第二 Case 触发 IntegrityError。文档标为待设计共享关联，未修业务表。
- 首次探针：7 项成功、1 项实验错误，因自写 legacy Task fixture 的 INSERT 多一个占位符；改为10个后8项通过，生产代码未改。首次日志保留。
- 批次只有单 case_id，纯文本无 Document 行、旧单 evidence_id 无法表达多行映射；已列兼容与后续实现边界，未提前迁移。
- 补测遇 Windows 沙箱临时目录无法创建/清理，29项首次均在 fixture 准备阶段出错；改 TEMP/TMP 后沙箱运行仍无进度，已中止。真实启动首试健康检查超时且临时目录清理报 WinError5。使用项目忽略目录作临时目录，在正常本机权限下运行原测试/启动脚本后通过；未改测试断言或生产代码，未判定为业务缺陷。

### 5. 测试与验证

实际环境：Windows PowerShell；bundled CPython 3.12.14；SQLite 内存；无线上服务、模型或真实个人资料。项目 README 的原验证环境为 Python3.11，本次结果不外推为完整安装兼容。

```powershell
# 仓库根，使用实际存在的本地环境
& .runtime/c-venv/Scripts/python.exe -X utf8 docs/development/records/evidence/C_20261105/probe_contract.py
```

最终 **8 tests，OK，退出0**：同原件跨Case绑定/幂等、文档与Case owner校验、Review门禁/重复确认、stale拒绝、同owner跨Case证据拒绝、旧Task ID及done状态保留、附件共享主键限制复现、既有迁移重放不变。限制复现通过代表观察符合现状，不代表共享附件功能已实现。

测试依赖安装实际尝试：bundled Python `-m venv --system-site-packages .runtime/c-venv` 成功；随后 `.runtime/c-venv/Scripts/python.exe -m pip install -c server/requirements.lock fastapi uvicorn python-multipart httpx beautifulsoup4 pytest argon2-cffi email-validator tzdata` 失败（网络权限；重试含 `--retries 0 --timeout 20` 后 TLS EOF）。未改依赖声明，未完成后端环境安装。

其余实际检查：

```powershell
& .runtime/c-venv/Scripts/python.exe -m pytest server/tests/test_review_api.py server/tests/test_review_service.py server/tests/test_document_api.py server/tests/test_link_candidates.py -q -p no:cacheprovider
& .runtime/c-venv/Scripts/python.exe -m uvicorn app.main:app --app-dir server --host 127.0.0.1 --port 18002
& .runtime/c-venv/Scripts/python.exe scripts/check-docs.py
git diff --check
```

- pytest 入口退出1：`No module named pytest`，用例未收集/执行；API 测试未执行。
- uvicorn 入口退出1：`No module named uvicorn`，服务未启动，未监听端口。
- 文档检查退出0：PASS 123 local Markdown link/image targets；只核对本地链接，不含外链/远端内容。Git 提示用户配置目录 ignore 无访问权限，但检查本身通过。
- `git diff --check` 退出0；新文件尚未跟踪，此命令不能替代对新增文件的检查。
- 多候选样例仅设计，未实际运行新接口；没有全量回归、并发、Android/浏览器、真实旧库迁移或在线模型测试结果。

#### 2026-11-06 后端/API 补测

以下结果更新先前“缺少 pytest/uvicorn”的环境阻塞；保留上面的首次失败历史。验证源码仍为 `786815c`（业务基线 ac9e07c），没有新增正式功能。

实际安装命令（仓库根、仅项目 venv）：

```powershell
& .runtime/c-venv/Scripts/python.exe -m pip install --proxy http://127.0.0.1:10808 --use-deprecated=legacy-resolver --retries 1 --timeout 20 --disable-pip-version-check -r server/requirements.txt -c server/requirements.lock
& .runtime/c-venv/Scripts/python.exe -m pip check
```

安装退出0；`pip check` 退出0，`No broken requirements found`。代理地址是本机当前配置，不是团队通用前提；未修改系统设置、TLS、requirements/lock。环境沿用 `--system-site-packages` 的 CPython3.12.14 venv，部分满足约束的库来自 bundled runtime；这不是 README Python3.11 干净安装复现，也不宣称环境完全独立。

实际验证命令（先创建 `.runtime/c-validation-20261106/tmp`，下列环境变量仅作用于本次进程；最终 pytest/smoke 使用正常本机权限）：

```powershell
$env:TEMP=(Resolve-Path .runtime/c-validation-20261106/tmp).Path
$env:TMP=$env:TEMP
& .runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_review_api.py server/tests/test_review_service.py server/tests/test_document_api.py server/tests/test_link_candidates.py server/tests/test_analysis_retry.py server/tests/test_api.py::test_health_endpoint server/tests/test_api.py::test_import_batch_schema_migration_is_applied server/tests/test_api.py::test_task_material_and_edge_reject_cross_case_references server/tests/test_api.py::test_import_batch_persists_mixed_sources_traces_evidence_and_is_idempotent server/tests/test_api.py::test_import_batch_partial_failure_failed_and_failed_source_recovery -q -p no:cacheprovider
& .runtime/c-venv/Scripts/python.exe -X utf8 scripts/smoke-startup.py
& .runtime/c-venv/Scripts/python.exe -X utf8 scripts/check-api-contract.py
```

| 检查 | 输入/预期 | 实际结果 |
|---|---|---|
| 定向 pytest | 合成账户/通知/文件，内存 SQLite；确认门禁、UNKNOWN、依赖、stale/幂等、旧 Task 保留、事务回滚、owner/跨Case拒绝、附件授权、失败恢复及批次多来源 | **29 passed，5 warnings，3.49s，退出0**；不是全量回归 |
| 真实 HTTP 启动 | 随机本机端口、独立临时库；健康→注册→验证→登录→新建/读取事项，从非仓库 cwd 启动 | PASS，退出0；进程由脚本在 finally 中终止，不保持服务运行 |
| OpenAPI 基准 | 指纹与已接受基准一致 | PASS，退出0，`aa40e470df16fa9b2143aa452c92dab9debaa18467e3b9a7694cbeb95df838ed`；未重写基准 |

5条警告来自 Starlette/httpx、AnyIO BlockingPortal 和 FastAPI on_event 弃用，未为消除警告改公共依赖。API 用例使用 TestClient；网页获取和 OCR 等部分由现有用例替身隔离，不代表公网下载、真实 OCR 或模型效果通过。真实 TCP HTTP 检查仅覆盖表中启动链，不冒充完整通知业务的真机闭环。

当前仍未执行前端测试/构建、Web 浏览器交互、Android、在线LLM、真实旧库升级、新候选API与并发确认验收。29项通过不能视为 RF-002 契约已批准或整卡完成。

### 6. 运行证据

- 本分支中的契约与探针；本地日志 `.runtime/c-first-batch/probe.txt`（最终8项通过）、`probe-first-attempt.txt`（首次fixture错误）、`api-tests.txt`、`startup.txt`（入口缺依赖）、`docs.txt`（文档检查通过）。日志未提交、其他成员可用脚本复现。
- 参考的 D 交付：[PR #1](https://github.com/Hanxx1/RuleFlow/pull/1)，核对版本 d159808；不是 C 的实现/测试证据。
- 补测日志本机位置：`.runtime/c-validation-20261106/install.txt`（默认解析失败）、`install-legacy-resolver.txt`（安装成功）、`pip-check.txt`、`api-tests.txt`（沙箱fixture失败）、`api-tests-workspace-temp.txt`（中止，无完成结论）、`api-tests-local.txt`（29 passed）、`startup.txt`（首试失败）、`startup-local.txt`（HTTP通过）、`api-contract.txt`。这些日志位于忽略目录，未提交，不是公开共享证据。
- C 首轮成果 `786815c`、[PR #2](https://github.com/Hanxx1/RuleFlow/pull/2)；共同签认、截图和原始 Codex 会话分享/导出：待补充。本次原测试/脚本已在仓库中，其他成员可按命令复现。

### 7. 未完成与限制

- RF-001 样例口径；D Q01/Q02 的 Evidence/独立Task、Q03 skipped、Q05 删除引用；B 文件与草稿/资料边界；A/B 对交互和迁移顺序的确认。
- 待团队评审才能定稿或进入依赖公共契约的正式功能；现在仍可完善独立走读/样例。RF-014/015/016/017、020/021、独立Task及共享附件功能均未在本轮实现。
- 公共文件修改须先沟通；首轮成果已推送并发起PR，本次获用户授权将补测文档提交至同一远端任务分支，保持待评审状态，不合并主分支。

#### 2026-11-09 C 侧交叉评审补记

在 `docs/RF-002-contract-review` 分支（基线 `ce597a1`）完成 PR #3 的五项 C 侧审阅，逐项意见、给 D 的依赖样例及与 B 的来源移交提议见 [C 契约第 9 节](C_RF002_contract.md)。本轮改动限于两份 C 文档。RF-015 迁移顺序待 A/B 与 C/D 确认，公共决定由 D 回写。

从仓库根运行以下命令。首次沙箱运行在 pytest 临时目录创建阶段遇到 24 个 fixture 错误，以正常本机权限重跑同一命令，**24 passed，5 warnings，5.27s**。覆盖新增 10 项与既有 14 项，警告来自 FastAPI/Starlette 测试及生命周期接口。使用隔离内存库和合成账户。本轮未运行全量回归或三个已知缺口的探针。证据为本次命令输出及 [边界测试源文件](../../../server/tests/test_schedule_boundaries.py)，原始会话归档待补充。

```powershell
.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_schedule_boundaries.py server/tests/test_schedule_drafts.py server/tests/test_schedule_splits.py server/tests/test_schedule_preferences.py server/tests/test_schedule_series_locks.py server/tests/test_client_calendar.py -q -p no:cacheprovider
```

#### 2026-12-03 续：#81 三项评审修复与定向回归

1. **任务信息** — C；用户授权开始最近开发，沿既定优先级修复 #81 / `e469a86` 的三项明确评审问题，分支 `feat/RF-014-live-preview`。fetch 后 main 为 `92c9288`，原分支无外部更新、工作区干净。本轮修复保留未提交、未推送，未创建或合并远端 PR。同步 main 时误用普通 merge，生成一个本地合并提交（精确 SHA 见 Git 回执）；这是同步历史，不是本轮修复提交，未推送。用户未授权本次提交，后续不继续提交。
2. **技术实现** — `server/app/ai.py` 仅将 `complete_notice_json` 的传输改为 AsyncClient + asyncio.wait_for，涵盖响应头和逐块正文读取并在超时取消、关闭响应；保留同步宿主入口、单次尝试、响应容量限制及安全错误。`notice_candidate_generation.py` 在原行扫描前检测 ASCII 标识符内部空白，若压紧空白后出现跨间隔的手机号/证件/卡号/邮箱或8～20位未知数字则拒绝本次发送，不改原文、行 ID 和定位；原本可脱敏的连续内容仍走既有行偏移映射。`api/notice_candidates.py` 将 APP_ENV strip/lower 后限制为 development/dev/test/integration，缺失、未知和生产拒绝，仍需显式开关。新增/更新三个对应测试文件及 `RF014_LIVE_PREVIEW.md`，没有接口/迁移/前端变更或新增依赖。
3. **设计与关键决策** — 采用异步取消阻止慢速分块续延读取时限，不依赖每次 socket read 重置的超时；取消本地读取不代表撤销供应商费用。OCR 修复采用拒绝发送而非重建正文，避免制造新 Evidence 定位；此保护是启发式，数字跨空白可能保守拒绝，不宣称通用 OCR 纠错或完整去标识。原同步宿主由 FastAPI 同步路由/业务线程调用；直接在已有事件循环中调用该同步方法仍不支持。正式生产开放和 RF-016 等范围未扩展。
4. **遇到的问题及解决** — 默认 fetch 因代理不可达失败，授权网络环境后成功。沙箱测试卡于 Windows asyncio socketpair 的本机 accept，faulthandler 指向事件循环初始化；停止相关测试进程后在授权本地回环环境正常运行，没有改断言规避问题。首轮89通过、2失败：压紧所有空白造成既有邮箱用例误拒绝，测试注入的缺 type 隐私 finding 触发 KeyError；改为仅检测 ASCII 标识符内部空白并兼容缺类型，让原定位验证继续拒绝无效区间。随后完整相关回归全部通过。
5. **测试与验证** — 使用已有 `.runtime/c-venv/Scripts/python.exe`（Python 3.12.14），TMP/TEMP 指向本工作区 `.runtime`，执行 `python -m pytest server/tests/test_notice_candidate_transport.py server/tests/test_notice_candidate_generation.py server/tests/test_notice_candidate_http.py server/tests/test_notice_candidate_storage.py server/tests/test_notice_candidate_service.py server/tests/test_notice_candidate_preview.py server/tests/test_notice_candidate_content.py server/tests/test_notice_candidate_validation.py -q -p no:cacheprovider --basetemp=.runtime/rf014-review-final --tb=short`：**291 passed，5项既有弃用警告，14.24秒，退出0**。新增17项：慢响应头/慢分块2项，断行号码/邮箱5项，环境拒绝与规范化白名单10项。合成 HTTP transport 检查单次尝试及正文取消关闭；真实隔离认证/上传/SQLite 检查门禁与零写入。OpenAPI 匹配既有 `a9d6601b042fec0a5dd3bdef93779a4cdcea6007d8c8e9f42e03afbb9b7bed94`；文档315个本地目标、路径及 diff 检查通过。未运行全量后端、前端构建或设备测试。
6. **运行证据** — [PR #81](https://github.com/Hanxx1/RuleFlow/pull/81) 的三项评审、本次 Git/pytest/脚本回执；临时隔离测试产物 `.runtime/rf014-review-final` 不提交。原始 Codex 会话分享链接或导出待保留；无 APK。
7. **未完成与限制** — 三项修复待用户确认提交并送复审，本地合并历史也需一并说明；未调用真实模型、真实校园通知或 Android，不把 MockTransport 当真实供应商网络验收。候选公开落库、RF-016、预算/幂等及课程真实业务仍按原具体接口/迁移确认依赖推进。未修改 B/D 记录、执行器或其他工作区。

**本轮提交授权补记（2026-12-03）：**用户明确要求“提交并推送”。再次 fetch 后远端 main 仍为 `92c9288`、原任务分支仍为 `e469a86`，无外部增量。本次提交上述8个文件的三项修复、测试和说明；此前本地主线合并提交 `d186436` 随分支正常推送，不重写历史。最终 diff 已检查，业务代码与291项通过版本一致，本轮未重复产品测试。提供最终 PR DES；仅推送既有任务分支，不创建新 PR、不合并。最终提交 SHA、推送及 CI 状态以本轮 Git/GitHub 回执为准。

#### 2026-12-04 续：#81 慢 DNS、OCR 局部检测及响应契约增量修复

1. **任务信息** — C；用户明确要求开始开发，按前轮核查收口 #81 最新复审。fetch 成功，main 仍为 `d2ba5ec`，原任务远端及本地 HEAD 均为 `1e70398`，工作区原本干净。复用 `RuleFlow-RF014-live-preview` / `feat/RF-014-live-preview`，仅处理本 PR 增量，不混入其他切片。状态：本地修复及定向验证完成，未提交、推送或合并；此前提交授权不沿用本轮。

2. **技术实现** — `ai.py` 为预览独立循环提供 `_notice_getaddrinfo`：系统 DNS 在短生命周期 Python 子进程执行，沿同一绝对时限取消，退出前杀死/回收进程和管道；仅传主机、端口及解析选项，环境只保留系统/临时目录变量，Windows 隐藏窗口。HTTP/TLS/单次尝试和响应限制沿用，不改其他 Provider 方法。校验 choices 包络及过深 JSON，统一抛 `AIInvalidOutput`。`notice_candidate_generation.py` 以有限局部窗口取代全文压紧空白，保留原行/偏移，拦截相邻数字行中的拆分号码及分段邮箱，正常年月日保留，敏感标签不按日期放行。`api/notice_candidates.py` 明确成功、401旧字符串及其余错误包络和 no-store 声明；不改变响应序列化。更新三个对应测试文件、接口指纹、本接入说明及本人记录。使用已锁定 AnyIO，无新增依赖或迁移，无前端/B/D/Android改动。

3. **设计与关键决策** — 仅取消异步请求不能消除默认 executor 中阻塞 DNS 的退出等待；将该查询隔离为能终止的进程，不遗留无限后台线程。进程只做 DNS，模型配置/原文不进入参数及继承环境。AnyIO 取消会重复打断普通清理，回收在 shield scope 内执行。数字窗口最多20段/20位，邮箱最多5段/344字符，段间最多8空白；完整合法年月日与敏感标识分别处理，不重建正文或扩大为通用 OCR 纠错。OpenAPI 按实际响应建模，保留认证旧协议；仅文档声明的变更不改变业务数据。

4. **遇到的问题及解决** — 首轮失败复现为6 failed、66 passed：慢 DNS 在0.15秒预算下约2秒才返回、拆分年月日误拒、4种 choices 异常逸出。另用独立进程加载 HEAD 原隐私函数运行调整后的相邻数字行样例，1 failed、2 passed，证实拆分手机号可漏检；未修改工作区源码作此基线复现。首版修复71 passed、1 failed：AnyIO 取消打断子进程回收并产生管道析构警告；加 shield 清理后该测试17项通过且不再出现该警告。契约比较初次误将新增 schema 预期写为9个，断言失败未更新指纹；检查实际为8个预览模型及5个被引用的 AIAnalysis 模型，按精确13个允许集合比较通过才更新基线。

5. **测试与验证** — Windows/Python3.12.14，复用 `../RuleFlow/.runtime/c-venv/Scripts/python.exe`；TEMP/TMP 指向任务 `.runtime`，隔离 SQLite、合成原件及认证账户，DNS/HTTP成功路径仅访问本机。正常本机权限执行：

   ```powershell
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest --rootdir=. --basetemp=.runtime/review2-final server/tests/test_notice_candidate_transport.py server/tests/test_notice_candidate_generation.py server/tests/test_notice_candidate_http.py server/tests/test_notice_candidate_storage.py server/tests/test_notice_candidate_service.py server/tests/test_notice_candidate_preview.py server/tests/test_notice_candidate_content.py server/tests/test_notice_candidate_validation.py server/tests/test_ai.py server/tests/test_analysis_retry.py -q -p no:cacheprovider --tb=short
   ```

   **327 passed、5项既有弃用警告，15.64秒，退出0**。包含重复慢DNS调用按时返回且所有查询进程已退出、真实本机 HTTP 仅一次请求及解析子进程成功退出、DNS失败、慢头/慢体、畸形包络502零写入、跨行手机号/邮箱、正常日期及敏感标签、OpenAPI与实际响应核对，以及既有存储/候选/旧分析重试。完整OpenAPI与 HEAD 对比仅改变预览响应声明及其13个引用schema，其他字段一致；`scripts/check-api-contract.py` 匹配 `4aea7388e51efcaff728e5f5b2925d160508f5d9bdc7ea80469e35972974cc00`，`git diff --check`、315个本地文档目标及路径检查通过。未跑全量后端、前端、真实模型、Linux/Python3.11或设备验收。

6. **运行证据** — 本轮失败/通过命令回执及三个测试源文件；[PR #81](https://github.com/Hanxx1/RuleFlow/pull/81) 的2026-12-03增量复审意见。隔离测试目录 `.runtime/review2-*` 为实际本地测试产物，不提交；无本轮commit、远端CI或APK。原始 Codex 会话分享/导出待用户保留。

7. **未完成与限制** — 修复保留本地待评审，尚未推送到 #81。DNS方案须部署环境允许启动 Python 子进程，其他平台和打包方式未验；隐私仍是有限启发式，不能保证任意断行/错字均被识别。预览仍非持久候选，不开放生产或课程多目标；正式生成/账本预算、#92后的v23注册和RF-017确认页按原顺序另推进。本轮不代表 RF-014 整卡完成，不代签公共方案或修改其他成员记录。

**本轮提交授权补记（2026-12-04）：**用户明确要求“提交并推送”。提交前再次成功 fetch，main 仍为 `d2ba5ec`，#81 原任务分支远端仍为 `1e70398`，无外部增量。复核实际 diff，本次仅提交上述9个文件；业务与测试源码保持327项回归通过时的版本，未重复运行产品测试。提交前空白检查通过；本条“未提交/未推送”保留为开发阶段快照，最终提交及远端状态以本轮 Git 回执为准。正常推送到已有 `feat/RF-014-live-preview`，提供供 #81 使用的 PR DES，不创建新 PR、不代发评论或合并。远端 CI 结果与本地测试分别报告。


#### 2026-12-04 续：#81 慢 DNS CI 回归与冷启动截止检查

1. **任务信息** — C；按用户要求排查 #81 最新 CI，复用 `feat/RF-014-live-preview`。同步最新 main `fcbd7ca`，已通过部分不重做；本轮修复本地完成，未提交推送。
2. **技术实现** — `test_notice_candidate_transport.py` 在计时前构造实际 TLS transport，使原150ms慢DNS用例确实进入解析阶段，保留两次调用、0.9秒返回界限、实际子进程全部退出及数量断言。另增冷客户端初始化耗尽预算的回归；`ai.py` 在客户端建立后、发请求前再次检查绝对截止时间，超时不启动DNS/HTTP。无接口/DTO、隐私或Provider扩展。
3. **设计与关键决策** — 分别验证冷初始化耗时与慢DNS取消，避免把未进入解析的时序现象误当作解析回收失败。截止时间仍从同步调用起算，不重置预算、不增重试、不放宽原慢DNS阈值；实际调用和清理保持原实现。
4. **遇到的问题及解决** — 读取 CI run 47245735665 / job 144748421687，实际失败为 `assert processes`、列表为空；TimeoutError及返回界限断言已通过。冷启动新增测试首次失败，证明同步客户端初始化耗尽预算后仍可能开始DNS；增加发送前检查后通过。全量首次在仓库内临时目录出现14项备份保护失败；移到工作区外仍失败，进一步定位本机用户目录祖先有.git。最终使用系统Temp的独立合成目录重跑，同一保护与断言全部通过，未修改备份代码或测试。早期沙箱挂起的本轮pytest两层进程已精确清理。
5. **测试与验证** — Windows/Python3.12.14：修复前transport文件20 passed；冷初始化新增回归首轮1 failed/20 passed，修复后 transport/generation/http/ai/analysis_retry 五文件128 passed。最终在系统临时目录执行 `python -X utf8 -m pytest server/tests -q -p no:cacheprovider --basetemp=<系统Temp独立目录> --tb=short`：839 passed、6 skipped、5项既有弃用警告，73.65秒；6项为原有未启用真实模型测试。前两次完整运行各14 failed/825 passed/6 skipped均为备份输出位置限制，不计通过。OpenAPI保持 `4aea7388…`，文档327目标、路径与diff检查通过（本条记录更新后再做最终检查）。未重跑前端/浏览器或Android。
6. **运行证据** — 本轮实际CI只读日志、Git/pytest回执、测试源文件；最终合成测试目录为系统Temp下 `campusweave-pr81-c1ea5c386b274b14b252216e206ffd4e`，不是生产数据，不提交。原有 #81 head `fe1cb4f`，本轮commit/远端CI待推送后取得。原始Codex会话分享/导出待用户保留，无APK。
7. **未完成与限制** — 本机Python3.12通过不等于远端Windows/Python3.11 CI已通过；尚未提交推送或重新触发CI。部署仍须允许受控解析子进程。真实Provider费用/usage、生产开放及正式候选生成账本接入不属于此修复，继续按原方案推进。


## RF-009/010｜v24 AI 操作与预算账本内部切片（2026-12-04）

### 1. 任务信息

C；用户明确“AI账本继续按v24及原定方案推进”。从最新 main `fcbd7ca` 建立 `feat/RF-009-ai-ledger` / `RuleFlow-RF009-ai-ledger`，复制 #89 同一正式v23前置供本地组合；新增账本已实现及隔离自测，未提交推送、未上线或开放真实调用。

### 2. 技术实现

原 `23-ai-ledger.sql` 精确复用为 `db_migrations/024_ai_ledger.sql`，新 `schema_upgrades/v024_ai_ledger.py` 经原运行器注册v24，结构依赖users、requires=(2,)，连续应用顺序在v23之后。`services/ai_ledger.py` 提供 claim、reserve_attempt、finish_attempt、release_unsent_claim，owner/key规范化摘要、成功指针复放、服务器lease、锁内预算与尝试状态、真实用量和未知预留。只新增内部服务，无HTTP/Provider接线或新依赖。

### 3. 设计与关键决策

沿用原两表/部分唯一索引，不改已发布迁移或预算单位。输入摘要含能力/schema、隐私/提示版本、输入与模型参数；不存原文或凭据。预算回调必须是受信服务端配置并在写锁内读取，缺配置拒绝；账户/全局桶同时计算，已结算按实际、未决/unknown按预留。网络由宿主在预留提交后单次发送；明确未发送才释放、失败重试需显式授权并旋转token，超时未知不自动夺权。成功状态/安全结果指针同事务写入。Demo重置不删除费用账本，避免清空既有用量。

### 4. 遇到的问题及解决

新工作区首次未创建.runtime父目录导致10个fixture setup errors，未执行业务断言；补目录后10项通过，追加跨owner全局预算及已计费失败重试后11项通过。迁移失败注入验证DDL/台账完整回滚，未删除断言或跳过失败。

### 5. 测试与验证

Python3.12.14，真实文件SQLite/独立连接、合成账户，无网络。`pytest server/tests/test_ai_ledger.py server/tests/test_candidate_migration_startup.py server/tests/test_v022_task_evidence_scope.py server/tests/test_migration_runner.py server/tests/test_notice_candidate_storage.py -q -p no:cacheprovider --basetemp=.runtime/ledger-final --tb=short`：85 passed、5项既有弃用警告，9.18秒。11项账本测试覆盖抢占、账户/全局预算、未知计量、重放/冲突、旧token拒绝、计费失败显式重试、实际超预留、写回故障、锁边界、非空v20逐行/原件摘要及v24登记失败回滚重试。未执行全量后端或真实Provider。

### 6. 运行证据

实际Git/pytest回执和 `server/tests/test_ai_ledger.py`；忽略临时目录 `.runtime/ledger-final`。v24与原归档SQL逐字一致；v23前置沿用#89。当前commit/PR/CI为待补充；原始会话分享/导出待用户保留，无APK。

### 7. 未完成与限制

这是可评审的账本内部切片，不是RF-009/010整卡完成。A的预算单位/额度/计价、B复用宿主、真实Provider usage适配、候选发布结果指针接入及人工核清unknown流程仍待既定公共协调；进程崩溃后的running/in_flight尚无恢复入口，会保留预留并阻止重复执行；没有默认额度、自动重发或人工核销接口。不改#81预览开放范围。#89合入并同步前置后再安排本切片评审/合入；本轮未获提交推送授权。


**本次提交推送授权补记（2026-12-04）：** 用户已明确“提交并推送”。提交前再次 fetch，最新 main 仍为 `fcbd7ca`；复核工作区、实际 diff 及无冲突状态。本轮按已汇报且验证的增量提交，保留既有实现和上游公共接口；记录中“未提交/未推送”为开发阶段快照，最终结果以本次 Git 回执为准。准备实际改动、真实测试、依赖顺序和限制的 DES；仅推送任务分支，不创建或合并 PR。原始 Codex 会话分享或导出仍待用户保留。

**v24提交前置同步与追加验证（2026-12-04）：** 已实际合并 #89 最新操作键修复 `025ffd5`，保留其原确认实现、测试及记录。正式v24加入后，原v23升级用例的默认初始化预期现为1–24，仍精确核对v23名称、checksum、DDL和全部原业务断言；新增明确的v23边界用例证明仅应用1–23时没有AI表、追加v24后1–23台账逐项不变，不通过删表或跳过用例迁就测试。账本、确认、升级、v21/v22、运行器及候选存储七文件144 passed、5项既有警告，19.75秒，隔离产物`.runtime/ledger-submit-compat`；本轮账本12项。与先前85项有重复，不相加作为独立总数。当前服务/DDL与原85项版本一致，仅追加兼容断言及同步前置文档；未增加HTTP/真实Provider。合并后OpenAPI仍为#89的 `088a217a…`，v24本身不加接口。


**推送后CI增量修复（2026-12-04）：** 第一轮提交 `d3e0df5` 已推送到原#81；最新CI run `47317342609` 的慢DNS及冷启动用例通过，但两项慢响应头/正文用例失败，2 failed/837 passed/6 skipped。日志明确显示 mock peer 未被调用（calls=[]）：旧测试仅替换AsyncClient，生产代码调用其构造前仍先求值并创建真实TLS transport，新增发送前截止检查按预期拒绝，测试未进入要测的响应阶段。将测试注入改为替换 AsyncHTTPTransport 工厂，继续使用真实 AsyncClient 和 MockTransport，让慢头/慢体测试不构造被丢弃的真实TLS上下文；保留80ms、0.6秒返回、一次请求和响应关闭全部断言，不删测试或放宽阈值。合成transport/generation/http/ai/analysis_retry五文件128 passed、5项既有警告，8.91秒（`.runtime/submit-ci-transport`）。本次仅测试及本人记录，生产代码、OpenAPI及其他已通过实现不再变化；沿用用户“提交并推送”的本轮授权追加提交到原分支，远端最终结果继续核对。


#### 2026-12-04 续：#81 按评论简化剩余TLS初始化修复

1. **任务信息** — C；用户明确收缩#81，仅处理TLS/客户端初始化突破截止时间，并要求评估评论简化方案；OCR正常日期误拦降为非阻塞。已读取评论 `7411830969`：建议优先预初始化/复用安全TLS，不扩展Provider。原分支 `feat/RF-014-live-preview`，远端head `05f2235`、main `02d9c88`；本轮最小本地增量，未提交推送或合并。
2. **技术实现** — `ai.py` 新增一次性 `initialize_notice_tls`，HTTPX安全默认上下文保存在进程内；未就绪时调用明确不可用，预览AsyncHTTPTransport显式复用上下文。预览路由增加启动初始化钩子。新增transport两项及HTTP一项TLS回归，更新 `RF014_LIVE_PREVIEW.md` 及本记录；未改OCR生成服务、前端、配置、DDL或契约，未增依赖。
3. **设计与关键决策** — 评论方案合理，直接消除计时请求里的证书加载，而非再包一层线程/进程或把计时起点后移。复用SSLContext而非跨asyncio.run复用AsyncClient/连接池；保留CERT_REQUIRED、check_hostname及HTTPX环境证书语义，证书变化重启。初始化失败不使Demo启动失败，预览安全503且不在请求中补做初始化。保留已通过DNS/响应取消实现；不声称能硬中断任意人为阻塞的同步代码。
4. **遇到的问题及解决** — 原实现只能在同步初始化完成后检查deadline，无法阻止其本身占用过长。启动时预热和请求复用使这段证书I/O移出请求调用。无新增测试失败，未放宽既有deadline、删除断言或跳过测试。
5. **测试与验证** — 既有Windows/Python3.12.14、隔离认证/SQLite与合成HTTP。首轮transport/http59 passed；新增未就绪HTTP503/health/零写入后，`pytest server/tests/test_notice_candidate_transport.py server/tests/test_notice_candidate_http.py -q -p no:cacheprovider --basetemp=.runtime/tls-preinit-final --tb=short`：60 passed、6项生命周期/测试兼容弃用警告，7.27秒。新增延迟0.3秒证书加载在启动阶段完成，两次0.15秒请求复用同一安全上下文且不再加载证书；失败初始化后两次调用均不创建客户端、不重试初始化；HTTP503/no-store/DB不变及health200通过。OpenAPI仍 `4aea7388e51efcaff728e5f5b2925d160508f5d9bdc7ea80469e35972974cc00`。真实HTTP启动冒烟、文档/路径/diff检查按本轮实际工具回执；未重做全量评审、全量后端、前端、真实模型或Android。
6. **运行证据** — #81评论及本轮测试/源码/脚本回执；忽略目录 `.runtime/tls-preinit-final`。HTTPX官方SSL文档支持传入预建SSLContext，安装版本源码核实该路径不再load CA。无本轮commit/远端CI/APK；原始Codex会话分享/导出待用户保留。
7. **未完成与限制** — OCR正常日期组合误拦登记为已知非阻塞，保留保守隐私检测/人工核对提示，后续正式生成接入结合实际通知验证；本轮未新增OCR样本或效果验证。预览仍默认生产关闭且不持久化，不扩展为正式生成/通用隐私系统。CA配置变更需重启；未就绪的独立内部调用必须先初始化。本次最小增量保留本地待确认，不能称远端#81已更新或已合入。


**TLS最小修复提交授权补记（2026-12-04）：** 用户明确“提交并推送”。当前#81本地/远端head同为 `05f2235`，无分歧，已复核6个文件的实际diff及既有60项定向测试/启动/契约/文档结果。本次先提交已确认的TLS预初始化增量与OCR非阻塞说明。fetch发现main已推进至 `b83782e`（#89/#91/#93已合入），同名notice_candidates.py现为正式确认路由；后续同步须保留主线文件及所有公开接口，以独立预览模块命名消除冲突，不能选一侧覆盖。按用户授权推送原#81分支并提供DES，不代合并PR。原先“未提交”保留开发阶段快照，实际状态以Git回执为准。
#### 2026-12-03 续：按批次恢复最新候选内部服务与公共接入提案

1. **任务信息** — C；用户授权下一阶段开发，并要求先提供需要沟通的信息。fetch后main仍为`92c9288`，从其新建独立工作区`RuleFlow-RF015-recovery`及分支`feat/RF-015-latest-candidate-recovery`。本轮内部恢复切片已实现并验证，公共入口未实现；未提交推送。
2. **技术实现** — `notice_candidate_storage.py`新增`read_latest_candidate_set`，复用抽取出的同连接读取函数。授权批次后按analysis_version读取最新集合；无集合返回None，过期集合保留待核对原因，不回退旧版、不调用模型。SAVEPOINT覆盖批次授权、集合选择、决策及来源核验，不提交调用方外层事务。`test_notice_candidate_storage.py`新增6项回归；新增[公共接入提案](../RF015_PUBLIC_INTEGRATION_PROPOSAL.md)，给A协调具体URL/DTO/AI账本及迁移依赖，未注册路由或改数据库。
3. **设计与关键决策** — 复用v21内部结构与原历史读取行为，区别无权/不存在、尚未保存和已过期。最新分析即使空候选或过期也不回退，以免呈现旧决策为当前结果；owner来自未来认证宿主，不允许匿名授权。公开投影、错误和联网幂等/预算按项目规则待A协调，不因普通开工指令视为获批。
4. **遇到的问题及解决** — 默认网络fetch受代理影响，授权环境成功。测试沿用已知需本地回环的Windows asyncio环境执行，无断言删除或跳过；本轮测试无失败。
5. **测试与验证** — 已有c-venv Python，TMP/TEMP为本工作区.runtime。实际运行`python -m pytest server/tests/test_notice_candidate_storage.py server/tests/test_candidate_migration_startup.py -q -p no:cacheprovider --basetemp=.runtime/latest-recovery --tb=short`：**51 passed，5项既有弃用警告，9.32秒，退出0**。新增6项覆盖空批次零调用/零写入、跨owner/不存在拒绝、最新版本及决策恢复、来源过期不回退、外层事务可回滚；原存储/启动断言全部保留。未执行全量后端、前端、真实模型或真机；文档/路径/API检查以本轮命令回执为准。
6. **运行证据** — 本轮Git和pytest回执，隔离临时目录`.runtime/latest-recovery`；无真实数据、新提交或APK。原始Codex会话链接/导出待保留。
7. **未完成与限制** — 公开API、页面恢复、联网生成持久幂等与预算、RF-016事务均未实现。需用户转达提案给A/B/D，具体确认后再实施；不代发团队消息或签认。最新读取只保证同SQLite读视图与当前原件检查，不保证返回后来源不变，未来写入仍须再次核验；不将本切片计作RF-015整卡完成。#81修复仍在独立已推送分支，未混入此main基线切片。

#### 2026-12-03 续：最新主线收口与RF-016组合验证

1. **任务信息** — C；用户明确开始收口RF-015内部恢复切片。再次fetch后main仍为`d2ba5ec`，检查已有改动和上游变更路径后，在原`feat/RF-015-latest-candidate-recovery`工作区安全fast-forward至main，原改动完整保留。当前为本地实现/验证就绪，未提交推送，不创建或合并PR。
2. **技术实现** — 沿用本节`read_latest_candidate_set`与同连接历史读取提取，补齐12项latest用例（含参数化），新增空结果、授权无结果批次、读取异常事务清理和真实文件WAL双连接读取一致性验证；更新`C_RF015_CANDIDATE_STORAGE.md`、公共接入提案及本记录。另保留[组合探针](evidence/C_20261203/test_rf015_rf016_compat_probe.py)，从latest版本/决策走RF-016 create/ignore及回执复放。无HTTP、Schema、数据库迁移、公共AI、前端、Android或B/D代码修改，无新增依赖。
3. **设计与关键决策** — 最新空集合与未保存严格区分；不能用旧分析替代最新过期/空结果。保存决策与发布新版本发生在独立连接，读取当前集合、状态及决策保持一个SQLite快照。读错误释放本函数savepoint，保留调用者外层事务。恢复仍返回内部结构，终态依独立确认回执，不向本轮接口擅加字段或批准公开投影。RF-016已确认范围和#75已合入事实同步回提案，避免重复索要批准。
4. **遇到的问题及解决** — 无产品失败；首次diff检查发现新增测试区多余行尾空白，已移除。原工作区落后5个main提交，fast-forward没有冲突、不产生合并提交。组合验证另建`RuleFlow-RF015-RF016-validation`，detached HEAD为`5956f26`，仅叠加本轮storage模块/测试及本地探针；没有修改原RF-016工作区或实施远端合并。
5. **测试与验证** — Windows，Python复用`../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8`，隔离认证账户/SQLite/合成原件及模型；均未调用真实模型。实际命令：

   ```powershell
   # RuleFlow-RF015-recovery工作区，最新main业务基线
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_notice_candidate_storage.py server/tests/test_candidate_migration_startup.py server/tests/test_v022_task_evidence_scope.py -q -p no:cacheprovider --basetemp=.runtime/rf015-recovery-final --tb=short
   # 独立组合工作区：RF-016 5956f26加本轮storage模块/测试
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_notice_candidate_confirmation.py server/tests/test_notice_candidate_storage.py server/tests/test_candidate_migration_startup.py server/tests/test_v022_task_evidence_scope.py server/tests/test_review_api.py server/tests/test_review_service.py -q -p no:cacheprovider --basetemp=.runtime/rf015-rf016-compat --tb=short
   # 将上方已归档的组合探针复制到组合工作区server/tests，再显式运行
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_rf015_rf016_compat_probe.py -q -p no:cacheprovider --basetemp=.runtime/rf015-rf016-probe --tb=short
   ```

   主线三文件 **61 passed，5项既有弃用警告，11.09秒**；组合六文件 **110 passed，5项既有弃用警告，16.77秒**；组合探针 **1 passed，5项既有弃用警告，1.09秒**。三次结果独立报告，存在重复覆盖，不相加当不重复测试总数。探针确认latest版本/决策可供确认，成功项和ignore回执可重放，重复读取零新增资源。RF-016的v24仍由其测试fixture应用既定载荷，不伪造v23/v24台账。实际执行`check-api-contract.py`保持主线指纹`57fdbabc46aa98c2bac5380aab0ce2b9798c4451abea73fdc9ba0d7230e99546`；`check-docs.py`315个目标、`check-paths.py`、`check-demo.mjs`8份副本及`git diff --check`均通过。未执行全量后端、前端、浏览器、真实模型、生产升级或Android。
6. **运行证据** — 上述真实命令回执和源测试；任务临时目录`.runtime/rf015-recovery-final`，组合工作区临时目录`.runtime/rf015-rf016-compat`、`.runtime/rf015-rf016-probe`。任务与组合工作区storage模块SHA-256相同：`f9b20e4fc213c5ee2bd096d1fc30906ea6a9a1931a35517749c9daf9a04d6be7`。组合探针已复制归档；其他成员复现需先在独立环境组合RF-016 `5956f26`与本轮模块/测试，再把探针复制到server/tests运行，main默认测试不收集该文档目录。提交/PR待补充，无APK；原始Codex会话链接或导出待保留。
7. **未完成与限制** — 本轮只完成内部恢复切片收口，不声称正式导入页面或生成持久幂等已就绪。RF-015公开latest/history/decision及生成入口依提案协调；v24注册依连续迁移安排，RF-017/课程真实执行另行接入。组合验证不等于两分支已合并或生产迁移通过。六个交付文件保留本地待评审，本轮尚无提交推送授权；上方旧快照中“RF-016事务未实现”由独立PR #89实现事实更新。

**提交授权补记：**用户随后明确要求“提交并推送”。再次fetch后main仍为`d2ba5ec`，远端尚无同名任务分支。本次提交上述内部服务、存储测试、接入说明、公开接口提案、组合探针和本人记录，共六个文件，推送`feat/RF-015-latest-candidate-recovery`。业务/测试代码与61项主线、110项组合及1项探针通过版本一致，提交前复核实际diff和空白，不重复运行产品测试。提供PR DES，不创建或合并PR；原先“未提交”保留为开发快照，最终SHA及远端状态以Git回执为准。提交推送不表示提案中的公共接口获批或RF-015整卡完成，原始Codex会话证据待保留。

#### 2026-12-03 续：已确认RF-015 HTTP接入与终态保护

1. **任务信息** — C；用户转达队友确认三个读取/草稿接口和RF-017页面后，明确“开始开发”。成功fetch后main仍为`d2ba5ec`，从已推送恢复`2f8f5ec`建立独立工作区`RuleFlow-RF015-http`、分支`feat/RF-015-candidate-http`；原文档确认分支及其他工作区保留。本轮接口/核对页实现及自测就绪，尚未提交推送/PR，RF-015/017整卡未验收。
2. **技术实现** — 新增`server/app/api/notice_candidate_sets.py`及main注册，实现授权latest/history/decision三个接口、严格请求模型、显式响应投影、最小confirmation投影、同连接SAVEPOINT、no-store和内容无回显的错误。storage在BEGIN IMMEDIATE内先查可选v24正式回执，终态受控409；不建表。新增17项API用例；页面及前端文件见下方RF-017主记录。新增[接入说明](../RF015_RF017_SAVED_REVIEW.md)，更新原提案和存储说明，归档[真实确认组合探针](evidence/C_20261203/test_rf015_http_rf016_probe.py)。
3. **设计与关键决策** — 使用独立路由模块避免与#89确认路由同名冲突；内部source_snapshot不直接出HTTP，候选页仅消费标题/摘要、UNKNOWN、原句及真实Document/line定位。读取与终态投影同快照；已正式create/link/ignore均不再改草稿。允许无v24时先恢复/核对，不修改迁移号或注册。新OpenAPI只增加已批准三路径和DecisionInput/_Decision模型，移除这五处后与旧指纹完全相同，才更新基准为`bc946d04028864b18f27e4b0af98783b9d0396abf9945dacdbda79e8c69376ba`。
4. **遇到的问题及解决** — 首轮API/存储测试10失败、53通过，原因是测试headers辅助函数每次issue令牌都会新增合法session，破坏全库零写入对照；改为每例快照之前只准备一次令牌，原零写入断言保留，随后75项通过。前端初次依赖junction使用相对目标失败，改绝对路径仍受权限限制；正常本机权限下创建链接后发现旧目录缺OCR/PDF/提醒包导致构建失败，改用已有完整依赖目录，仅非递归删除本任务junction本身、不删除目标、不改lock。新增Case列表map回调缺类型导致一次vue-tsc失败，补已验证的Case类型后通过。没有删断言或跳过失败。
5. **测试与验证** — 后端均使用合成账户、真实认证/SQLite/Document和模型替身，无真实模型请求。阶段性七文件115项通过；补安全错误保护和最终fixture后，本任务工作区单跑API文件 **17 passed，5项既有警告，3.48秒**，并在`RuleFlow-RF015-RF016-validation`的RF-016 `5956f26`上叠加本轮storage/API、API测试和main注册运行：

   ```powershell
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_notice_candidate_sets_api.py -q -p no:cacheprovider --basetemp=.runtime/rf015-http-api-final --tb=short
   # 独立组合工作区，探针复制到server/tests后运行
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_notice_candidate_sets_api.py server/tests/test_notice_candidate_confirmation.py server/tests/test_rf015_http_rf016_probe.py server/tests/test_notice_candidate_storage.py server/tests/test_candidate_migration_startup.py server/tests/test_v022_task_evidence_scope.py server/tests/test_review_api.py server/tests/test_review_service.py -q -p no:cacheprovider --basetemp=.runtime/rf015-http-rf016-release --tb=short
   ```

   最终组合 **128 passed，5项既有弃用警告，20.09秒**。覆盖真实RF-016确认后的GET终态与PUT拒改，旧Review/存储/升级回归、越权404、CAS、空/未保存、敏感错误、禁生成。v24仅由隔离fixture应用原载荷，不伪造迁移台账、不代表生产升级。OpenAPI契约、路径、8份Demo及diff检查通过；最终文档检查322个本地目标通过。前端449项/构建与浏览器结果见RF-017。不同轮次有重复，不相加作为独立用例数；未全量后端/真实模型/Android验收。
6. **运行证据** — 实际命令回执、API/前端测试、探针及浏览器脚本；任务`.runtime/rf015-http-release`和组合`.runtime/rf015-http-rf016-release`为忽略的临时目录，OpenAPI精确对比脚本在本任务`.runtime/verify_candidate_contract.py`。浏览器合成截图见RF-017；新commit/PR/APK不适用，原始Codex会话分享/导出待保留。
7. **未完成与限制** — 联网生成、持久账本/预算、v23/v24注册、确认执行页面及完整导入办理链未实现；课程目标执行器不在本切片。内部恢复`2f8f5ec`先合或作为比较基线，当前切片可独立于RF-016评审；未来合#89须同时保留两路注册并核完整OpenAPI新指纹。普通导入没有公开多候选生成保存入口时，页面如实显示未保存候选，不把测试种子包装成用户业务已接通。未提交推送或合并。

### 2026-12-10 续：#94 首轮独立评审增量修复

1. **任务信息** — C；用户明确要求完成C的在途PR评审修复并直接更新原PR；沿 `feat/RF-009-ai-ledger` 提交推送，未合并或发布。当前本地定向验证通过，最终Head及CI以本轮Git/Actions回执为准。
2. **技术实现** — server/app/services/ai_ledger.py、server/tests/test_ai_ledger.py 及本记录；既有 v24 SQL/注册载荷逐字保留，无新迁移或公共接口。
3. **设计与关键决策** — 写锁内先核对当前 execution_token，再仅阻止 reserved/in_flight/unknown 未决尝试释放；历史 settled/released 不再阻止新一轮尚未发送的 lease 释放。原历史结算、未知占用、重试令牌轮换与预算口径保留。按评审同步 origin/main 7502324；仅 C 记录追加冲突，逐行核对保留双方全部非空行和顺序，其他同步文件为 main 既有内容。
4. **遇到的问题及解决** — fetch 在沙箱凭据上下文失败，经正常权限重试成功；记录追加冲突已保全解决。
5. **测试与验证** — pytest server/tests/test_ai_ledger.py server/tests/test_candidate_confirmation_integration.py -q -p no:cacheprovider --basetemp=.runtime/pr94-review-1210 --tb=short：17 passed、6项既有弃用警告；新增两种历史结算/释放→显式重试→预算拒绝→释放→原键再取得执行权，以及旧 token 与 unknown 保护断言。OpenAPI 匹配既有 18458369…；文档417目标、路径和 diff 检查通过。
6. **运行证据** — 原PR #94及其评审评论、本次命令回执和新增回归源码；新提交、远端CI和修复回复由原PR追溯。原始Codex会话分享/导出待成员保留，无APK。
7. **未完成与限制** — 仅内部账本切片；真实 Provider、usage、人工核清、正式生成接线仍沿原限制，非 RF-009/010 整卡验收。

## RF-017｜真实候选核对与草稿保存页面（2026-12-03）

### 1. 任务信息

C；本次用户明确授权RF-015三个接口及RF-017页面后开始开发，同上工作区/分支。状态：实际路由与认证HTTP客户端已接入，核对/草稿子切片完成实现和自测，未提交推送，正式确认及RF-017整卡未完成。

### 2. 技术实现

新增`candidateSets.ts`（数据校验、latest/history、CAS保存、已有Case查询）、`candidateReviewState.ts`（内存草稿、错误/竞态处理）、`CandidateReviewPanel.vue`和`CandidateReviewView.vue`，替换`/imports/:id/review`旧占位路由，来源页增加入口。支持改标题、选来源、create/link/ignore草稿；关联目标消费已有认证Case列表，名称搜索最多100项，不另增Case接口。新增30项Vitest/SSR用例及`scripts/test-candidate-review-browser.cjs`。

### 3. 设计与关键决策

不持久化原文到localStorage、不造样例回退；实际服务器草稿可重读。只保留实际本地修改，未编辑旧默认采用服务器新值；新候选不自动继承旧引用，旧输入单独展示。写失败不自动重放鉴权请求，冲突/结果未核实先重读；账号/批次/会话变化或卸载丢弃迟到结果，目标搜索与同上下文读取有序号隔离。无正式回执时只保存草稿，已有终态禁止编辑并可打开对应Case。

### 4. 遇到的问题及解决

完整前端依赖/类型错误解决见RF-015。审阅时补齐“未编辑旧值不得覆盖服务器新草稿”和“重读取消未完成搜索不遗留busy”的两个回归。共享HTTP对data:null保留封装，客户端局部识别该封装，不顺带改公共HTTP实现。SSR曾提示未解析RouterLink，组件显式导入后测试无该警告。

### 5. 测试与验证

最终`npm.cmd --prefix mobile test`：**53文件449项通过**，本轮30项，4.84秒；随后`npm.cmd --prefix mobile run build`类型检查与生产构建通过，530模块，保留既有Vite CJS/大chunk提示。运行回环Vite5201，设置本机已有PLAYWRIGHT_MODULE后执行`node scripts/test-candidate-review-browser.cjs`，最终320/390/1280px均通过，每尺寸12次合成HTTP请求，无POST、pageerror或横向溢出；查看390px截图确认布局。覆盖实际应用路由/账号store/HTTP客户端、刷新读取保存草稿、冲突保留、空/未保存、正式ignore禁改。浏览器响应拦截为合成数据，不冒充真实后端到浏览器端到端或真实账户/模型验收。

### 6. 运行证据

源码/30项测试和浏览器脚本；忽略目录`.runtime/candidate-review-browser/results.json`及`review-320.png`、`review-390.png`、`review-1280.png`，仅合成内容。启动的Vite为本机验证用途，不作为持续部署交付。没有APK、真实模型或设备证据；原始Codex会话分享/导出待保留。

### 7. 未完成与限制

页面不创建正式Case/Task，不提供RF-016确认执行按钮或结果未知回执交互；需确认迁移/后续UI切片。历史集合读取接口/客户端可用，本页主入口恢复最新集合，不是完整历史版本管理页面。无候选时不代生成；课程多目标、重复提示/附件选择全流程等未完成，RF-017整卡不标完成。记录及代码尚未提交推送。

**RF-015接口与RF-017页面提交授权补记：**用户随后明确要求“提交并推送”。再次fetch后main仍为`d2ba5ec`，远端尚无`feat/RF-015-candidate-http`。本次提交本轮18个文件（HTTP/终态服务、核对页/客户端/状态、路由入口、测试/探针/浏览器脚本、已确认OpenAPI基准和本人文档记录），不包含独立`docs/RF-015-confirmed-integration`的未提交文档。代码与本轮接口17项、组合128项、前端449项及最终构建/浏览器通过版本一致，本次不重复产品测试，提交前复核范围及空白。推送同名任务分支并提供PR DES，不创建或合并PR；本节未提交描述保留开发快照，最终SHA/远端结果以Git回执为准。前置为内部恢复`2f8f5ec`，与#89合并后另核完整契约指纹；不将推送认作完整链路或迁移上线验收，保留原始Codex会话证据。

#### 2026-12-04 续：#90 文档冲突与正式编号收口

1. **任务信息** — C；按用户转达的 #90 评审及 #92 已合入结论，沿用 `feat/RF-015-latest-candidate-recovery`，将 main `fcbd7ca` 合入本地索引并解冲突；尚未创建合并提交或推送。
2. **技术实现** — 仅人工解 `C_RF015_CANDIDATE_STORAGE.md` 文档冲突，保留主线 v23 正式确认说明与本分支 latest 恢复语义/验证证据；同步 `RF015_PUBLIC_INTEGRATION_PROPOSAL.md` 的当前接口决策、#89 注册和 v24 AI账本安排。业务代码未重做。
3. **设计与关键决策** — 现行编号取 #92：确认映射 v23，AI账本 v24；原实验 SQL 文件名保持。早期提案/测试注明历史性质，不再作为未确认的当前结论。
4. **遇到的问题及解决** — 默认 Git 代理不可达，单命令关闭代理后正常 fetch。main 与恢复补记修改同一段而冲突，合并双方有效内容；首次沙箱测试挂起，正常本机权限重跑。
5. **测试与验证** — `python -m pytest server/tests/test_notice_candidate_storage.py server/tests/test_candidate_migration_startup.py -q -p no:cacheprovider --basetemp=.runtime/review-closeout-90`：57 passed、5项既有弃用警告。OpenAPI 保持 main `57fdbabc…`；文档检查326本地目标、diff检查通过（后续文档更新后再执行最终检查）。未跑前端、真实模型或设备。
6. **运行证据** — 实际 Git/测试回执、源测试、`.runtime/review-closeout-90` 隔离产物；已有 PR #90 `2f8f5ec`。本轮 commit/CI 待提交后取得；原始会话分享/导出待保留。
7. **未完成与限制** — 本地 `MERGE_HEAD` 保留 main 同步，解冲突已暂存，尚未提交推送；不能称远端冲突或CI已消除。main 带入的其他成员文件是原有上游改动，不是本轮新增业务。后续增量评审及合并由用户安排，无APK。

#### 2026-12-04 续：#91 草稿基准与关联状态增量修复

1. **任务信息** — C；复用 `feat/RF-015-candidate-http`，按 #91 评论修复，当前本地组合 main `fcbd7ca`、#90 文档解冲突与 #89 操作键/正式v23前置；未提交推送。
2. **技术实现** — `candidateReviewState.ts` 在读失败后保留最后成功数据作编辑基准；`candidateSets.ts` 增加显式字段值比较。`notice_candidate_storage.py` 在草稿写锁内核目标状态，非 draft/review/in_progress 拒绝 CASE_NOT_WRITABLE。新增未编辑/已编辑跨读失败回归及五种Case状态测试；既有终态测试改用默认v23和真实确认服务，保留回执锁定断言。
3. **设计与关键决策** — 读失败维持 blocked，不允许用未核实 CAS 保存；下一次读取未编辑稿采新值，实际本地编辑保留并提示。同步前置使用相同代码，不另做确认实现；两份路由及组合OpenAPI保留，既有 main 字段逐项一致。
4. **遇到的问题及解决** — main 同段文档冲突复用 #90 解法。新增前端测试首次2失败，因 mock 保存后原 row 引用已更新为3；将断言放到实际调用时核输入CAS=2，未放宽业务断言。正式v23到位后移除测试重复执行归档DDL的旧前提。
5. **测试与验证** — 既有Python3.12.14与Node环境。`pytest` 合跑 sets_api、confirmation、confirmation_migration_rehearsal、storage、candidate_migration_startup、v022_task_evidence_scope、migration_runner、review_api、review_service 九文件：183 passed、5项既有警告（`.runtime/closeout-91-combined`）。`npm --prefix mobile test -- --run src/features/imports/candidateReview.test.ts`：32 passed。组合契约验证保留main全部字段且新增5路径/3模型，指纹 `67a0aead…`。未运行本分支全量前端、浏览器或设备。
6. **运行证据** — 实际测试/契约回执及测试源文件，既有 #91 `1efcfa3`；日志目录 `.runtime/closeout-91-combined` 为忽略产物。原始会话分享/导出待保留。
7. **未完成与限制** — 增量及前置装配保留本地；没有创建提交、推送或远端CI。正式联网生成、实际预算/模型及 Android未验收。需先收口 #90/#89，再增量复审 #91；合入后的完整契约必须继续保留。

### 正式确认与结果未知恢复（2026-12-04）

1. **任务信息** — C；用户要求“继续下一阶段开发”。成功fetch，main仍为`d2ba5ec`，#89已更新到`dac2d8b`。新建独立工作区`RuleFlow-RF017-confirmation`、分支`feat/RF-017-confirmation-recovery`，基于#91 `1efcfa3`；原RF-015/RF-016工作区与其他改动保留。状态：本地实现及定向验收，未提交、推送、创建或合并PR；RF-017整卡与普通新导入完整链尚未验收。

2. **技术实现** — 新增`candidateConfirmations.ts`（既有确认/回执/Review版本HTTP消费、请求及回执校验、sessionStorage恢复记录）、`candidateConfirmationState.ts`（逐项同意/确认、未知/重试/错误状态及生命周期）、26项`candidateConfirmation.test.ts`；接入现有CandidateReviewView/Panel及review状态门禁。支持create/link/ignore已保存决策，关联目标读取原Review revision，未知请求原键查询/手动重发，成功禁改并跳转事项行动核对。新增3项后端公共HTTP集成测试和浏览器验证脚本。组合#89的8个前置代码/测试文件，逐文件规范化字节比对与`dac2d8b`完全一致；只在main增加其路由注册并保留#91路由，未另写确认服务/迁移或改B/D执行器。修正#91三项终态测试，使用默认v23和真实HTTP回执，保留终态/零写入断言。更新既有接入说明与本人记录。

3. **设计与关键决策** — 输入必须等于已保存决策且revision>0，并逐项明确同意；草稿/版本变化清同意，未勾选/取消不发确认。POST前先保留原请求，恢复存储不可用则零发送。恢复信息仅含ID、引用、动作、预期版本/hash、操作键及同意，不含原文/标题/凭据；按owner/批次隔离，当前标签页刷新可恢复，换账户清旧账户记录、离页保留待核实请求。结果未知锁对应候选，不自动重发/换键，不把回执404当失败；其他候选可继续。仅明确零写入业务拒绝解锁并要求重读。回执核对身份、版本、动作、目标和依据映射，原成功可跨后续分析变化查询但不套给新候选。POST关闭自动鉴权重放；事项确认不创建Task，沿原Review行动门禁。无需新增公共URL/DTO；完整OpenAPI分别移除#89或#91增量后精确匹配各自原基准，再有意登记组合摘要`d1b0b2c132de7c6ca05eeb0d3961c534f95c9cc9f2a850705cf3b55d2f0be0dd`，旧接口不变。

4. **遇到的问题及解决** — 新工作区junction首次使用相对目标失败，改绝对路径复用相同lock的现有依赖，无新增依赖或锁文件改动。沙箱esbuild配置访问被拒，正常本机权限运行同一命令；首次类型检查发现隐式any，补显式类型，Object.hasOwn不兼容ES2020改为既有兼容写法。测试实际发现：普通网络Error的code/status均缺失时错误比较`undefined===undefined`误判零写入，修为显式已知code和status匹配并保留网络未知回归；同意变更引入后两项旧测试未重新勾选，按真实交互补同意，未放宽产品门禁。新增多候选测试的固定键桩复用同键导致记录互相清除，修正桩为不同操作键，同时生产journal增加重复键/候选写前拒绝。组合后端首跑3项失败，定位#91测试手动重复建表，改真实默认v23/确认回执；不是删断言或跳过失败。会话在目标版本读取中变化时确保不POST且释放忙状态。

5. **测试与验证** — Windows、既有Python3.12.14和Node，合成账户/来源、隔离SQLite/文件根，无真实模型或真实用户数据库。最终命令：

   ```powershell
   npm.cmd --prefix mobile test
   npm.cmd --prefix mobile run build
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_candidate_confirmation_integration.py server/tests/test_notice_candidate_sets_api.py server/tests/test_notice_candidate_confirmation.py server/tests/test_confirmation_migration_rehearsal.py server/tests/test_notice_candidate_storage.py server/tests/test_candidate_migration_startup.py server/tests/test_review_api.py server/tests/test_review_service.py server/tests/test_demo_seed_evidence.py -q -p no:cacheprovider --basetemp=.runtime/rf017-related-final-2 --tb=short
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 scripts/check-api-contract.py
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 scripts/smoke-startup.py
   # 本机回环Vite5207，PLAYWRIGHT_MODULE指向现有bundled Playwright
   node scripts/test-candidate-confirmation-browser.cjs
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 scripts/check-docs.py
   & ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 scripts/check-paths.py
   node scripts/check-demo.mjs
   ```

   前端最终 **54文件475项通过**（本轮确认恢复26项），生产构建/类型检查通过，532模块；保留既有Vite CJS及大chunk提示。后端最终 **138 passed、5项既有弃用警告，16.98秒**，覆盖组合公共接口/终态投影/草稿拒改/越权、真实确认/回执/Review门禁、候选/旧库升级及Demo清理。首轮43项和前端472项是阶段结果，不重复计总数。契约检查匹配组合指纹；真实TCP HTTP启动、health、注册/登录/Case往返通过。浏览器使用真实路由/组件/账号store/HTTP客户端、合成响应，320/390/1280px两轮通过：首个响应丢失→刷新恢复→回执404仍未知→原键原请求重试→成功跳转，另测ignore/link和退出，逐尺寸4次POST、1次目标Review读取、无pageerror/横向溢出；查看390px截图。它不是实际后端到浏览器端到端。路径、8份Demo和327个文档目标检查通过；未运行全量后端、真实供应商、真实旧库或Android。

6. **运行证据** — 本轮Git/pytest/Vitest/构建/契约/启动回执及测试源码。忽略目录`.runtime/rf017-integration`、`.runtime/rf017-related-final-2`、`.runtime/candidate-confirmation-browser/results.json`与`unknown-390.png`等三尺寸合成截图；不提交临时数据库/截图。前置[#91](https://github.com/Hanxx1/RuleFlow/pull/91)、[#89](https://github.com/Hanxx1/RuleFlow/pull/89)，编号安排[#92](https://github.com/Hanxx1/RuleFlow/pull/92)；本轮commit/PR不适用，无APK，原始Codex会话分享/导出待保留。

7. **未完成与限制** — 合入需先集成#90/#91及#89（含v23），同步#92，不把本地组合当远端已合入；本分支已取消对#91的上游跟踪以免误推。恢复信息只在当前标签页sessionStorage，关闭标签页或跨设备不保证保留；存储损坏时安全停止新确认，不静默清空未核实请求。普通新导入仍缺公开联网生成保存/持久账本预算；RF-018重复建议、批量确认/完整历史管理、课程多目标/B/D执行器均不在本阶段。代码/记录仅本地保存，提交推送待用户授权；临时Vite验证服务结束后停止。

**确认恢复提交授权补记（2026-12-04）：**用户随后明确要求“提交并推送”。本次提交22个文件，包含RF-017确认/恢复页面、客户端与状态、26项前端测试、公共HTTP组合测试、浏览器脚本、组合OpenAPI摘要、接入说明和本人记录，以及组合验证必需的#89前置文件；8个前置代码/测试文件再次比对与`dac2d8b`完全一致，非重复开发。沿用上述475项前端、138项后端、构建与浏览器实际通过结果，本次仅复核diff/依赖与空白，不重复产品测试。正常提交推送`feat/RF-017-confirmation-recovery`新分支，提供PR DES，不创建PR、发送评论或合并。首次正常权限fetch因沙箱账号创建的worktree触发Git ownership检查，核实.git指向当前RuleFlow后，仅对明确工作区使用命令级safe.directory，未改全局信任配置；刷新后最新SHA以本轮Git回执为准。前述未提交状态保留为开发阶段快照，最终commit及推送以回执为准；远端CI未核验，保留原始会话证据。


#### 2026-12-04 增量修复：与 #89 对齐操作键契约

1. **任务信息** — C；按 #89 独立评审明确要求同步 #93。复用干净的 `feat/RF-017-confirmation-recovery`，基线 `7f93031`，本轮增量仅本地保存，未提交推送或留言。
2. **技术实现** — `candidateConfirmations.ts`新增安全操作键校验，POST与GET都先parsePending；journal写入/读取复用同一约束。`candidateConfirmationState.ts`在生成后、存储和发送前核验完整请求，默认仍为`crypto.randomUUID()`。新增18项前端测试，替换原斜杠键模拟测试；同步#89的两份后端模块、18项后端测试和契约约束，更新接入说明。本轮未改共享HTTP、迁移或其他成员执行器。
3. **设计与关键决策** — 操作键仅1～200位ASCII字母、数字、下划线和连字符；不修剪、换键、自动重发。非法旧journal保持原文并阻止新确认，避免重复执行；合法原键、未知恢复及身份核验沿用。核对OpenAPI仅剔除本次操作键约束后精确还原原组合摘要`d1b0b2c1…`，再登记新摘要`67a0aead…`。
4. **遇到的问题及解决** — 前端新增合法键用例首轮3项失败，因同一Response对象被POST/GET重复消费；改每次fetch返回新Response后通过。#89测试首次把认证会话建立算入零写入差异，调整快照时机后保留完整断言通过。两次同步文件命令因工作目录前缀重复失败，使用正确父目录路径完成；未覆盖无关文件。
5. **测试与验证** — `npm.cmd --prefix mobile test -- src/features/imports/candidateConfirmation.test.ts src/features/imports/candidateReview.test.ts`：**74 passed**（确认44项、核对30项）；`npm.cmd --prefix mobile exec -- vue-tsc --noEmit -p mobile/tsconfig.json`通过。`& ../RuleFlow/.runtime/c-venv/Scripts/python.exe -X utf8 -m pytest server/tests/test_candidate_confirmation_integration.py -q -p no:cacheprovider --basetemp=.runtime/key-integration-final --tb=short`：**3 passed，5项既有弃用警告，1.43秒**；`scripts/check-api-contract.py`通过。同字节后端实现/测试在#89工作区50项通过，非在本分支重复计数。`git diff --check`及文档检查（327个目标）通过；文档检查首次因Git目录所有权失败，重跑仅向检查子进程指定该工作区safe.directory，未修改全局配置。本轮未跑全量、生产构建、浏览器或Android。
6. **运行证据** — 本轮命令回执、测试源码、忽略目录`.runtime/key-integration-final`；#89公开评审要求同步#93。增量commit/推送待补充，无APK；原始Codex会话分享/导出待保留。
7. **未完成与限制** — 先合#89修复，再同步/评审#93；当前后端修复在两个工作区逐字节保持一致，迁移及各分支已有前置依赖不变。尚未提交推送、更新PR正文或评论；非法旧恢复键不自动迁移，保留待人工核对，不声称完整导入链或整卡验收通过。


#### 2026-12-04 续：#93 未决请求分区与字段比较修复

1. **任务信息** — C；用户确认由本会话统一收口 #89/#93，已通知另一会话停止写入。复用 `feat/RF-017-confirmation-recovery`，本地同步 main `fcbd7ca`、#90 文档解法、#89 操作键及 #91 草稿/状态修复；未提交推送。
2. **技术实现** — `candidateConfirmationState.reset` 不再删除原owner未决恢复记录，仅清页面和丢弃迟到结果；`canConfirm` 使用显式 action/title/target/source字段比较。保留另一会话已有 safe operation key 校验和测试，复用 #91 同一草稿基准/可写目标修复。新增换账户及退出重登原键恢复、恢复草稿编辑再改回原值回归。
3. **设计与关键决策** — B账户不能读/覆盖A分区，A回来只能查询/手动重试原键原请求；404不是执行失败，未知不换键。JSON对象键顺序不具有业务意义；比较引用按选中集合。保留20项上限、sessionStorage当前标签页和原有Review行动门禁。
4. **遇到的问题及解决** — 工作区所有者使Git子进程检查拒绝；仅在检查进程环境追加精确safe.directory后，文档/路径检查通过，没有修改全局配置。main文档冲突沿用#90解法。旧账号测试原断言要求删记录，与本轮需求冲突，改为核实保留及正确分区/原键重试。
5. **测试与验证** — `npm --prefix mobile test`：58文件521 passed；`npm --prefix mobile run build`：类型及生产Web通过，538 modules（既有Vite CJS/chunk及测试生命周期警告）。`pytest` sets_api、confirmation、confirmation_migration_rehearsal三文件：80 passed、5项既有警告（`.runtime/closeout-93-combined`）。两个状态文件合跑78 passed；完整OpenAPI与#91一致 `67a0aead…`，main旧字段逐项保留。真实HTTP启动/登录/Case、337个文档目标、路径及diff检查通过（随后文档变更再执行最终检查）。未重跑浏览器脚本/真机。
6. **运行证据** — 实际工具/构建/测试回执，原有 #93 `7f93031`；`.runtime/closeout-93-combined` 为隔离产物。无新增远端CI/commit/APK，原始会话分享或导出待保留。
7. **未完成与限制** — 当前标签页存储，不承诺关页或跨设备同步；不扩为通用同步系统。未开放联网生成或课程多目标执行，未调用真实模型。本轮增量及main同步仍为本地待提交；用户确认内容后才提交推送，不代合并PR。

**本次提交推送授权补记（2026-12-04）：** 用户已明确“提交并推送”。提交前再次 fetch，最新 main 仍为 `fcbd7ca`；复核工作区、实际 diff 及无冲突状态。本轮按已汇报且验证的增量提交，保留既有实现和上游公共接口；记录中“未提交/未推送”为开发阶段快照，最终结果以本次 Git 回执为准。准备实际改动、真实测试、依赖顺序和限制的 DES；仅推送任务分支，不创建或合并 PR。原始 Codex 会话分享或导出仍待用户保留。

#### 2026-12-04 续：#89 已评审实现同步最新main并保全文档

1. **任务信息** — C；用户确认#89/#91/#93增量复审通过、B/D已完成#89公共评审，仅要求解#89文档冲突，按#89→#91→#93收口，CI通过后由用户合并。基线为#89 `025ffd5`，最新main `02d9c88`（#90已合），沿原分支安全合入，不重做完整评审。
2. **技术实现** — 只人工解决 `docs/development/records/C_notice_case.md` 追加位置冲突，保留双方完整记录。main已通过#90的恢复服务、测试及说明直接复用，不改写；确认服务/API、正式v23和OpenAPI摘要不变。
3. **设计与关键决策** — 对HEAD和main两份原记录逐行作有序子序列校验，证明所有非空行及顺序均保留；最终冲突解决记录1735行，再追加本条实际结论。恢复源码与测试逐字对main一致，确认/v23/契约暂存diff为空。不以删除记录或选单侧覆盖消除冲突。
4. **遇到的问题及解决** — 唯一冲突是两份任务记录在末尾共同追加；保留两份追加文本及公共段，没有覆盖有效历史。无新增产品问题。
5. **测试与验证** — 现有Python3.12.14，隔离合成账户/SQLite；confirmation、confirmation_migration_rehearsal、storage、candidate_migration_startup四文件115 passed、5项既有弃用警告，16.13秒（`.runtime/main-doc-sync-89`）。文档330本地目标、路径、完整OpenAPI `088a217a…` 和diff检查通过；后续追加本条后再次检查。未重做完整业务评审/全量本地测试，远端CI推送后核对。
6. **运行证据** — 本次Git/记录保全脚本/pytest回执，main `02d9c88`、原PR#89及隔离测试目录；本次提交和远端CI以Git/Actions实际回执为准。原始Codex会话分享或导出待用户保留。
7. **未完成与限制** — 仅按已授权范围提交推送任务分支，合并由用户执行。#91/#93继续同步此真实提交及完整记录；#89未合入main前不创建v24独立PR，合入后按用户授权同步主线和创建PR。无新迁移、接口或APK。

#### 2026-12-04 续：#91 同步#89文档收口提交

1. **任务信息** — C；用户确认增量复审全部通过，按#89→#91→#93顺序同步，沿原#91分支；输入为#91 `e4f290e` 和#89 `d756f20`（含main `02d9c88`）。
2. **技术实现** — 仅合并 `C_notice_case.md` 的末尾追加记录；确认、草稿、页面、v23及OpenAPI均保持既有已通过版本，没有重做业务。
3. **设计与关键决策** — 对原#91及更新#89记录的所有非空行分别验证有序保留；同步同一真实前置提交，避免复制实现或覆盖任一侧记录。暂存文件清单仅此记录文件。
4. **遇到的问题及解决** — 开发记录共同追加位置产生文档冲突，保留双方文本后解除；无业务冲突。
5. **测试与验证** — 本轮不重复已通过的产品测试或完整评审；实际运行文档链接、路径、完整OpenAPI和diff检查，均须通过后提交。契约仍为 `67a0aead…`，业务文件暂存diff为空；最终远端CI随推送核对。
6. **运行证据** — 实际Git/保全检查/脚本回执、原#91及#89提交；提交/CI按本轮Git/Actions回执记录。原始会话证据待用户保留。
7. **未完成与限制** — 仅提交推送原分支，不代合并；由用户在#89后合#91。#93随后同步本次提交，无新增接口或APK。

#### 2026-12-04 续：#93 同步#91/#89文档收口提交

1. **任务信息** — C；用户确认#93增量复审通过，本轮仅沿原分支同步前置。输入为#93 `669591f`、#91 `f61d095`，后者含#89 `d756f20`和最新main `02d9c88`。
2. **技术实现** — Git自动合并C开发记录；无业务冲突，不修改已通过的恢复/操作键/草稿/Review逻辑、v23或完整OpenAPI。
3. **设计与关键决策** — 原#93和更新#91的完整记录逐行有序保全检查通过；暂存diff仅 `C_notice_case.md`，沿真实提交链保留依赖关系，不重新复制实现。
4. **遇到的问题及解决** — 无特殊问题，前置记录自动合并成功；工作区Git所有者差异仅用精确命令/进程级safe.directory处理，不修改全局配置。
5. **测试与验证** — 本轮不重做完整评审或重复产品测试；运行文档、路径、完整OpenAPI、diff及记录保全检查，通过后提交。契约仍为#91/#93组合 `67a0aead…`；最终CI随推送核对。
6. **运行证据** — 实际Git/保全/脚本回执，原#93及更新#91/#89提交，最终提交及CI以Git/Actions回执为准；原始会话分享或导出待用户保留。
7. **未完成与限制** — 本轮仅推送，不代合并。由用户按#89→#91→#93顺序合入；#89合入后再启动v24账本主线同步和独立PR，未提前创建。无新接口/迁移/APK。


**TLS提交时同步新主线的必要接线（2026-12-04）：** main `b83782e` 已合入#89/#91/#93，#81的预览API文件与主线确认API同名，直接合并存在add/add冲突。为保留已通过实现，将TLS提交 `e23f8f8` 的整个预览模块逐字移至 `api/notice_candidate_previews.py`，`api/notice_candidates.py` 完整采用main原确认模块，main仅增加独立预览router导入/注册；两份预览测试只更新模块导入。没有改确认实现、OCR检测或新增功能。完整C记录对双方所有非空行作有序保全校验，均通过。

组合OpenAPI按main `b83782e`实际schema逐字段比较：原有全部路径/模型/字段一致，只增加#81预览1路径及其14个请求/响应引用模型；router接线各一次、operationId唯一。验证通过后登记组合摘要 `bead3e72b529f35c748752067428658f6f36d65fe86343b236169ca479747149`，未选单侧旧指纹。首轮验证脚本在进一步检查框架路由列表时遇到_IncludedRouter无path属性，未写指纹；改用公开OpenAPI operationId和实际接线检查后通过，并保留前面完整字段比较。

同步后transport/http/confirmation/sets_api/confirmation_integration/confirmation_migration_rehearsal六文件143 passed、6项既有弃用警告，19.73秒（`.runtime/tls-submit-merged`），包含旧确认/回执及v23升级门禁。新增行为仍只限TLS启动预初始化；OCR正常日期组合误拦继续登记为非阻塞，真实通知验证留待正式生成接入。后续构建、启动、文档、路径和契约按本轮实际回执报告。用户本轮明确授权提交推送；不创建/合并PR，不重做完整评审。


**同步接线最终检查：** 完整契约、真实HTTP启动/健康/注册登录/Case往返、342个本地文档目标、路径和diff检查通过。Web类型检查及生产构建通过，542 modules、4.36秒，仅既有Vite CJS/chunk提示。再次验证主线确认模块逐字未变，main除预览router两行接线外与 `b83782e`一致，预览新模块与TLS提交旧模块逐字一致，OCR生成源码无本轮修改。随后提交主线接线合并并正常推送原分支；CI以新head回执为准，不合并PR。


#### 2026-12-05 续：v24 同步最新 main 并独立送审

1. **任务信息** — C；用户明确要求 v24 账本同步最新 main 并创建独立 PR。原分支 `feat/RF-009-ai-ledger`，原 head `36b90c8`，同步 main `b160fa5`，其中 #81/#89/#90/#91/#93 及 #88 已合入；本轮授权提交推送及创建独立草稿 PR，不代合并。
2. **技术实现** — 同步 main 既有实现，唯一人工冲突为本记录末尾追加；保留双方全部非空行及顺序。相对 main 仍仅账本内部服务、精确 v24 载荷/注册、测试及本记录 6 文件；未增加路由、Provider 接线或额度。
3. **设计与关键决策** — 沿用正式 v23→v24 顺序及原账本方案，完整 OpenAPI 直接继承 main `34c270c7…`，不重写指纹。确认升级测试保留正式 v23 名称/摘要/旧行、回滚及 v23 无 AI 表边界断言。
4. **遇到的问题及解决** — 沙箱 fetch 因 Windows 凭据上下文失败，正常权限 fetch 成功；开发记录追加冲突按双侧有序保全解决，无业务冲突。
5. **测试与验证** — Python3.12.14，隔离合成账户及 SQLite；执行 `pytest server/tests/test_ai_ledger.py server/tests/test_notice_candidate_confirmation.py server/tests/test_confirmation_migration_rehearsal.py server/tests/test_candidate_migration_startup.py server/tests/test_v022_task_evidence_scope.py server/tests/test_migration_runner.py server/tests/test_notice_candidate_storage.py -q -p no:cacheprovider --basetemp=.runtime/ledger-main-1205 --tb=short`：156 passed、6 项既有弃用警告，23.66秒。完整 OpenAPI、342 个本地文档目标、路径及 diff 检查通过。未执行全量后端、真实 Provider、生产库或 Android 验收。
6. **运行证据** — 本轮 Git/pytest/检查回执及 `.runtime/ledger-main-1205` 隔离产物；原提交 `36b90c8`，最终同步提交、PR 及 CI 以实际远端回执为准。原始 Codex 会话分享/导出待用户保留，无 APK。
7. **未完成与限制** — 仅内部账本可评审切片。A 的预算单位/额度/计价、B 宿主复用、真实 usage 结算、生成发布结果指针、unknown/崩溃核清及正式生成 API/页面仍未完成。预览继续默认生产关闭且 persisted:false；不得据此宣布 RF-009/010 或冻结核心闭环通过。


**2026-12-05 #94 首轮 CI 兼容修复：** 新 PR #94 的首轮两路 CI 后端失败；已读取实际日志，pull_request 路为 1 failed、952 passed、6 skipped，唯一失败是 main 新合入的 `test_candidate_confirmation_integration.py` 仍断言默认最新迁移为23。本轮将默认最新预期改为24，并增加确认 v23 名称仍为 confirmation_mapping 的断言，保留其原公共确认/回执/Review业务断言，未改生产逻辑或降低校验。该文件与账本、正式升级三文件23 passed、6项既有警告（`.runtime/ledger-ci-compat-1205`，5.72秒）；远端全量 CI 须以追加推送的新 head 为准。相对 main 增量现为7文件；不得将失败首轮记为通过。

#### 2026-12-05 续：#82 按两项评审增量修复

1. **任务信息** — C；用户要求 #82 按已有意见处理，不扩大范围。原分支 `feat/RF-019-notice-diff`、head `b716a1e`，先同步 main `b160fa5`，沿原 PR 送增量复审，不代合并。
2. **技术实现** — `notice_analysis_diff.py` 保留 AST 节点与依据的规范化绑定，将绑定变化独立识别为 evidence_changed；and/or 仍按子树规范化排序。日期复用原 extract_dates 对完整来源提取，以短引定位唯一对应日期，比较原五项字段；遗漏时间/时区或对应不唯一均待核对。新增6项回归并更新本说明/记录；无新解析器、路由、迁移或跨模块写入。
3. **设计与关键决策** — 内容与依据绑定分开比较，避免依据集合相同掩盖分支互换；日期保存偏移不是业务身份，不以截短引文重新提取的低精度值作为核验成功。保留只读、UNKNOWN、人工值和原始双方内容。
4. **遇到的问题及解决** — 同步 main 仅本记录追加冲突，双侧非空行和顺序保全检查通过；本轮定向用例首跑通过，无新增业务问题。
5. **测试与验证** — `pytest server/tests/test_notice_analysis_diff.py server/tests/test_date_candidates.py server/tests/test_review_service.py server/tests/test_ai.py -q -p no:cacheprovider --basetemp=.runtime/pr82-incremental-1205 --tb=short`：77 passed、6项既有弃用警告，3.49秒。含原真实 Review/确认隔离库 dump 不变、人工截止/done Task 保留。完整 OpenAPI 匹配 main `34c270c7…`，343 文档目标和路径检查通过；最终 diff 检查后提交。未执行全量后端、真实模型或设备。
6. **运行证据** — PR #82 的原评审评论 `7349329731`、本轮命令回执、`.runtime/pr82-incremental-1205` 隔离产物；新提交及 CI 以远端实际结果为准，无 APK，原始会话证据待保留。
7. **未完成与限制** — 仅修两项评审缺陷，不扩展完整通知语义或正式差异采纳流程；历史来源可靠性仍由认证宿主保证，正式消费者和跨模块失效接口沿原边界另行确认。需增量复审，不宣称 RF-019 整卡完成。

#### 2026-12-05 续：#78 午夜、恢复重读及相关性消费者最小修复

1. **任务信息** — C；用户要求 #78 按原评审处理、不扩大范围。原分支 `fix/RF-023-validity-refresh`、head `036f2b0`；同步 main `b160fa5`，仅沿原 PR 提交增量复审，不代合并。
2. **技术实现** — `localMatchState.ts` 用同一次时钟采样计算上海日期/下次午夜；新增恢复事件队列，读取中的 focus/pageshow/visibilitychange 合并为一次后续重读，旧结果不发布。LocalMatchPanel 调用 resume。RelevanceView 监听事项ID/owner、加载完整事项/依据后才展示并回传结论；现有 cases store 的选中事项/依据读取加代次、owner及对象匹配，applySelectionRelevance 绑定同一份依据，丢弃迟到响应。补8项单测及既有浏览器脚本，不改变资格算法、存储、API或其他模块职责。
3. **设计与关键决策** — 对评审指定的已有消费者缺陷，在原读取动作上增加保护，不另写接口/缓存；切换或重读期间保持 UNKNOWN，不能把上一事项规则应用给新ID。恢复期间旧成功/失败均不作为新结论。
4. **遇到的问题及解决** — 沙箱 esbuild 读 Vite 配置拒绝，正常本机权限同命令通过。浏览器新增夹具首次卡住：静默写入通过被延迟的读取桩取当前值，造成测试自等待；改夹具直接使用原 IndexedDB reader，产品逻辑/断言未放宽，重跑通过。main 自动合并记录，无业务冲突。
5. **测试与验证** — 定向4文件42项通过；随后完整 `npm.cmd --prefix mobile test`：61文件548项通过，4.99秒；`npm.cmd --prefix mobile run build`：类型检查/生产构建通过，542模块、5.95秒，既有Vite CJS/chunk及其他测试生命周期警告。回环Vite5210，bundled Playwright/Edge运行 `node scripts/test-rf023-browser.cjs`：通过，真实Vue/IndexedDB、合成事项，验证读取中三种恢复事件不发布旧TRUE及当前路由ID切换后只发布新事项FALSE，保留上海午夜/晚到定时器、保存返回/失败重试/账号隔离/依据等回归；320/390/1280px无溢出，pageerror0、API请求0。342文档目标、路径和8份Demo检查通过；最终暂存diff检查后提交。未运行真实后端到页面、真实过夜或Android。
6. **运行证据** — #78 原评审评论 `7333649966`、本轮测试/构建/浏览器回执、`.runtime/rf023-browser/rf023-mobile.png` 合成截图、测试源码。最终commit/CI以远端实际回执为准；原始Codex会话分享/导出待保留，无APK。
7. **未完成与限制** — 仅修原三项评审，不重设计资格机制、不修改公共接口或数据结构。需增量复审；没有真实设备/休眠或正式AI生成接入验收，RF-023整卡状态沿原限制。

#### 2026-12-05 续：#85 仅解文档冲突

1. **任务信息** — C；用户限定 #85 只解决文档冲突。原分支 `fix/CM-002-material-cache-invalidation`、head `94264d1`，同步 main `b160fa5`，沿原 PR 更新，不代合并。
2. **技术实现** — 仅人工合并 C 工作记录和课程 README 两份文档，保留双方全部非空行及顺序；既有缓存实现、测试和浏览器脚本未修改。
3. **设计与关键决策** — 保留 #85 原失效缓存说明及 main 已合入 CM-004 关联接入说明，不重做已评审业务或引入公共接口。
4. **遇到的问题及解决** — 两处文档追加冲突，通过双侧逐行有序保全检查解决；无源码冲突。
5. **测试与验证** — 本轮仅文档冲突解决，**未执行测试。** 已运行记录保全及暂存 diff 空白检查；文档目标及路径检查结果见本轮命令回执。未重跑前端或浏览器。
6. **运行证据** — 原 PR #85、上述 Git 回执及双侧保全检查；新提交/CI以实际远端回执为准。原始会话证据待保留，无 APK。
7. **未完成与限制** — 仅消除文档冲突，业务验收沿既有证据；需用户安排后续合入，不声称真实课程服务已接通。

#### 2026-12-06 续：#82 完整来源日期核对原因补传

1. **任务信息** — C；按用户指定的增量复审评论 `7454012161` 修复剩余 P1。原分支 `feat/RF-019-notice-diff`、Head `c4195d4`，本地同步最新 main `f6317e6`；用户在确认本地修复范围及验证结果后明确要求“推送”，本轮沿原分支提交推送，不代合并 PR。
2. **技术实现** — 仅修改 `server/app/services/notice_analysis_diff.py` 和对应测试：完整来源日期可靠唯一匹配后，返回并合入其 `review_reasons`；不匹配仍保留 `DATE_EXTRACTION_MISMATCH`。候选 `original`、已有核对原因、UNKNOWN、只读及人工值保全逻辑保留。新增两项参数化回归，覆盖短引一个截止而完整来源两个截止、原有核对原因保留及输入不变。
3. **设计与关键决策** — 复用已有完整来源提取结果，不增加日期解析器或业务字段；用 `None` 区分无法可靠匹配和可靠匹配但没有核对原因，避免空原因列表被误判不匹配。报告对原因去重，原始候选不改写。
4. **遇到的问题及解决** — 可用本机/运行时 Python 均缺 pytest，按现有 requirements.txt 与 requirements.lock 在仓库外 `.task-runtime/pr-fixes-env` 建立隔离 Python 3.12 环境，无项目依赖变更。同步仅 C 记录产生追加冲突，保留 HEAD 与 main 的全部非空行及顺序。
5. **测试与验证** — 修复前差异测试 2 failed / 46 passed，均失败于漏传 `multiple_deadlines`；修复后 `test_notice_analysis_diff.py test_date_candidates.py test_review_api.py test_ai.py` 共 74 passed、6 项既有弃用警告，2.98 秒，隔离合成数据库，目录 `.runtime/pr82-reasons-green`。完整 OpenAPI `18458369…`、344 个本地文档目标及路径检查通过；最终追加记录后再查文档和 diff。未运行全量后端、真实模型或设备测试。
6. **运行证据** — 原 PR #82 及评论、本轮 Git/pytest/check 回执、新增回归源码。用户已授权提交推送，新 Head 与远端 CI 以本轮 Git/Actions 实际回执及仓库外 DES 追溯；原始 Codex 会话分享/导出待保留，无 APK。
7. **未完成与限制** — 仅修剩余原因传递缺陷，不扩大通知语义比较或正式采纳接口；main 同步的既有功能不记作本轮新增。远端增量复审与合并由用户安排，RF-019 整卡沿既有未完成边界。

#### 2026-12-06 续：#78 账户切换重置时序最小修复

1. **任务信息** — C；按用户指定的增量复审评论 `7453935413` 修复剩余 P1。原分支 `fix/RF-023-validity-refresh`、Head `e76b7d9`，本地同步最新 main `f6317e6`（含已合入 #85）；用户在确认本地修复范围及验证结果后明确要求“推送”，本轮沿原分支提交推送，不代合并 PR。
2. **技术实现** — `RelevanceView.vue` 仍同步撤下旧结论并更新页面代次，随后等待 `nextTick()`，在 App 全局重置完成后且代次仍匹配时发起事项/依据读取；不改 App、cases store 或资格算法。新增 `RelevanceView.account.test.ts` 三项回归，同时执行真实 App 和页面 setup、Vue 调度及 Pinia 重置，覆盖新账户正常发布、旧账户事项和依据迟到丢弃。浏览器脚本挂载真实 App，补账户切换后重读并只使用新账户本机资料的断言。
3. **设计与关键决策** — 最小调整消费者启动时机，不改全局重置协议或存储；同步失效保障账户切换立即撤下旧结论，等待调度后再次检查代次，避免已取消页面读取启动。原 store owner/代次隔离继续复用。
4. **遇到的问题及解决** — 三项新单测修复前均复现一直 loading；修复后均通过。新增真实 App 浏览器夹具初次因午夜测试暂停动画时钟而卡路由过渡，恢复动画时钟解决；随后修正完整面板/紧凑面板的文案定位，未修改产品或放宽断言。同步仅 C 记录追加冲突，双方记录（含 #85）逐行有序保留。
5. **测试与验证** — 定向四文件 43 passed；完整前端 66 文件 616 passed，5.01 秒。`npm.cmd --prefix mobile run build` 类型/生产构建通过，574 modules、4.31 秒，保留 Vite CJS/chunk 提示；setup 单测有生命周期环境警告。真实 Edge/Playwright 回环 Vite 5210，`scripts/test-rf023-browser.cjs` 最终通过：真实 App/Pinia/IndexedDB，新账户重读、旧面板撤下、新账户事实、既有恢复/午夜/路由与 320/390/1280px 回归，pageerror 0、API 请求 0。OpenAPI `18458369…`、343 文档目标、路径和 8 份 Demo 检查通过；最终记录后再查文档/diff。未验证真实服务端账户登录到页面端到端、真实过夜/休眠或 Android。
6. **运行证据** — 原 PR #78 及评论、本轮单测/构建/浏览器/Git 回执、`.runtime/rf023-browser/rf023-mobile.png` 合成截图、新增测试源码。用户已授权提交推送，新 Head 与远端 CI 以本轮 Git/Actions 实际回执及仓库外 DES 追溯；原始 Codex 会话分享/导出待保留，无 APK。
7. **未完成与限制** — 仅修账户切换竞态及直接影响，不重新设计资格机制、不改共享接口和数据库。main 同步内容不重复记作本轮实现；增量复审与合并由用户安排，RF-023 整卡仍沿既有边界。

**#82 文档冲突同步补记（2026-12-06）：**用户要求简单解决工作记录冲突，随后明确授权“提交并推送”。本轮在原分支同步 main `84025e5`，仅本记录两处追加冲突需人工处理；逐行有序保留 HEAD 与 main 的全部非空行，不额外修改业务代码，其他暂存文件来自 main 既有变更。双侧记录保全、408 个本地文档目标、路径及 diff 空白检查通过；**未执行测试。** 本轮沿原分支提交推送，最终提交与远端状态以 Git 回执及仓库外 DES 为准，不代合并 PR；RF-019 原有验收限制保持，原始 Codex 会话分享或导出待保留。


## C01｜我的事项列表前端体验优化（2026-12-07）

1. **任务信息** — C，C01 v1.0 已确认设计的本地实施；分支 `feat/C01-cases-frontend`，基线/当前 HEAD `6ea069155c1f4d61a9cb31a052c90f5684476c74`，带未提交改动。当前为本地实施、自测已完成，待 GPT 视觉评审及人工验收；未提交、推送、创建 PR 或合并。沿用个人工作区及已有 C 决策文档，不覆盖主仓库旧任务修改。远端 fetch 因代理连接失败，未确认远端最新状态。
2. **技术实现** — 修改 `mobile/src/views/CasesView.vue`、`mobile/src/components/CaseCard.vue`，新增 `mobile/src/views/CasesView.test.ts`，更新 C 决策文档和本记录。分类/排序单行、搜索草稿与生效词分离、收起保词/清词、空账户与无结果分流、真实错误重试、底部局部留白；本页查询串行执行，继续复用原 Store 与查询参数。CaseCard 通过 `layout="list"` 显式选择标题优先布局，保留业务信息、整卡链接、真实进度与离线标识。未改公共样式、导航、路由、认证、后端、数据库结构或其他成员页面。
3. **设计与关键决策** — CaseCard 仅有本页及首页 compact 两个调用者；保留原默认模板和 compact 样式，避免隐式跨页变化。没有新增逐字符请求或临近/逾期计算；普通日期次级色、待核对警告色，既有七天筛选不变。访客 Store 原本仅做关键词过滤，分类/状态/排序为登录能力，未扩大改造。验收复选框保留给人工确认，Codex 自测与 GPT/设备/A 验收分开。
4. **遇到的问题及解决** — sandbox 内预览不可访问，改用经自动审批通过的回环预览进程；原本地 API 未运行，启动仓库外隔离数据库的真实 FastAPI，仅配置运行时路径和本预览 origin。首次注册因 API 未启动失败，启动后经正常注册、开发验证及登录成功；未绕过验证、改库或保存令牌。首版新增测试夹具误用 SSR 编译组件作 DOM renderer 导致 6 项失败，改用真实 SSR/setup 回归；首次构建因测试可选参数类型收窄不足失败，补充非空类型确认后构建通过，未删断言或跳过测试。
5. **测试与验证** — `npm.cmd --prefix mobile test` 最终 67 文件/622 项通过，退出 0；新增 6 项覆盖提交/草稿、清除语义、空态/错误、串行查询、全部选项及请求语义、默认/compact/显式卡片。`npm.cmd --prefix mobile run build` 类型及生产构建通过，退出 0，575 modules；既有 Vite CJS/chunk 提示保留。无独立 Lint 脚本，未执行独立 Lint。浏览器真实合成账户经 UI 建立七分类事项，覆盖全部分类、四状态、三排序及搜索/清除等 20 条检查，均通过；账户空态在创建事项前采集。320/390/430×844 CSS px 关键元素溢出 0、选择器高 44px，末卡可滚动至浮钮上方。加载/错误/重试主要由自动化定向验证，不冒充真实失败截图；非零进度及缺进度由组件测试覆盖。文档与 diff 最终检查以交付回执为准。
6. **运行证据** — 仓库外 `C01-frontend-implementation/`：README、implementation-summary、test-results、capture-index、ui-checks、layout-checks、原始截图、前后参照及 ZIP；原图像素和 CSS 视口分别记录，未重绘/缩放。运行本工作树 Vite 5175 与真实 API 8000，隔离合成数据不打包。原始 Codex 会话分享/导出待成员保留；未创建提交或 PR，无本轮 APK。
7. **未完成与限制** — GPT 视觉评审、成员 C/A 最终验收及 Android 真机未执行；真实邮件投递、软键盘、跨账户端到端切换、真实服务故障后的浏览器重试未验证。账户任务样本为 0/0，未借 UI 优化完成独立 Task/其他模块功能。逐卡临近/逾期状态当前无既有映射，未来如需要应另核业务规则。无新增公共协议待确认，停于 C01，不进入 C02。

**C01 截图尺寸复核补记：**普通截图 API 首屏存在 CSS 390×844、原图 375×812 等输出差异，原图全部保留。改用浏览器原生 CSS 视口 clip 后，C01-A01～A11 的 11 张 `*-exact-first.jpg` 已逐张核验为对应 320/390/430×844 原图，DPR 约 1；不是后处理缩放。为复采精确空态，通过正常 UI 另建第二个合成空账户，未清空第一账户事项。最终证据共 49 张优化后 JPEG 和 10 张原基线参照；49 张可解码，截图索引单独记录原图尺寸、CSS 视口、DPR、滚动位置与真实数据模式。

**C01 成员验收与提交授权补记（2026-12-07）：**成员 C 明确反馈“C01验收完成”，随后授权“提交并推送”。本轮更新 C01 决策表、Web 验收清单及结论，保留 Android 真机未执行、独立 GPT 评审/A 最终验收未确认等限制；不将成员验收扩展为设备或发布验收。代码与测试相较上述已验证版本未变，本次仅更新验收文档并执行提交前文档/diff 检查，不重复运行前端测试或构建。提交推送仅限 `feat/C01-cases-frontend`，实际 SHA/远端回执及可直接用于 PR 的 DES 随交付提供；未授权创建 PR 或合并。

**C01 提交前远端复核：**本轮 `git fetch origin main` 已成功，`origin/main` 仍为 `6ea069155c1f4d61a9cb31a052c90f5684476c74`，与任务基线左右差异为 0/0，C01 核心文件无上游增量；远端尚无同名任务分支。408 个本地文档目标及 diff 空白检查通过。


### 2026-12-10 续：#99 首轮独立评审增量修复

1. **任务信息** — C；用户明确要求完成C的在途PR评审修复并直接更新原PR；沿 `feat/C01-cases-frontend` 提交推送，未合并或发布。当前本地定向验证通过，最终Head及CI以本轮Git/Actions回执为准。
2. **技术实现** — CasesView.vue、features/cases/store.ts、既有 CasesView.test.ts、新增 CasesView.lifecycle.test.ts 和 testSupport/mountedPage.ts；CaseCard、布局与其他页面不改。
3. **设计与关键决策** — 撤销页面内串行查询队列；每次读取携带页面存活/查询代次，卸载及账户切换立即失效。列表 Store 在临时数组完成本机匹配后，按唯一请求、owner、HTTP session 和页面有效性发布结果/错误；过期读取不再发后续资源查询。账户切换清除旧关键词并等待 nextTick，让真实 App 全局重置完成后加载新账户。默认 load 调用兼容原共享消费者，未改 API 参数。
4. **遇到的问题及解决** — 首次类型检查发现默认回调被推断为 ()=>true，补明确 boolean 返回类型；新增挂载宿主初期缺 SSR context、客户端模板、静态节点和 v-model 浏览器桩，修正测试宿主后业务断言通过。既有串行测试按新请求生命周期改为检查旧 callback 失效，保留空态/错误/筛选断言。
5. **测试与验证** — npm test -- src/views/CasesView.test.ts src/views/CasesView.lifecycle.test.ts src/features/cases/selectionRelevance.test.ts src/services/evidencePreview.test.ts：4文件16 passed。包含真实 App/Vue/Pinia/Router、公共 HTTP 和受控迟到响应，覆盖离页重进、旧失败不发布、账户重置、新账户不发送旧关键词及默认 Store 消费者。npm run build 类型/生产构建通过，575 modules；Vite CJS/大chunk及测试未注册目标路由警告保留。
6. **运行证据** — 原PR #99及其评审评论、本次命令回执和新增回归源码；新提交、远端CI和修复回复由原PR追溯。原始Codex会话分享/导出待成员保留，无APK。
7. **未完成与限制** — 未重跑无关全量测试或 Android。#108 89b403e 完整 diff 静态核对：EvidenceViewer 仅删除脱敏 RouterLink，原件加载/释放、预览失败重试、可靠区域高亮、文字定位保留；evidencePreview、Privacy Guard、原文后端和上传保护无该 PR 改动。旧隐私路由定向 /home；无 C 原文/证据功能退化的源码证据。2项未变坐标单测通过不等于 #108 真机/PWA升级验收。

### 2026-12-19 续记｜#99 增量修复

1. 任务信息：C，`feat/C01-cases-frontend`，#99 本地定向回归通过，待增量复审。
2. 技术实现：`features/cases/store.ts` 与 `CasesView.lifecycle.test.ts`。隔离本机匹配失败，发布前仍检查请求、页面、账户及会话。
3. 设计与关键决策：不改变 loadPlan() 和其他消费者调用方式。
4. 问题及解决：本机画像读取异常曾让成功返回的事项丢失，现保留列表并显示待核对。
5. 测试与验证：Windows、Node 24.20，`npm.cmd --prefix mobile test -- CasesView.lifecycle.test.ts -t "keeps default load"`，修复前复现，修复后 1 条通过。默认 load() 保留事项、资格 UNKNOWN、无列表错误。
6. 运行证据：本分支上述测试和本次 Codex 会话输出，远端 CI 以新 Head 的 Actions 记录为准。
7. 未完成与限制：仅验证本次评审场景，未做 Android 真机验收，未合入主线。

## C02｜通知导入前端体验优化 v1.0（2026-12-07）

### 1. 任务信息

成员C；C02关联RF-011/013/014/018。依据用户冻结D01—D09与六项F规则实施P01—P04。分支`feat/C02-notice-import-ux`，基线/当前HEAD`6ea0691`，实现为本地未提交差异；未推送/建PR/合并/发布。状态：实现及工程自测完成，部分验收条件受阻，待GPT与A评审。

### 2. 技术实现

修改imports中的ImportView、ImportSourcesView、ImportProgressView、ImportSourceList、CandidatePreviewPanel，新增C02展示/校验helper及三份测试，调整原预览面板测试。实现紧凑三入口、派生有效清单、折叠隐私与独立授权、来源错误/摘要、空/全部失败恢复、结果优先页面、局部离开确认、写操作锁与未知查询保护。完整文件/D/F/T映射见`docs/testing/C02-v1.0/IMPLEMENTATION_REPORT.md`。

### 3. 设计与关键决策

复用原Store/Router/API/Token，不改公共文件及C01/C03/C04。保存原协议非原子，页面逐段确认后只清已确认输入；未知先GET并禁止重发。登录切换原Store清空访客输入，保留安全规则并明确恢复限制。预览无状态查询，超时不自动重发；details折叠不卸载。能力冲突与最小处理见PREFLIGHT，不假称团队已批准新契约。

### 4. 遇到的问题及解决

file-picker公共display覆盖v-show，改为只渲染当前文件选择区且Store保留文件；来源编辑按钮继承34px删除按钮样式导致窄折行，局部覆盖并提升关键提示可读性。新增U测试最初因SSR监听/emit/等待环境失败，修正测试上下文后通过，未删断言。隔离Python启动缺依赖及app包重名已在仓库外运行目录解决。文件chooser在用户授权后仍被浏览器门禁拒绝，记录阻塞，不绕过。早期8000诊断新建的两个专用合成账户仍保留，未清理；正式主证据使用隔离8197，后续若清理原服务测试账户须另获删除确认。

### 5. 测试与验证

移动端全量69文件628测试通过；vue-tsc及Vite生产构建通过；C02定向4文件14项通过；后端通知恢复/来源交接16通过、6警告。diff空白/文档/路径/8份Demo一致性检查通过，实际退出码及警告见外置日志。真实页面完成正常导入、DNS失败、同批次补正文/部分成功/打开Case、逐次授权删除及空批次、授权变化、5种窄屏和浏览器返回。双合成账户UI隔离及API跨owner404，旧响应另有U。没有运行完整后端套件、Android构建或真机验收。

### 6. 运行证据

仓库外`C02-v1.0-implementation-evidence.zip`：真实首屏/全页、页面索引、API回读、日志、源码与SHA256；不包含账号凭据/数据库/真实个人资料。仓库内完整T01—T24矩阵、冻结文档和实施核验可评审。原始会话分享/导出待用户保留；无commit/PR证据可引用。

### 7. 未完成与限制

T17长文件名/T21上传门禁受阻；T19真实未知回执及协议恢复未完；T20无Android设备；T22公开示例HTML正文成功但无合成附件；T23未自然捕获瞬态；T24无Provider/合法开关。访客登录恢复、幂等/回执、预览查询由A/B协调。C01-D06维持延期，C03正式链未接通，C04未改；不宣称最终验收或可发布。


**C02 提交推送授权补记（2026-12-07）：** 用户明确要求“提交并推送”。提交前确认10份源码与已测试证据快照逐字节一致，diff空白检查通过，原RF-013未提交改动及C01工作区保留。本次仅提交推送`feat/C02-notice-import-ux`，同时准备仓库外PR DES；不创建/合并PR或发布。628项移动端、16项后端专项及构建证据沿用同源码版本，不重复宣称条件项已通过；最终commit/远端一致性见Git回执。


### 2026-12-10 续：#100 首轮独立评审增量修复

1. **任务信息** — C；用户明确要求完成C的在途PR评审修复并直接更新原PR；沿 `feat/C02-notice-import-ux` 提交推送，未合并或发布。当前本地定向验证通过，最终Head及CI以本轮Git/Actions回执为准。
2. **技术实现** — ImportView.vue、ImportSourcesView.vue、batchStore.ts、新增 ImportReview.regression.test.ts、testSupport/mountedPage.ts 及本记录；后端、RF-055公共草稿与原生分享机制不修改。
3. **设计与关键决策** — 同身份 /forms/import 合法交接保留原通知草稿和附件；真正离页及登录清理在用户确认时捕获 snapshot，排队中到达的新版草稿/分享不被旧操作清除。复用 RF-055 原 captureDraft/finish 与分享ID机制，未改 draftStore 或原生桥。按现有后端来源 POST 语义，仅在没有来源步骤已确认且 source POST 明确422时分类为 SourceWriteRejected；不把回读422、其他4xx或传输异常当作未写入。已确认正文不重复提交；剩余链接可修正并重新授权。mutationUnknown 传入实际预览子组件的 locked 门禁。
4. **遇到的问题及解决** — 新增挂载测试宿主初期缺客户端模板及控件浏览器桩，补齐后5项业务回归通过；没有删除或跳过断言。
5. **测试与验证** — npm test -- src/features/imports/ImportReview.regression.test.ts src/features/imports/ImportView.test.ts src/features/imports/ImportSourcesView.test.ts src/features/imports/draftStore.test.ts src/features/imports/batchStore.test.ts：5文件31 passed。新增5项实际挂载Vue/Pinia/Router和受控HTTP/桥响应，核查填表取得正文/文件、队列后到分享保全、正文已保存后URL422修正、POST成功后回读422仍锁定、未知删除后实际preview入口零POST。npm run build 类型/生产构建通过，574 modules；既有CJS/大chunk及旧setup测试生命周期警告保留。
6. **运行证据** — 原PR #100及其评审评论、本次命令回执和新增回归源码；新提交、远端CI和修复回复由原PR追溯。原始Codex会话分享/导出待成员保留，无APK。
7. **未完成与限制** — 未修改 RF-055 已验收的公共安全契约，不扩展 T17/T19–T24 或新生产入口。未重跑全量后端、真实原生分享或 Android；仍需原评审方增量复审。

## C03｜候选核对前端体验优化 v1.0（2026-12-08，本地待评审）

### 1. 任务信息

C；依据用户冻结的 C03 v1.0 D01–D09 实施，关联 RF-014～017 消费侧。独立分支 `feat/C03-candidate-review-ux`，从最新远端 main `6ea069155c1f4d61a9cb31a052c90f5684476c74` 建立；最终 HEAD 仍为该基线，本次改动尚未提交、推送或创建 PR。PR #95 已核实 merged；#99/C01 与 #100/C02 仍 open，其工作树与原有未提交文档修改均未改动。

### 2. 技术实现

`CandidateReviewView.vue` 复用 AppHeader/AppState，保留来源批次返回和账户门禁，增加路由离开、批次切换和浏览器关闭的未保存提示。`CandidateReviewPanel.vue` 实现默认收起卡片、真实数量/状态、原文分组、标题编辑、无预选单选处理方式、既有目标搜索、独立确认步骤及响应式 token 样式。`candidateReviewState.ts` 增加脏状态、同集合回读、已读取版本历史及跨集合输入隔离；`candidateSets.ts` 仅增加前端空选择草稿类型，不改 wire action。`candidateConfirmationState.ts` 与 `candidateConfirmations.ts` 复用原 journal/原键/原请求；同键冲突停止重试，既有 journal 仅增加可选本地 `retry_blocked` 标记，刷新后仍可查询回执，网络请求体不新增字段。维护两份既有浏览器测试，新增 C03 合成/真实空状态脚本及定向单测。

### 3. 设计与关键决策

编码前 Preflight 已逐项核对 D01–D09。现有 DTO 的完整 summary 为可读候选内容，无额外原始正文、来源名称或原文件可读状态；按真实字段显示，不伪造。真实 wire action 为 create_case/link_case/ignore；空 action 只在本地，不能保存或确认。非 case 候选保持后端既有仅可忽略限制。确认是当前路由内独立步骤，不修改公共路由。版本仅手动读取，失败保留输入，不自动继承；历史目录仅包含本页已成功读取的集合。关联复用已有 GET /cases?limit=100&q=，目标 DTO 只有 id/title，不制造摘要。

### 4. 遇到的问题及解决

旧测试隐含默认创建，按冻结设计补显式选择，SSR 渲染补真实 memory router。测试导航动态导入取得独立路由实例，URL 变化但挂载页面未切换；真实运行脚本改用应用已挂载路由后通过。独立后端启动遇本机同名 Python app 包与默认 CORS 不包含测试端口，仓库外启动器明确 namespace 和仅本机允许源，不改后端源码。最初测试失败及修复过程在证据包 commands-and-exit-codes 中记录，最终测试未删除业务断言。

### 5. 测试与验证

Windows，Node 24.20.0/npm 11.19.0/Python 3.13.5；依赖使用锁文件离线 npm ci。完整前端 Vitest 66 文件 625 passed；vue-tsc --noEmit、生产构建均退出 0，保留 Vite CJS/chunk 提示。两份既有候选浏览器脚本在 320/390/1280px 通过；新增合成 HTTP 浏览器脚本在 320/360/375/390/430×844 通过，含展开、选择、CAS、离页、授权、原键恢复与 ignore。真实隔离 FastAPI 公共 API + Edge：合成双账户、合法保存文字来源、空候选 data:null、匿名401、另一账户404、同标签页换号不显示旧内容、返回来源及五种宽度均通过，pageerror 0。候选 API/确认现有四文件后端测试 112 passed、6 warnings，均为隔离测试，不能替代真实非空业务。路径/文档/Demo 和 diff 检查通过。没有 lint script，未执行 Lint。未验证 Android/软键盘/安全区，未生成 APK。

### 6. 运行证据

仓库外 `C03-v1.0-implementation-evidence/` 及同名 zip：Preflight、源码差异与逐文件 SHA256、完整测试日志、实际空状态与跨账户失败的首屏/全页截图及索引、明确标注的合成浏览器材料、T01–T18 矩阵。截图对应基线 HEAD + 未提交源码 manifest，不伪称最终提交证据。仓库测试入口为 `scripts/test-c03-review-browser.cjs`、`scripts/test-c03-live-browser.cjs` 及两份维护后的原测试；无凭据/数据库进入证据包。原始 Codex 会话分享链接或导出记录待用户保留。

### 7. 未完成与限制

T17 仍 BLOCKED：正式候选生产函数当前只有测试调用，生产入口未接通；未调用内部服务或注入数据库造候选。T03–T14/T18 的真实非空、真实多来源、保存/确认/回执/历史结果尚缺合法生产数据；U 级结果不作为 R 级验收。T16 只有真实批次级双账户和 U 级迟到响应验证，非空候选/回执安全专项仍待验收；T15 的非空复杂表单仅合成浏览器验证。由 A 协调后端入口和授权环境后补测。没有修改 server、数据库、Provider、功能开关、公共模块、C01/C02/C04 或其他成员模块。等待 GPT 独立验收与 A 最终验收，不自行合并、发布。

**2026-12-08 验收复核补记（F01，待修复）：**用户要求验收，当前会话核对实施证据85个文件校验值、实际源码12个文件hash及diff，均一致；查阅625项前端、112项后端隔离和浏览器既有日志。本次实跑候选核对/确认87项既有定向测试均通过，另以2项合成测试复现远端create/ignore终态回读时的缺陷：本地未保存标题继续用于已确认卡片，但hasUnsavedChanges变false、retained为空，离页保护失效。两项通过表示缺陷被复现，不能记作产品通过。临时测试运行后删除，未修改业务代码；diff检查通过。验收结论暂不通过，F01/P2需C修复后复验；T17及完整非空安全专项仍BLOCKED。详细报告与复现源码/日志位于仓库外C03-acceptance-review，原实施证据包未改。此次为同会话复核，不替代独立工程评审或A最终验收；原始会话证据待保留。


**2026-12-08 F01 修复补记（本地自测通过，待复验）：**按用户“修复”授权，在原 C03 分支修复远端终态回读与未保存输入并存的问题。`candidateReviewState.ts` 将终态行重置为服务端决策；本地差异另存已有 retained 区，并附集合ID、候选ID、分析版本和保留原因，重复回读不重复收集，已与终态一致的输入不误保留。`CandidateReviewPanel.vue` 的终态标题明确使用服务端标题；保留区完整展示未执行标题/方式/来源/目标，用户确认放弃才删除，继续复用原离页/关闭保护，不提供撤销正式结果。新增5项期望回归，修复前4 failed/1 passed（-t F01 过滤其他39项，不是跳过失败）；修复后相关92项通过。完整前端66文件630 passed，vue-tsc与生产构建通过；F01合成HTTP浏览器三种终态×五宽度15场景通过，离页取消、放弃取消/确认、服务端标题及零业务写入断言均成立；既有C03五宽度核对/CAS/授权/原键恢复和旧确认320/390/1280px回归通过，diff/文档检查通过。本轮仅改C03 controller、panel、单测、新增专项浏览器脚本及本人记录；无server、公共、其他成员、API或journal修改，未提交/推送，未生成APK。独立修复证据位于仓库外C03-F01-fix-evidence及同名zip；原实施包、修复前验收报告保留。T06/T10/T13的F01前端缺陷自测已修，仍需复验；原缺失的非空R/V、T17、完整安全和真机限制不变，本轮未重跑真实后端业务。原始Codex会话链接或导出待保留。

**2026-12-08 提交推送授权补记：**用户在F01修复自测结果后明确要求“提交并推送”。本轮将C03实施、F01修复、相关测试和本人记录作为同一任务提交，沿`feat/C03-candidate-review-ux`推送；不创建PR、不合并main。提交前已fetch核对远端、检查diff，并确认全部待提交文件与本次实施/F01证据快照一致；本次新增仅为该授权记录，未改变已验证业务源码。最终提交SHA、远端状态和可直接用于PR的DES以本轮Git回执及仓库外C03-PR-DES.md追溯；早期“未提交/推送”为对应实施或修复检查点的历史状态，验收及业务阻塞不因推送而解除。


### 2026-12-10 续：#107 首轮独立评审增量修复

1. **任务信息** — C；用户明确要求完成C的在途PR评审修复并直接更新原PR；沿 `feat/C03-candidate-review-ux` 提交推送，未合并或发布。当前本地定向验证通过，最终Head及CI以本轮Git/Actions回执为准。
2. **技术实现** — candidateConfirmationState.ts、candidateConfirmation.test.ts 及本记录；无后端协议、迁移或公共确认请求字段变更。
3. **设计与关键决策** — 发送时捕获原 session、owner、batch、操作键及投影请求快照；操作键冲突的 journal 写入脱离页面存活条件，在同一session内按原分区读取最新条目并精确匹配请求，只为匹配项标记 retry_blocked。被清除或替换的记录不重建，其他条目不覆盖；跨session不写。每次恢复/重试先重读最新journal标记，旧内存控制器不能绕过停止状态；仍可GET原键回执，不换键。
4. **遇到的问题及解决** — 无新增业务测试失败。生命周期分离后，活跃页仅同步最新journal，不再用旧pending数组覆盖持久化分区。
5. **测试与验证** — npm test -- src/features/imports/candidateConfirmation.test.ts：53 passed。新增5项：POST→dispose→409→重进、重进后才409、原条目已清除/请求已替换/session已变化。前两项走真实公共HTTP transport与受控409，断言只有一次确认POST、仍可原键GET且无新键。npm run build 类型/生产构建通过，575 modules；保留既有CJS/大chunk提示。
6. **运行证据** — 原PR #107及其评审评论、本次命令回执和新增回归源码；新提交、远端CI和修复回复由原PR追溯。原始Codex会话分享/导出待成员保留，无APK。
7. **未完成与限制** — 只修剩余P1，不重做F01/CAS/未知回执业务，不扩展T17正式候选生产入口；存储故障继续关闭重试，Android和真实后端端到端未执行。

### 2026-12-19 续记｜#107 增量修复

1. 任务信息：C，`feat/C03-candidate-review-ux`，#107 本地定向回归通过，待增量复审。
2. 技术实现：`candidateConfirmationState.ts` 与 `candidateConfirmation.test.ts`。基于当前账户与批次最新 journal 追加，按原请求精确移除，同步冲突和候选锁。
3. 设计与关键决策：保留回执查询与现有请求协议。
4. 问题及解决：重进后旧内存覆盖迟到的 409 标记，现追加和移除时均保留其他操作的禁重试状态。
5. 测试与验证：Windows、Node 24.20，`npm.cmd --prefix mobile test -- candidateConfirmation.test.ts -t "preserves a late block"`，修复前复现，修复后 1 条通过。重进后收到旧冲突，再确认同批另一候选，原键重试不再发出确认请求。首个 Head 8d364ea 的 CI #539、#541 在 vue-tsc 报 TS2345（测试将 Promise<never> 传给只接受 never 的 resolve）。改为直接 reject 模拟迟到冲突，mobile 下 vue-tsc --noEmit 和上述单条回归均通过，未修改业务实现或断言。
6. 运行证据：本分支上述测试和本次 Codex 会话输出，远端 CI 以新 Head 的 Actions 记录为准。
7. 未完成与限制：仅验证本次评审场景，未做 Android 真机验收，未合入主线。


## RF-023 ｜ 课程总览、资格与日期行动核对界面优化（2026-12-25）
1. 任务信息：C，分支 `fix/RF-023-course-review-readability`，基线 `0c4217d6f08f92c1e7be404b42603cf891cd0c93`。已完成前端实现和模拟器验证，提交见本记录对应的 Git 变更，尚未发起 PR。
2. 技术实现：CoursePreview 拆分已确认、待核对和未记录数量，保留明确无要求提示。LocalMatchPanel 区分整体与单项结论，长引文及本机依据可展开。AnalysisResultView 将已知画像字段转为中文并分列分析时提示。AnalysisReviewPanel 使用 ReviewSummaryCard 与 reviewSummary 展示提交前选择和已保存记录。补充 reviewSummary.test.ts。
3. 设计与关键决策：复用原始取值和确认版本，不重算规则或重提决定。仅有独立日期的步骤额外标注，取消旧行动与缺失依赖才提示。已确认记录只读，保留当前任务清单。未修改协议、数据库、Android 配置或公共 AI 服务。
4. 遇到的问题及解决：本机资料依据原样显示作用域标识，改为“仅本事项”或“通用资料”。初次 Vitest 设置的最大线程数与默认最小值冲突，改用明确的并发范围。独立组件测试首次未复用 Pinia 实例，改用 Vite 转换入口后通过。
5. 测试与验证：Windows 下 `npm.cmd --prefix mobile test -- --minWorkers=1 --maxWorkers=3` 通过 86 文件 803 项，含新增 5 项。旧测试有 Vue 生命周期及路由警告。隔离浏览器在 320、390、412 宽度通过待确认摘要布局、取消旧步骤、缺少前置依赖及撤销同意检查。Integration 构建含 vue-tsc、Vite、Capacitor sync、Gradle assembleDebug，94 项构建任务成功。Pixel 7 API 34 模拟器实测课程统计、排名缺失/30%/10% 和两条已有事项的日期与行动回读。
6. 运行证据：本地 `deliverables/CampusWeave-debug.apk`，仓库外 `C_UI_20261225/UI_review.md` 及本次会话。未提交 APK、账号或视频。
7. 未完成与限制：仅回看已确认事项，无新模型分析或真实重新提交。待确认态为隔离 UI 测试，未进行实体手机验收。课程资料和任务入口接入、候选预览与组合规则识别不在本次改动范围。
