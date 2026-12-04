# 有绪 CampusWeave｜RF-014 多事项预览接入

2026-12-02，C；分支 `feat/RF-014-live-preview`，基线 main `2efecac`。用户在本次会话明确确认“复用现有 Provider，新增受控多候选 API 与导入页入口，保留旧 analyze 协议”的公共范围；RF-016 URL／DTO、迁移24及与 D 的 v22 顺序另行确认。

## 实际能力与启动

按根 README 安装并启动前后端。服务端当前终端显式设置 `NOTICE_CANDIDATE_PREVIEW_ENABLED=1`，配置既有 `LLM_BASE_URL`、`LLM_MODEL`、`LLM_API_KEY` 后重启后端；Python 不会自动读取 `.env.example`。开关默认关闭；`APP_ENV` 去除首尾空白并转小写后，仅允许 `development`、`dev`、`test`、`integration`。必须同时显式设置开关为1；环境缺失、未知和生产均拒绝开放。仅用于受控开发／联调；正式生产启用仍依赖 RF-009/010 的操作去重、预算及评审。

登录后进入现有导入批次的“确认导入来源”页，选择1至20个成功来源、明确同意本次模型处理，点击“开始多事项预览”。模型实际调用路径已装配，沿用原配置和隐私处理；未配置或失败明确报错，不用 Demo 兜底。离开、取消、来源／批次版本／身份变化会清空预览并丢弃迟到响应。本次结果不会保存，重开需重新分析；不得把本页预览 ID 传给正式 Case／Task 接口。

## API 与传输边界

新增 `POST /api/v1/import-batches/{batch_id}/candidate-previews`，Bearer 身份限定 owner。输入严格限定 `expected_revision`、`source_ids`、`consent`；不接受客户端 owner、原文快照或模型配置。成功沿用 `data/request_id/meta` 包络，data 为内部服务的显式投影：batch_id、batch_revision、selected_source_ids、persisted:false、candidates。每项包含 preview_id、kind、title、course_id、source_refs、content_refs、analysis、dates、eligibility:UNKNOWN、review_reasons。source_refs 与局部别名用于核对，尚不是正式 EvidenceRef。

401 未登录；404 批次不存在或越权；409 来源版本变化；422 输入／选择／授权／隐私／课程能力未接入；429 本次调用数超限；502 模型结果无效；503 未开放／模型不可用；504 超时。未预期错误固定500，不返回异常正文。成功和错误均 `Cache-Control: no-store`；验证错误不回显输入，Provider异常不带原始响应。旧 analyze、Review及填表协议保持。

`complete_notice_json` 为现有 Provider 的独立受限方法：每次一次HTTP尝试、无隐藏重试，复用 TLS、base URL、模型、thinking 和 token 配置；总提示不超过80000字符，HTTP响应解码后不超过1 MiB，模型正文不超过120000字符，finish_reason必须stop。每次传输使用内部服务剩余时限与Provider时限的较小值，另拒绝晚到结果。默认本次总60秒、单次25秒、最多6次completion，最多5个候选；不截取前几项冒充完整结果。响应头及正文由可取消的异步总时限约束，慢速分块不会刷新总时限；超时不能强制撤销远端请求或费用，也不是账户／全局预算。浏览器取消不代表远端撤销；客户端禁用该POST的自动鉴权重放，不自动重试模型。

### 2026-12-04 增量复审修复

仅针对 #81 最新评审增量：预览的独立事件循环将 DNS 查询交给短生命周期 Python 子进程，继承原 socket 解析语义；超时杀死并回收进程和管道，避免 `asyncio.run` 退出时继续等待不可取消的 DNS 线程。Windows 子进程隐藏窗口，仅传主机、端口及解析选项，不传提示或凭据，也不继承模型环境变量；使用既有 Python 与已锁定 AnyIO，不新增依赖。连接、TLS、响应头与正文仍由原 AsyncClient 和同一绝对期限控制。支持平台须允许启动 Python 子进程；本轮实测 Windows/Python 3.12.14，其他平台及打包环境未验证。

