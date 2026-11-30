# RF-014 多事项生成适配与正式预览接入范围

日期：2026-11-29；负责人 C；分支 `feat/RF-014-model-preview-adapter`。本文区分已实现的内部适配与待用户协调的公共接入，不代表团队已确认接口。

## 本轮可运行内容

[生成适配模块](../../server/app/services/notice_candidate_generation.py) 的 `generate_candidate_preview` 已串联上一轮内部协调服务。调用方绑定认证 owner、batch 和 expected revision 的快照 reader，提供所选 source_ids、明确 consent 及内部 JSON completion 回调。模块不读取密钥、不联网、不注册 API 或页面，不创建正式候选、Case、Evidence 或 Task。

1. 在任何来源读取前检查 `consent is True`。来源读取和最终重核仍由既有协调服务负责，生成期间不持有其 SQLite 读事务。
2. 普通 Document 按真实行建立本次局部别名；旧文本按整块建立别名，不伪造 Document／行。模型只收到局部别名和经既有 Privacy Guard 处理的文字，不收到 owner、batch、source、Document、行身份、hash、文件名或原件路径。
3. 第一次响应只划分事项并引用别名／原句；服务端回填真实来源。每个候选仅用自己的已校验短引生成 `AIAnalysis` 形状内容，复用已有规则、材料、行动及日期校验。候选标题不作为第二阶段指令或依据转发。
4. 文档按同一来源的有序原始行以换行符拼接完整正文，统一运行 Privacy Guard，再将原始 Unicode 码点遮盖区间映射回各行；跨行命中的每个相交行片段均遮盖，普通行保留原别名和行引用。区间无法可靠映射或 Privacy Guard 提示 unsupported_types 时，在生成回调前停止并要求隐私核对。别名对应的短引须在脱敏输入和原始授权行中都存在；脱敏占位不能当作原文引用，不尝试恢复被遮盖内容。第二阶段再次扫描短引，发现需脱敏即拒绝发送。
5. 每个请求的 system＋user 总长度最多80000字符，返回字符串最多120000字符，输入最多400块；超限报错，不默默截断。默认最多6次 completion（1次事项划分＋最多5项内容），服务端可信调用方可在1～21之间配置。划分后的候选数量超过剩余次数时，在任何内容调用前拒绝整次结果。无自动重试、无持久计费回执或全局预算。
6. 模型必须标记是否需要课程上下文；标记需要时整体提示能力待接入，不执行课程建议。该标记仍依赖模型，不能证明未标记结果在语义上确属普通事务；所有结果保留用户核对与 UNKNOWN。

### 明确限制

正则脱敏不是完整匿名化保证；尚无脱敏字段选择 UI 和新型隐私识别。输入划分与完整语义效果待真实模型验证。默认次数上限可能拒绝超过5项的输入，不会截取前5项冒充完整结果。completion 由调用方提供，未来真实传输必须独立限制超时、输出token、响应字节和底层尝试次数，不能把本模块的函数调用次数误称实际HTTP次数或费用上限。当前没有生产入口调用此模块，RF-014整卡未完成。

## 后续公共接入方案（待用户协调确认）

本地 AGENTS.md 第3.4条要求：涉及“数据库结构、共享接口、公共 AI 服务、共用文件或 Android 配置的修改”，须说明必要性、影响、相关成员及接口方案后实施。用户已负责协调，本轮不重复等待每位成员单独答复；也不将通用开工指令记为公共协议签认。以下为可直接回核的具体范围。

### 1. 公共 Provider 增量

