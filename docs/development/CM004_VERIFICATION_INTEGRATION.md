# CM-004 资料版本核验与正式接入切片

2026-12-02，C；基线 `origin/main` = `2efecac`；分支 `feat/CM-004-material-verification`。本文区分本轮内部实现与待确认的公共修改，不是公共协议签认。

## 本轮实际实现

新增 [course_material_verification.py](../../server/app/services/course_material_verification.py) 的 `inspect_course_material_version`：先按认证 owner 查 Document，再比较课程关系保存的 revision/hash，最后复用 RF-050 的真实原件、建索引元数据及片段/原文行核验。所有读取在同一 SAVEPOINT 中，保留调用方外层事务；只在全部通过时返回可用版本。结果不含标题、正文、原件路径。

结果是 C 内部模型：`valid`、`unauthorized`、`document_changed`、`original_missing`、`index_missing`、`index_version_unknown`、`pending_verification`。最后一项用于无效关联版本及文档解析/存储状态未就绪，不伪装成索引历史缺失；没有网络调用，也不会推测 `pending_offline`。

宿主必须先授权课程及课程资料关系，提供服务端读取的关联版本、原件根目录和可信 metadata reader。本函数不接受客户端版本作为授权凭据，不自行读取 B 的课程表，不确认课程归属，也不授权后续写入。返回后来源仍可能变化；写入和检索时须再次核验。默认无 metadata reader 时旧索引保持未知，不据当前 Document 反填历史。

未修改 B 的服务、公共知识库检索、路由、迁移、前端或主应用装配。此函数不是已实现的 HTTP 客户端，也尚未接入 B 回调。

## 与现有实现的具体差异

核查 B 远端 `feat/CM-004-course-materials-core` / `b770bc5`：

1. `CourseMaterials.verify` 通过 `original_probe(owner,document,hash)` 和 `index_version(owner,document)` 两个回调核验。仅传一个 tuple/None 无法保留 RF-050 的缺原件、坏索引、未知历史和实际字节变化等失败原因。建议由 B 在同一连接调用本轮完整核验结果，仍由 B 授权课程关系；具体接入由 B/C 回核。
2. B 内部返回 `pending_verification`，主线 `courseMaterialReadState.ts` 只接受既有七种展示状态。不可直接序列化新增内部模型。建议未解析/坏关联等情况返回受控 `MATERIAL_PENDING_VERIFICATION` 错误，由页面现有失败/重试区域呈现；也可由 B/C 明确批准额外逐项状态后再扩展 DTO/UI，不把它误标为旧索引版本未知。
3. 主线 `knowledge.search` 无 `document_ids` 参数；B 分支已实现授权集合过滤扩展。正式按课检索必须复用该扩展，在评分和 LIMIT 前限定集合，不从全库结果前端过滤。空集合必须返回无命中，不能退回全库。
4. RF-050 当前只有内部读核验；正式建索引元数据台账、同事务写入和默认读取器尚未实施。没有建索引证据的旧资料不能关联为 `valid`。

## 下一切片公共修改提案（未实施、待确认）

必要性：让主应用课程资料区真正访问同 owner、同课程且版本有效的资料，使用 B 的既有关系和事务，不再注入合成客户端。涉及 A 的迁移/接口协调、B 的资料服务和原件保护、C 的核验/课程页面消费。

- **存储及顺序：**由 A 核定原拟25索引元数据、26课程关系的最终连续编号和启用顺序。C负责真实索引元数据读写；B负责课程范围/关系/回执迁移及领域服务，不复制其建表入口。新索引和元数据同事务提交，失败一起回滚；旧索引不回填。正式删除 Document 前须检查课程引用，B/C共同核回归。
- **接口建议：**认证 owner 仅来自会话，沿用 data/request_id 封装及 no-store。`POST /api/v1/course-material-scopes` 登记已核对的稳定课程ID；`GET /api/v1/course-material-scopes/{course_id}` 读 scope_revision/active；`GET /api/v1/course-material-scopes/{course_id}/materials` 读资料列表；`POST /api/v1/course-material-scopes/{course_id}/search` 输入 query；`POST /api/v1/course-material-scopes/{course_id}/links` 输入 document_id、expected_scope_revision、expected_document_revision/hash、operation_key；`DELETE /api/v1/course-material-scopes/{course_id}/links/{document_id}` 带 expected_scope_revision/operation_key；`GET /api/v1/course-material-operations/{operation_key}` 查询本 owner 成功回执。以上 URL/DTO 和 DELETE 请求承载方式均需 A/B/C 确认；不提前注册。
- **读取投影：**B/C确认 snake_case HTTP DTO 到既有 camelCase 组件模型的转换；返回 scope_revision 和逐项资料状态。无权项隐藏标题/正文/定位；仅已核验索引参与检索。原文定位继续使用真实 Document/line，不把手写 evidence 字符串升级为正式 EvidenceRef。空列表、无命中、服务未接、读取失败分别呈现。
- **页面装配：**C消费认证客户端，保留 B 已完成的关联/解绑面板与 C 的只读列表/检索；账号、课程或 revision 改变清空结果，丢弃迟到响应。写操作未知时先查原键，不换键盲重试。离线及未装配时不回退样例。
- **本次边界：**先完成列表/检索和关联/解绑；停用/恢复、CM-007执行器及课程Task/时间能力分别沿CM-003/006/007推进，不一次扩展全部模块。

建议按“元数据与课程关系迁移/原件保护 → 认证路由及客户端 → C页面装配 → 同版本联验”交付。复用B现有实现需注明源SHA并保留B主责；不改D迁移或代写Task执行器。需要A转达并记录具体方案版本的确认；一般“开始开发”不代表这些公共协议已签认。

## 验证

本轮运行六个后端测试文件，**76 passed、5项既有弃用警告**，其中新增23项。使用真实知识库文本导入API、合成账户、临时原件与隔离SQLite；建索引元数据仅在知道刚建索引的测试夹具中注入。覆盖关联版本变化、字节/片段变化、缺原件/索引/元数据、解析未就绪、越权不读原件/元数据、异常释放SAVEPOINT和保留外层事务、零写入。命令与首次运行问题见 [C记录](records/C_notice_case.md)。

未执行B服务组合、正式HTTP、迁移、课程范围检索、前端/浏览器、真实账号或Android验收。公共方案需确认后才实施；本轮不能标CM-002/004整卡完成。