OCR 隐私保护改为有限窗口检测：数字最多组合20段、20位，邮箱最多5段、344字符，段间仅处理不超过8个空白字符。检查相邻数字行中的每个局部窗口，避免外围数字拼成长串后掩盖拆分手机号；普通完整日期及合法拆分年月日保留，带学号等敏感标签的数字仍要求核对。分段邮箱同样拒绝发送。扫描保留原文及原行偏移，原有连续敏感内容继续按原位置脱敏。此机制仍是保守的启发式保护，不承诺识别任意 OCR 错误或完整去标识。

畸形响应包络（包括错误 choices 类型和过深 JSON）统一经 `AIInvalidOutput` 返回502 `CANDIDATE_OUTPUT_INVALID`，不泄露模型正文、不重试、不写业务数据。OpenAPI 明确声明实际成功的 data/request_id/meta、401 的既有字符串 detail，以及其余结构化错误 detail 和 no-store 响应头；声明不改写实际响应。

本轮对比 HEAD `1e70398` 的完整 OpenAPI：仅预览路径响应声明及其新引用的13个 schema 变化，所有已有路径、组件及其他字段相同。对应指纹为 `4aea7388e51efcaff728e5f5b2925d160508f5d9bdc7ea80469e35972974cc00`。10文件定向回归 **327 passed、5项既有弃用警告**，包含真实本机 HTTP/DNS、重复慢 DNS 超时后进程退出、有限窗口隐私检测和实际 HTTP 错误。未调用真实供应商，未运行全量后端、前端或 Android；以下为初始接入的历史证据，不与本轮数字相加。

## 验证与契约增量

真实隔离认证／上传／SQLite配合合成模型的 HTTP 测试，以及 httpx MockTransport 的实际传输测试，覆盖越权、stale、无同意、非法输入、安全错误、零业务写入、空结果及课程能力拒绝。相关后端10文件：307 passed、6 skipped（既有未启用真实模型用例），5项既有弃用警告。前端52文件409项通过，Web类型检查及生产构建通过；保留既有Vite CJS及大chunk提示。

将最新未修改main的完整OpenAPI导出到本地临时文件，逐字段比较：仅增加上述路径及 `CandidatePreviewInput` schema，删除这两项后完整文档与main相等。按本次明确批准的接口增量有意更新指纹为 `a9d6601b042fec0a5dd3bdef93779a4cdcea6007d8c8e9f42e03afbb9b7bed94`，不是为掩盖其他契约差异重写基线。具体命令和故障记录见 [C记录](records/C_notice_case.md)。

浏览器脚本 [test-notice-candidate-preview-browser.cjs](../../scripts/test-notice-candidate-preview-browser.cjs) 使用真实Vue组件和HTTP客户端、拦截的合成HTTP响应。启动回环Vite `127.0.0.1:5197`，设置现有 `PLAYWRIGHT_MODULE` 后运行 `node scripts/test-notice-candidate-preview-browser.cjs`；可通过 `NOTICE_TEST_BASE` 改回环地址。检查来源选择／授权、原句、清空、账号变化迟到结果、空结果及320/390/1280px无横向溢出。截图 `.runtime/notice-preview-browser/preview-390.png` 仅合成数据，不提交。

## 未完成

未调用真实模型，未验证真实通知拆分效果、Android或整条办理链。课程多目标识别仍拒绝并说明待接入。RF-015持久化尚在独立分支；本页不提供候选保存、人工决策存储、新建／关联／忽略终态或正式办理按钮。后续先评审 RF-015，再按已确认契约实施 RF-016／迁移24，与 D 的 v22 联验，之后完成 RF-017/018及课程混合真实执行。未新增依赖，未修改数据库或B/D业务模块。

## 后续开发共享方案：供用户转达确认

2026-12-02 提案，**下列内容尚未获团队确认，也未据此实施**。沿用 [A 的共享迁移评审稿](shared-migration-review/README.md)、[共用运行器](SQLITE_MIGRATION_RUNNER.md)及 [Q01/Q02/Q05/Q10决策表](records/D_public_interface_questions.md)，不是另一份已签认决策。请 A 汇总相关成员对具体切片的回复，并将版本、接口和合入顺序落回原决策位置；不需要重审本轮已确认的受控 RF-014 预览范围。

### 1. 最先确认的范围和迁移顺序

