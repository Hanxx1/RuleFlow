# 有绪 CampusWeave｜RF-014 内部预览调用层

日期：2026-11-29；2026-11-30 基线整理；C；分支 `feat/RF-014-preview-service`；当前合入基线 `f1248a3`（原开发基线 `73755e0`）。

用户明确选择“尚未确认，先做模块内部实现”。本切片补齐正式识别入口未来可复用的内部调用层，没有实施待 A 协调的公共 Provider、API 或导入页接入。下面的函数参数、错误代码及 review 数据均为模块内部模型，不是已经批准的公共契约。

## 实际实现

新增 [notice_candidate_service.py](../../server/app/services/notice_candidate_service.py) 的 `preview_notice_candidates`：

- 由可信宿主传入认证账户、批次、预期版本、原件根目录和连接作用域；不接受模型提供的身份或快照。consent、上下文、所选来源、限时和调用次数在读取前校验。
- 每次在短连接作用域内调用既有 `read_source_snapshot`，退出作用域后才生成；若调用方提供正在外层事务中的连接则拒绝，不替调用方提交或回滚。结束前沿用协调模块重读完整来源快照，过期或关系失效则无结果返回。
- 注入 `complete(request, timeout_seconds)`，传递总剩余时限与单次时限的较小值。默认总计 60 秒、单次 25 秒，均只能在大于 0 且不超过 60 秒的范围配置；单次调用次数仍复用生成模块默认 6 次、上限 21 次。空结果仍重核来源，任一步失败不返回部分候选，无自动重试。
- 输出冻结的 `NoticeCandidateReview`，内部保存 JSON 快照，`review_data()` 每次返回独立副本。逐字段投影候选、原句引用、内容引用别名到来源序号的映射、分析、日期及待核对原因，资格保持 UNKNOWN，标记 `persisted:false`。不自动序列化私有全文、账户、原件路径、文件名、已有 Case 或连接对象。
- 受控的模型不可用、非法输出和超时转换为固定内部错误；不在错误文案中传递提示词、密钥、响应原文或任意异常详情。意外编程异常不在此吞掉，未来公共入口仍须按批准方案安全处理。

连接作用域与 completion 是可信内部依赖。此函数不建立服务、不读取模型环境变量或凭据、不联网，不注册路由，不写候选、Case、Evidence、Task、草稿或计费记录。内部 `local_ref` 是为复用分析校验生成的临时别名，**不是可用于执行的正式 EvidenceRef**。

## 复用依赖与集成边界

原开发阶段从 `73755e0` 创建并复用适配分支 `795e11b`。2026-11-30 按 #60 评审要求合入最新 main `f1248a3`，以下四个前置文件均采用 main 已合入 #58/#59 的修复版，与该主线逐文件一致，不再保留旧版副本：

- `server/app/services/notice_candidate_preview.py`
- `server/app/services/notice_candidate_generation.py`
- `server/tests/test_notice_candidate_preview.py`
- `server/tests/test_notice_candidate_generation.py`

保留 #58 的内容回调白名单元数据隔离及 #59 的跨行整体隐私检测、按原始偏移映射脱敏与安全输出错误处理；没有恢复逐行扫描或向内容回调传递完整候选对象。本次新增逻辑仅在 service 与其定向测试，前置模块不重复计功。已合入的公共 Provider 虽具备 `complete_json`，本切片仍只注入 completion，不实施正式 Provider 接入或将内部请求模型升级为公共契约。

真实公共入口将来仍需：验证 Bearer 身份、默认关闭的开发联调开关、输入及输出 DTO、错误状态及 no-store、Provider 传输与资源策略、前端选择与授权、取消和身份变化的结果丢弃，并按既有规则审查 OpenAPI 增量。RF-015 存储和 RF-016 确认事务另行协调，不以内部预览 ID 创建正式业务对象。课程上下文仍未接入。

## 验证与使用限制

[33 项新增测试](../../server/tests/test_notice_candidate_service.py) 使用真实来源读取与隔离 SQLite、合成上传及注入模型，验证读取前同意、上下文/限额校验、owner/stale、连接作用域释放、外层事务拒绝、逐次剩余限时、晚到结果丢弃、安全错误、未选来源隔离、后续候选失败零写入、来源变更、空结果和输出副本隔离。它们不是正式多事项 HTTP 或真实模型效果测试。

与生成、协调、结构/内容、AI、日期/动作及来源相关测试共 **264 passed，5 项既有弃用警告**。OpenAPI 仍匹配接受基线；本轮未运行完整后端、前端构建、真实模型、Office 或 Android。具体命令、首次运行问题与结果见 [C 工作记录](records/C_notice_case.md)。

2026-11-30 合入 main 后按本轮要求仅复跑 `test_notice_candidate_service.py`、`test_notice_candidate_preview.py`、`test_notice_candidate_generation.py`：**107 passed，5 项既有弃用警告**。服务层仍保留 `d203e07` 的单次调用截止检查及晚到结果拒绝回归。完整后端、正式 Provider/API/持久化及真实模型不在本次复测范围。

**限时是协作式约束，不是强制中断。**内部层传递剩余时限并拒绝晚到结果，无法强制终止同步回调、撤销已发远端请求或费用；未来传输仍须自己限制实际 HTTP 尝试、超时、token 和响应字节。数据库读取和文件探测也不能被本层硬中断。单次调用计数不是全局预算、去重或持久计费回执；RF-009/010 尚未完成。

最终来源重核不授权未来写入，返回后来源仍可变化；正式确认前须再次核验。正则 Privacy Guard 和结构校验也不能保证完整匿名化或语义正确，所有结果继续需要用户核对。RF-014 整卡与课程真实执行尚未完成；无 APK。