- C 在 `server/app/ai.py` 的现有 `OpenAICompatibleProvider` 增加受限 JSON completion 能力，复用当前 base_url、api_key、model_id、TLS和配置；不新建第二套凭据，不改变旧 `analyze` 的协议。
- 拟议入口：`complete_json(system: str, user: str, *, timeout_seconds: float, max_output_tokens: int) -> str`。使用同一配置的 `/chat/completions`，单次HTTP尝试，不隐藏重试；校验 finish_reason，截断不作为完整JSON，返回前限制响应大小。DisabledProvider 明确不可用。
- 新接入层传递剩余总时限，最多60秒，单次不超过现有Provider timeout；输出token使用现有受限配置。HTTP／解析异常映射固定安全错误，不返回提示词、密钥、URL或响应原文。
- B 核公共复用；A/B 协调公共AI及资源策略；D核课程／日期不直接生成Task的边界。不提前改RF-009/010表或扩大到B的消费者。

### 2. 无业务持久化预览 API

- 拟议新增 `POST /api/v1/import-batches/{batch_id}/candidate-previews`，独立 `server/app/api/notice_candidates.py` 装配；`main.py` 仅挂载新router。旧 `/analyze`、导入及Review流程保持原协议。
- 输入：`{"expected_revision":3,"source_ids":["synthetic-source"],"consent":true}`；禁止未知字段，owner来自现有Bearer鉴权，不接受客户端snapshot、hash、模型凭据或正式Evidence。示例ID为合成占位。
- 输出沿现有 `data/request_id` 包络，包含batch/revision、候选及逐项content／dates／来源／review_reasons、`persisted:false`。不暴露内部 `_source_texts`、原始模型输出或脱敏前全文；预览id不能用于确认、查询持久候选或写Case。
- 成功／错误均 `Cache-Control: no-store`。401沿现有鉴权；不存在／跨owner 404；stale 409；选择／同意／隐私／输入超限422；本次调用上限429；非法输出502；未配置503；超时504。错误仅固定code和安全文案。
- 首阶段拟仅供受控开发联调，通过显式服务端开关启用，默认关闭；生产环境保持关闭，直到RF-009/010实际计费回执、去重／预算策略明确。开关不替代鉴权，单次上限不宣称相同请求仅计费一次。
- API测试覆盖认证、owner、revision、输入校验、no-store、失效来源、超时、非法输出、空结果、调用数和数据库零写入。OpenAPI拟新增一个路径；基线变更须随公共方案审查，不能为测试通过自动重写旧指纹。

### 3. 页面消费增量

- 在现有 `mobile/src/features/imports/ImportSourcesView.vue` 增加与旧分析分开的“预览多个事项”入口，用户选来源并确认本次模型处理后请求新API；新增本模块服务和结果组件，不将预览结果写入原单Case store。
- 展示事项、材料／动作／日期建议、原句和待核对原因；所有结果明确仅预览。提供取消／返回及主动重试；页面取消丢弃结果，不宣称远端请求或费用已撤销。来源选择、版本或身份变化使旧结果失效。
- 无新建／关联Case按钮，RF-015/016可用后再接正式确认。课程建议明确待接入，不把样例回执传给B/D执行器。
- 移动端测试、生产构建、手机／桌面交互另验；本轮没有完成这些内容。

### 后续依赖和合并顺序

上一轮协调服务 `c3135d4` 尚未在本次fetch得到的main `73755e0`，当前分支已用等价cherry-pick `0a96b98`纳入，保留主线课程修复。评审时先合协调切片，或明确当前分支含此前置。公共Provider/API/页面范围获得用户转达的协调结果后实施；真实模型效果测试待用户统一API环境，不提前索取密钥。候选持久化、确认事务及D共享迁移另按RF-015/016协调，本提案不新定表或变更迁移顺序。

## 实际验证

新增38项测试，包含合成模型响应、逐行引用、脱敏、限额、跨候选隔离、空结果、失败及旧文本，以及真实API上传合成TXT后绑定owner快照→生成→校验→数据库dump不变的内部链。最终194项相关回归通过；具体命令、失败修正及检查结果见 [C工作记录](records/C_notice_case.md)。这不是实际模型或正式预览HTTP测试。