| 切片 | 由谁实施／确认 | 建议及必须明确的内容 |
|---|---|---|
| RF-015候选基础，拟v21 | C实施；A/B确认公共结构，B/D核消费者 | 复用任务分支的两张候选基础表及正式运行器注册；候选集合／原始内容不可变、人工决策CAS、无Case可恢复。确认本切片可先合入，不等待共享附件迁移27。 |
| RF-038/039共享结构，拟v22 | D实施；A/B协调，C核旧Case/Evidence，B核资料 | D维护Task／Evidence／边及独立Task回执；同步旧INSERT列名、旧DTO投影、Review内容版本、排程作用域与清理兼容。提交双方同一旧库的联合升级结果，不把各自合成测试当联合验收。 |
| RF-016映射／回执，原拟v24 | C实施；A/B与D确认 | 依赖候选键和v22的同owner/Case Evidence父键，复用归档24的确认回执、Case映射、Evidence映射；不重建D的Task执行器。 |

**需 A 明确最终连续编号。**上表是逻辑依赖，不代表可以直接跳过23上线24。当前运行器从21连续发现，缺号会停止；如果AI账本23尚未成熟，A须在发布前重新安排未发布切片的连续编号及依赖，或安排23就绪后再上24。不得自行插空迁移占号，也不得改写已发布迁移名称／checksum。21、22两切片逻辑独立；正式确认只能在两者及回执结构就绪后开放。共享补充附件原拟27依赖22，单独评审，不阻塞候选基础存储。

### 2. RF-015正式存储入口与 RF-016确认协议

建议增加以下接口；**URL、DTO、错误码与是否拆分PR均待Q10确认**。旧预览接口保持不落库，旧analyze及Review门禁保持兼容，正式页面不拿临时preview_id执行。

| 建议接口 | 行为／门禁 |
|---|---|
| `POST /api/v1/import-batches/{batch_id}/candidate-sets` | 调用既有生成＋保存服务，整体发布新分析版本；输入含批次预期版本、所选来源、consent。真正开放联网写入前增加RF-009操作键与预算控制；本接口不承诺现有非持久预览可直接转存。 |
| `GET /api/v1/notice-candidate-sets/{set_id}` | owner范围读取历史候选、快照、决策和当前失效原因，不重新调用模型。另须确认“按批次找最新集合”的列表／查询入口，保证刷新及重开能恢复。 |
| `PUT /api/v1/notice-candidate-sets/{set_id}/candidates/{candidate_id}/decision` | 保存人工核对草稿；带expected_decision_revision，服务端CAS；create_case/link_case/ignore、title、source_refs、可选target_case_id沿用已有内部结构。此时ignore仍不是终态。 |
| `POST /api/v1/notice-candidate-sets/{set_id}/candidates/{candidate_id}/confirm` | 沿用A归档单候选确认；版本／依据／权限再次核验，原子提交正式资源与成功回执。 |
| `GET /api/v1/notice-candidate-confirmations/{operation_key}` | 拟按认证owner查询成功回执，用于传输中断后的核对；不存在回执只说明未查到成功，不能在原请求可能仍进行时宣称失败或换键重发。 |

确认请求的建议必填字段：`operation_key`、`expected_analysis_version`、`expected_batch_revision`、`expected_snapshot_sha256`、`expected_decision_revision`（已保存的正整数）、`action`、`source_refs`、`consent`。`link_case`另必填`target_case_id`及`expected_target_review_revision`，0明确表示预期无Review；其他动作目标字段为空。ignore的source_refs为空；动作／标题／选择须与已保存决策一致。owner只取认证会话。

建议确认事务按以下顺序实现：

