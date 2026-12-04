# RF-015 / RF-017｜已保存候选的HTTP与核对页面

2026-12-04 更新，C；当前增量分支 `feat/RF-017-confirmation-recovery`，基于 #91 `1efcfa3`，组合 #89 `dac2d8b` 的已实现确认服务及正式 v23 注册。用户明确要求继续下一阶段开发，现已接入正式确认与回执恢复，随后授权提交推送至此新分支，最终状态以Git回执及C记录为准。下文原草稿切片为历史说明，最新行为见末节；联网生成仍未开放。

## 初始草稿切片入口及行为（历史：2026-12-03）

服务端新增独立`api/notice_candidate_sets.py`并在main注册，避免与RF-016的`api/notice_candidates.py`混用。全部接口使用现有认证owner和data/request_id封装；成功、鉴权失败、校验错误及不可预期失败均no-store，校验响应不回显输入或内部路径。

| 方法 | 路径 | 实际行为 |
|---|---|---|
| GET | `/api/v1/import-batches/{batch_id}/candidate-sets/latest` | 授权批次，未保存返回data:null；最新空集合仍返回真实版本；过期返回原结果及待核对原因，不退旧版、不调用模型 |
| GET | `/api/v1/notice-candidate-sets/{set_id}` | 授权读取历史集合，标明过期/被替代状态 |
| PUT | `/api/v1/notice-candidate-sets/{set_id}/candidates/{candidate_id}/decision` | 严格校验expected_decision_revision和decision；CAS保存草稿，动作沿用create_case/link_case/ignore，不生成Case/Task/Evidence |

集合显式返回id、batch_id、analysis_version、batch_revision、snapshot_sha256、created_at、persisted、review_required、review_reasons、candidates。候选项包含id、decision_revision、decision及confirmation。候选内容只投影kind、title、course_id、UNKNOWN资格、source_refs、quoted_sources、review_reasons、summary和references；references为对应原句、source_id、Document/line定位。不返回内部source_snapshot、owner、磁盘路径、来源元数据或整个内部分析对象。

`confirmation`是同owner/集合/候选的最小成功回执投影：`{action, case_id}`，没有已知回执返回null。读取与投影处于同一SAVEPOINT。v24表未安装时不造表，读取与草稿可独立工作；存在回执表时，保存服务在同一BEGIN IMMEDIATE锁内先查终态，create/link/ignore正式确认过的候选统一409 CANDIDATE_ALREADY_FINAL。数据库原有终态触发器继续保留。

错误包括401未登录、404不存在/越权/目标不可用、422草稿格式或来源引用无效、409版本/来源过期、决策CAS冲突或候选已终态。不可预期失败返回500 CANDIDATE_INTERNAL_ERROR及no-store，不回显底层错误。生成POST接口没有注册。

## 页面及状态

来源页新增“核对已保存候选”，进入`/imports/{batch_id}/review`；替换原工具占位页，旧单事项分析入口保持原行为。页面加载现有候选，查看已授权原句，编辑标题、选择引用和create/link/ignore，保存核对草稿。关联目标复用已有认证Case列表接口，按名称搜索、每次最多100项，仅提供draft/review/in_progress目标；不要求用户填写数据库ID，保存时服务端再次核owner。

- 未保存、最新零候选、过期、读取失败分别呈现；不自动生成或以样例替代。
- 同一候选重读时只保留实际改过的本地输入，未编辑的旧值采用服务器新草稿，避免覆盖其他端改动。
- 新分析更换候选ID时，旧的未保存输入单独保留展示，不套用到新候选。
- 冲突保留输入，阻止连续保存，要求明确重新读取核对。保存请求关闭自动鉴权重放；网络失败按结果未核实处理，不自动再发PUT。
- 账户/批次变化或卸载清空内存输入，丢弃旧请求和保存结果；同上下文迟到读取、目标搜索竞态也隔离。
- 正式终态禁用草稿编辑；有已确认Case时可跳转原事项办理页。未终态候选本页只保存草稿，不提供正式执行按钮。

## 验证及复现

后端使用真实认证、合成来源和隔离SQLite；阶段性七文件回归115项通过，最终接口文件17项通过；与RF-016独立组合八文件128项通过，不相加作为独立总数。前端53文件449项通过（本轮30项），类型检查与生产构建通过。OpenAPI精确移除本轮三路径及DecisionInput/_Decision后与旧指纹`57fdbabc46aa98c2bac5380aab0ce2b9798c4451abea73fdc9ba0d7230e99546`一致；按用户确认的接口增量更新为`bc946d04028864b18f27e4b0af98783b9d0396abf9945dacdbda79e8c69376ba`，不掩盖旧接口变更。

浏览器脚本[scripts/test-candidate-review-browser.cjs](../../scripts/test-candidate-review-browser.cjs)在真实应用路由、组件、账号store和HTTP客户端上拦截合成HTTP响应，覆盖刷新恢复、保存冲突、空/未保存、正式ignore及320/390/1280px。不是实际部署账户或后端到浏览器端到端验收。运行：

```powershell
npm.cmd --prefix mobile run dev -- --host 127.0.0.1 --port 5201 --strictPort
# 另一个终端，PLAYWRIGHT_MODULE指向本机已有Playwright模块，或环境可直接require
node scripts/test-candidate-review-browser.cjs
```

