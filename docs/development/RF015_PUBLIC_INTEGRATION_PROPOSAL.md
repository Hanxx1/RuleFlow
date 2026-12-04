# RF-015 正式候选接入｜当前决策与原提案归档

**2026-12-03 后续确认及实现更新：**用户已转达队友明确同意本文件三个GET/GET/PUT恢复和草稿接口及RF-017页面，联网生成暂不开放，正式终态禁止修改草稿。下文“待确认”保留原提案快照，不再作为这三个接口的开工阻塞。本分支已实施对应接口和核对页，实际DTO、验证及未完成范围见[接入说明](RF015_RF017_SAVED_REVIEW.md)。v23/v24仍保持原编号，未注册或交换。

2026-12-04 当前决策：已同步 main `fcbd7ca`，#92 已合入。RF-016 正式确认映射/回执使用 v23，#89 `dac2d8b` 已注册且依赖 v21/v22；AI 操作账本使用 v24，不重做 v23。用户已转达三条候选恢复/草稿接口及 RF-017 页面的确认，#91 已实现并完成主体评审，目前按增量意见修复；联网生成 POST 仍待账本与受信预算接入，不开放。后续按 #90、#89、#91、#93 依赖收口，保留各路由及组合 OpenAPI。

以下为 2026-12-03、main `d2ba5ec` 时的原始提案及验收历史。“建议/待确认/未实现”描述该时点，不覆盖上方当前决策；原文件不是独立签认入口。
## 建议先确认的最小切片

复用已合入的 v21 和 `notice_candidate_storage.py`，开放候选保存、恢复及人工决策草稿，衔接独立RF-016切片。只保存候选不生成正式 Case/Task/Evidence；ignore 草稿也不是终态。保留旧 analyze、Review、批次 case_id/result_json。不接受客户端提交临时 preview_id 或模型结果作为落库内容，保存入口由服务端重新生成并原子发布。

## 公共接口原提案（历史）

统一前缀 `/api/v1`，Bearer 会话给 owner，拒绝客户端 owner、快照、模型配置及额外字段；成功沿用 data/request_id，成功及错误 no-store。建议本轮先开放读恢复与决策，联网生成待 AI 操作键/预算能力具备后启用；不得以本轮内部服务或临时限次替代持久账本。

| 方法和路径 | 输入 | 结果及限制 |
|---|---|---|
| POST `/import-batches/{batch_id}/candidate-sets` | expected_revision、source_ids、consent、operation_key | 服务端按授权来源调用模型并发布整组新 analysis_version；需明确 AI 账本持久键与候选发布的结果衔接；尚不具备时保持禁用 |
| GET `/import-batches/{batch_id}/candidate-sets/latest` | batch_id | 建议有权且未保存返回 data:null；不存在/越权统一404。恢复最新版本，即使过期也返回并提示待重核，不回退到旧版本，不重新调用模型 |
| GET `/notice-candidate-sets/{set_id}` | set_id | 读取历史集合，返回其版本及当前 review_required/review_reasons；历史只读与最新可改状态区别呈现 |
| PUT `/notice-candidate-sets/{set_id}/candidates/{candidate_id}/decision` | expected_decision_revision、decision | CAS写人工核对草稿，返回candidate_id、decision_revision、decision；不是RF-016执行 |

`decision` 沿用现有内部结构：action=create_case/link_case/ignore、title、source_refs、可选 target_case_id。非ignore必须选择本候选原有引用；ignore引用为空；link_case必须是同owner已有Case。保存时重核最新版/批次/实际来源。版本冲突不静默覆盖；不能依据这个草稿声称目标Review已获确认。

集合响应建议显式投影：id、batch_id、analysis_version、batch_revision、snapshot_sha256、created_at、persisted:true、review_required、review_reasons、candidates。每项包含id、candidate、decision_revision、decision。candidate最小消费字段及证据展示投影需C/B复核；**不直接序列化完整内部 source_snapshot**，应排除owner、磁盘路径、内部源元数据。供展示的已授权原句、Document/line定位需明确只返回对应所选来源，继续遵循原件读取权限。

## 错误建议

- 401：未登录；404：资源不存在或越权，隐藏他人私有详情。
- 409：批次/集合/来源过期、决策CAS冲突、操作键异内容冲突，保留用户输入后提示重读。
- 422：字段、引用、选择或同意无效；不回显原始敏感输入。
- 503：能力未开放、模型未配置或必要账本能力未装配；不返回Demo。
- 502/504及限流：沿#81安全错误模式，对齐模型非法结果、超时和预算/调用限制；最终码值由A/C核定。
- read latest的data:null、零候选集合、来源过期、网络无法核验必须分别呈现。过期历史不是“无事项”。

## A/B/D 需要回复的具体事项

1. **A协调、B/D核消费者**：认可上述本轮范围及URL/DTO/错误？能否先交读恢复与草稿，生成入口暂不启用？保留#81非持久预览用途，页面不得把预览当已存储。
2. **A确定AI边界，C实施消费者，B核复用**：公开生成是否继续只限development/dev/test/integration且显式开关？RF-009持久operation_key、RF-010受信预算配置由谁、在哪个提交提供？模型成功而候选发布失败/进程崩溃时，结果指针、状态查询和恢复策略是什么？应避免重新付费调用和重复发布，不可仅套一层随机键。
3. **已由 #92 确定的迁移安排**：RF-016 正式 v23 依赖 v21/v22，#89 已注册；AI账本为 v24，按运行器连续顺序接入。RF-015 本轮无新迁移。
4. **B核旧消费者、C/D核依据**：新source_ref不直接当Evidence；RF-016再按Case映射真实Evidence和Review。候选保存、课程归属及ignore草稿不绕过行动门禁。
5. **A安排顺序**：#81修复1e70398待复审；#75已合入，RF-016 #89和B #87各按其范围评审。CM-004的HTTP/索引元数据/关系/原件保护另切片，不混入本轮候选存储。本次未重新核实CI结果。

RF-016的单候选create/link/ignore终态、owner/operation_key回执查询、目标Review版本及可关联Case状态已在独立已确认切片实现，本轮不重复实现或改其契约；正式 v23 已在 #89 注册，AI账本按 v24 原方案独立推进。

## 验收边界

隔离账户的实际HTTP/SQLite验证刷新恢复、未保存/零候选/过期分别展示、CAS冲突、越权隐藏、取消零正式资源写入；生成测试需证明模型异常不发布半组、成功重试不重复付费/发布、未知状态不自动换键。课程执行和真机另验，不以合成模型或静态UI宣称正式全链通过。

## 本轮独立进展

C 已实现内部 `read_latest_candidate_set`：单读视图内授权批次、选择最新版本、恢复决策与来源状态，不调用模型、不写库。首次两文件51项通过为历史结果；最新主线存储/启动/v22三文件 **61 passed，5项既有警告**，含12项latest恢复用例（含参数化）。独立叠加RF-016 `5956f26`的六文件回归 **110 passed**，另有恢复到确认/忽略/回执复放探针1项通过；具体命令与装配说明见C记录。此结果不等于上述公开协议获批或页面接入完成。分支 `feat/RF-015-latest-candidate-recovery`，本地未提交；待用户转达确认后实施相应公共切片。