1. 在 `BEGIN IMMEDIATE` 内先按 `(owner_id, operation_key)` 查成功回执。同键同规范化请求摘要返回原回执，即使此后来源或Review已变化；同键异摘要409。没有回执才进入首次执行核验。
2. 核候选仍为最新可确认集合、人工决策版本、批次与全快照摘要、所选来源权限、Document真实字节及原文行。关联时再核目标Case可写状态与Review版本；**已归档／已完成Case是否允许关联和如何显式重开，请A/C确认，建议默认不静默重开**。
3. create_case/link_case在同一连接生成或复用合法Case及其Evidence、原文行关系，准备Review，写回执与映射后一次提交。ignore仅写终态回执；其他键不能二次确认同一候选。任何失败零部分写入。
4. 同一Case内只有来源／内容确实相同才复用Evidence；跨Case复用Document和原文行但各用自己的Evidence ID。同一来源多短引按候选content_refs定位原句，不把局部alias直接当正式Evidence。选中引用之外的规则／动作／日期不得残留为有效依据；不足时拒绝或待核对，不补造依据。
5. 事项确认只准备Review，**不创建正式Task**；用户仍须确认行动和日期。关联旧Case需保留既有Task ID、完成状态和人工修改，复核版Review保留原有信息并明确新增／冲突，不用新候选覆盖全部旧Review。具体合并／失效策略请C/D/B共同回核；新建事务和旧Case关联可分小PR。

成功回执建议固定含operation_key、set_id、candidate_id、analysis_version、decision_revision、action、case_id、evidence_map、review_revision、review_status、confirmed_at；ignore的Case／Review为空，evidence_map为空数组。回执不保存原文或凭据。建议404统一不存在／越权，422缺同意或输入无效，409细分OPERATION_KEY_CONFLICT、CANDIDATE_STALE、SOURCE_STALE、CASE_REVIEW_STALE、CANDIDATE_ALREADY_FINAL。错误矩阵及回执查询语义随协议一起签认。

### 3. 公共AI调用账本与生产启用

C按归档AI账本方案实施，A给出受信模型／账户和全局预算值及计量单位，B核填表复用与失败语义。须确认操作键是否覆盖“生成并落库”整个调用链、请求摘要包含哪些模型／提示／隐私／选择版本，以及成功结果如何引用候选集合。AI调用操作键与RF-016业务确认键用途不同，不能用确认回执解决重复模型计费。

建议一次真实Provider请求前在短事务内占用预算并取得执行权，离开数据库事务后调用；同键同摘要复用结果或进行中状态，同键异摘要拒绝。超时／崩溃无法证明未计费时保留占用并标结果未知，不自动重发；结算超预留照实登记并阻止后续超限。A需给实际预算参数及结果未知后的人工核对规则，不能由C猜数。本轮预览的次数／字节限制不替代这些机制；账本和评审完成前生产开关保持关闭。

### 4. 课程真实业务的B/D交付与C消费

| 共享能力 | 建议由相关成员确认的具体交付 |
|---|---|
| B：CM-004资料＋C：RF-050索引版本 | B提供认证的课程登记、列表／范围检索、关联／解绑、停用／恢复及回执查询URL和DTO。沿用courseProfiles[].id、scope_revision、Document revision/hash；检索在SQL授权集合内过滤后再评分／限量，不借全库搜索冒充按课检索。C提供真实索引元数据读写和重核，B接入现有状态：valid、document_changed、index_missing、original_missing、index_version_unknown、unauthorized、pending_offline。A/B核原拟25／26迁移与原件删除前保护；旧索引无证明不得回填为有效。 |
| D：独立／课程Task、规则与时间占用 | 给稳定task_id、content_revision、主课程关联和读写／回执接口；Task不伪造Case，首版最多一个主课程。课程ID、时间规则ID、具体发生时段ID分开，定义本机课程规则与服务端占用的唯一映射，防止重复显示／计占用。修改截止／耗时先列受影响安排，不静默重排。C只消费D的执行器并实现RF-040页面。 |
| C：CM-003删除／恢复及CM-007混合执行 | Workspace与服务端不假设全局事务。B/D各给版本检查、影响查询和本模块成功回执；C逐项汇总、保留成功项、只重试明确失败项，结果未知先查原键。删课默认解除本课程关系／停用规则，保留Task、日程及共享原件；恢复按稳定身份和用户选版，无法验证的引用待核对。需明确部分成功后的恢复顺序和是否支持补偿，不由C代写B/D业务。 |

RF-019的通知版本差异与失效传播、RF-020/021材料要求／匹配版本、RF-024经历认可及RF-040清单消费，后续分别依赖B有效资料／经历读取和D Task能力；在相关切片启动前收口，不用一个“全功能同意”代替各自接口审查。