输出`.runtime/candidate-review-browser/results.json`及三个合成截图，未提交个人资料。RF-016组合探针源码见[探针](records/evidence/C_20261203/test_rf015_http_rf016_probe.py)：在独立工作区装配RF-016 `5956f26`、本轮storage/API及路由注册后，复制到server/tests显式运行；验证真实确认服务产生的回执可被新GET读取且PUT拒绝修改，不作为main默认用例。

## 依赖与限制

内部恢复`2f8f5ec`应先合入或作为本分支比较基线；本切片不要求RF-016先合入。RF-016另行合入时保留两份路由注册，并重新核对合并后的完整OpenAPI指纹，不能直接选一侧旧摘要。

没有新迁移、账本/预算、联网生成、课程执行器或Android改动。普通新导入尚没有公开的多候选生成保存入口，页面无已保存候选时如实为空。正式确认按钮与结果未知回执恢复交互仍需后续切片及确认迁移就绪；本次不把RF-017整卡或通知到办理全链标完成。v23/v24编号不变，无APK、真实模型或生产旧库升级验收。具体命令、失败及证据见[C记录](records/C_notice_case.md)。

## 正式确认与回执恢复（2026-12-04，更新上述阶段边界）

页面现在消费既有 `POST /api/v1/notice-candidate-sets/{set_id}/candidates/{candidate_id}/confirm` 和 `GET /api/v1/notice-candidate-confirmations/{operation_key}`，不新增接口或DTO。先保存核对草稿，当前输入必须与已保存决策一致，并逐项明确同意，才能 create_case/link_case/ignore。草稿或保存版本变化会清除同意。关联已有事项时，先读取该目标原 Review 接口的当前 revision；明确无 Review 使用0，读取失败不发送确认。取消或未同意零发送。成功后草稿禁改，可打开事项继续核对日期与行动，事项确认本身不创建Task。

POST前，将精确请求保存在当前标签页 sessionStorage，按 owner/批次隔离；只含操作键、集合/候选ID、预期版本/hash、动作、目标及来源引用，不存原文、标题、模型结果或凭据。存储不可用或记录损坏时不发新确认。恢复记录最多20项，不自动覆盖未核实请求；离开页面保留，刷新重开可读。当前页面退出/换账户时清除原账户恢复记录并丢弃迟到结果；卸载清内存、保留原账户待核实请求。仅支持当前浏览器标签页的刷新/重开，不承诺关闭标签页后保留，也不跨设备同步。

传输失败、非法成功响应、未知HTTP错误及操作键冲突均保持结果未知，锁定对应候选的草稿和新确认，其他候选可继续。用户可查询原回执，或手动按原键及原请求重试；POST禁用自动鉴权重放，不自动换键、重试或更新目标版本。回执404仅表示暂未查到成功，不视作失败。仅服务端明确的零写入业务拒绝会解除该请求，要求重新读取核对。回执严格核 operation/set/candidate、分析及决策版本、动作、目标和依据映射；来源或新分析变化不阻止查询旧成功回执，也不将其套用到新候选。

本工作区组合两条路由注册，8个前置代码/测试文件与 #89 `dac2d8b` 完全一致，沿用其Demo清理和v23注册；没有第二套确认服务或迁移。修正 #91 三项测试的手动建表前提，改为默认 v23 初始化并经真实确认HTTP产生终态。OpenAPI双向剔除各自增量后分别精确匹配 #91 和 #89 原摘要，完整组合指纹为 `d1b0b2c132de7c6ca05eeb0d3961c534f95c9cc9f2a850705cf3b55d2f0be0dd`，没有改变旧接口。

最终前端 **54文件475项通过**（本轮确认/恢复26项），类型检查及生产Web构建通过；后端确认/恢复/存储/升级/Review/Demo九文件 **138 passed**，包括3项新公共HTTP集成测试。契约和真实HTTP启动检查通过。浏览器脚本 [test-candidate-confirmation-browser.cjs](../../scripts/test-candidate-confirmation-browser.cjs) 使用实际Vue路由/账号store/HTTP客户端及合成响应，320/390/1280px通过，覆盖响应丢失后刷新、查询404、原键原请求重试、ignore/link、退出及无横向溢出；查看390px截图。它不是实际后端到浏览器的端到端验收。

复现：按根README启动后端，前端运行 `npm.cmd --prefix mobile run dev -- --host 127.0.0.1 --port 5207 --strictPort`；仅执行浏览器合成验证时，配置本机已有 `PLAYWRIGHT_MODULE` 并运行 `node scripts/test-candidate-confirmation-browser.cjs`。输出 `.runtime/candidate-confirmation-browser/results.json` 和合成截图。前后端定向命令及失败记录见[C记录](records/C_notice_case.md)。

合入前置为 #90/#91 和 #89（含正式v23注册），编号安排同步 #92；未代合并任何PR。现增量不开放联网生成保存、课程多目标执行、RF-018重复建议或批量确认，不代表从普通新导入到多事项办理的完整链路已验收。未运行真实模型、真实用户旧库或Android，无APK；当前改动仅本地保存。