### 5. 可直接转达的确认回复清单

- **A/B：**确认RF-015基础可合入、D共享迁移的最终号、RF-016映射／回执最终连续号及合入顺序；确认上述候选生成／读取／决策／确认／回执查询的URL与DTO。注明确认的文档版本／SHA，异议逐项列出。
- **D：**提供v22最终SHA和消费者兼容结果；回核Case Evidence父键、旧Task／Review保留、课程Task／规则／占用接口与版本门禁。与C用同一非空旧库联验。
- **B：**回核Evidence和Document旧ID／原文行兼容；提供CM-004认证路由／客户端、范围检索／失效状态和删除／恢复回执；回核AI账本复用。
- **A：**给实际模型／预算参数及结果未知处理方式，安排同版本联调和独立评审；正式上线前核候选确认门禁与生产开关。
- **C后续验收：**旧库升级／重复启动／失败回滚、越权／stale、同键同内容复放／异内容冲突、并发确认、ignore零正式资源、同来源多短引映射、旧Case人工修改／完成Task保全；课程侧再测部分失败／结果未知、跨课共享原件和重复占用。未实际运行不写通过。


## 2026-12-04 慢 DNS CI 增量修复

最新 CI 的失败是150ms内尚未启动解析子进程，原测试的进程非空断言失败，超时返回本身通过。DNS用例提前构造真实TLS transport后继续核实150ms预算、0.9秒返回界限、两次真实解析子进程全部回收；新增冷客户端构造耗尽预算用例，暴露并修复客户端构造完成后仍启动DNS的边界。发送前再次检查绝对截止时间，不增加调用或重试。

本地后端全量839 passed、6项原有真实模型测试skipped；未修改备份保护或放宽慢DNS断言，完整环境/失败记录见C工作记录。OpenAPI未改变。本轮尚未推送，远端CI结果待取得，不能以本地结果代替。


## 2026-12-04 本次收口：启动预初始化 TLS，仅补剩余超时问题

依据 #81 对 `05f2235` 的增量复审，慢DNS回收、响应取消、畸形输出及OpenAPI均已通过。本轮仅采用评论提出的最小方案：预览路由在服务启动时调用 `initialize_notice_tls()`，按HTTPX原安全默认值（含SSL_CERT_FILE/SSL_CERT_DIR）加载一次CA与主机名校验上下文；后续预览传输复用该上下文，不在计时请求内读取证书。上下文不含账户/原文/模型凭据，不复用AsyncClient或跨事件循环连接池，也不增加后台线程/进程。旧DNS回收和绝对时限逻辑保持。

证书加载失败只使可选预览不可用；请求返回原安全503，不在请求内重试初始化，也不关闭TLS验证。服务启动完成后再接受请求；证书环境配置变更须重启。直接调用内部 `complete_notice_json` 的宿主需先完成同一初始化，否则明确失败。启动预热本身不计作一次模型请求；本方案消除调用中的证书加载，不宣称能中断任意人为阻塞的同步Python代码。

定向transport/http两文件60 passed，完整OpenAPI仍为 `4aea7388…`；真实HTTP启动冒烟结果见C记录。仅复核剩余问题，不重复完整评审、不改生产默认关闭或OCR规则。

### 已知非阻塞限制：OCR正常日期组合误拦

评审指出保守隐私检测可能把部分正常日期组合判为待人工核对。本轮按用户要求保留该保守检测及现有人工核对提示，不扩展识别规则、不以关闭隐私校验规避误拦。该问题不阻塞#81本次合入；后续正式生成接入时结合实际通知验证。此项为已知限制登记，本轮未新增真实通知或OCR误拦效果验证，不能写成已修复。


### 与已合入确认路由的接线

main `b83782e` 已合入#89/#91/#93；预览模块当前为 `server/app/api/notice_candidate_previews.py`，原 `notice_candidates.py` 保留主线确认/回执实现。两者独立注册，所有URL及安全边界保持。新组合OpenAPI保留main全部字段，仅增加原预览路径及其模型，摘要为 `bead3e72…`；不是以预览覆盖确认协议。同步后相关六文件143项通过，详情见C记录。
