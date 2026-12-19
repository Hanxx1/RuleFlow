# C02 v1.0 工程实施与验收证据

2026-12-07，成员 C。实施交付时状态：本地实现与工程自测完成，部分验收条件受阻，待 GPT 独立评审及 A 最终确认。用户随后明确授权提交并推送；本次仅提交本分支，不创建 PR、合并或发布，最终提交与推送状态以 Git 回执为准。

## 版本与环境

- 实施核验时基线及 HEAD：`6ea069155c1f4d61a9cb31a052c90f5684476c74`；分支 `feat/C02-notice-import-ux`；本文测试证据采集于提交前工作区；后续提交仅补记交付状态，源码与已测试快照一致。实施前核验见 [PREFLIGHT](PREFLIGHT.md)。
- 前端来自本分支 Vite，`http://127.0.0.1:5173`，API 基址通过进程环境指向隔离真实 FastAPI `http://127.0.0.1:8197`。后端源码同一工作区，独立默认数据库，未复制原账户资料；真实注册、开发验证及登录两个合成账户。
- `health`: real / v2 / local-text-only / AI configured=false。未开启 Demo 或预览开关，未配置 Provider，未修改后端/CORS/安全规则。页面分析成功仅证明本地分析，不代表模型调用成功。
- Node 24.20.0、npm 11.19.0、Python 3.13.5。现有 mobile lockfile/依赖复用；Python 缺失的已声明依赖仅装入仓库外任务目录，未改 requirements/系统环境。此环境不是 README 已验证的 Python 3.11 锁定环境。
- 独立服务最初启动受全局同名 `app` 包和缺依赖影响，已用项目路径命名空间加载实际 app 并补齐依赖。早期新前端端口对旧8000服务的浏览器登录失败，未改旧服务配置；该诊断阶段经真实注册/验证新建了两份专用合成账户，仍保留在原8000本地服务，未删除已有账户/资料。最终验收主证据全部使用本工作区隔离8197和默认允许的5173。原服务的两份合成账户若需清理，须另行确认删除。

## P01—P04 与最终文件

所有源码文件位于 `mobile/src/features/imports/`，公共组件/Store/API定义未修改。

| 文件/符号 | 实际实现 | 冻结决策 / 验证 |
|---|---|---|
| `ImportView.vue`，sources/blockedReason/focus/confirmLeave/persistSources | 三入口、有效清单、无效输入跨入口反馈、隐私折叠、授权失效、上下文返回、串行保存和逐段确认、未知查询与禁重发 | P01/P04；D01–D04/D09、R01-F01/R04-F01/F02；T01–T07/T16–T19 |
| `ImportSourceList.vue` | 可编辑草稿行、可读状态/元信息、来源级恢复建议/错误码、只读复用；修复继承删除按钮34px宽导致编辑文字窄折行；提示字号提升为12px | P01/P02/P03；D02/D05/D06/D09；T03/T08–T14/T17 |
| `ImportSourcesView.vue`，withBatch/remove/analyze | 总数/可分析/异常摘要；确认删除及失败保留；空/全失败补充为主；更多处理默认折叠；未知写入先GET并锁定重发；来源写入与预览互斥 | P02/P04；D05/D06/D08/D09、R02-F01/F02；T08–T11/T15/T18/T19 |
| `ImportProgressView.vue`，refresh/stateLabel | 真实终态+case_id双条件；缺ID结果待确认；部分成功独立警告；来源结果只读，读取失败为状态未知，刷新只GET | P03；D07、R03-F01；T12–T14/T19/T23 |
| `CandidatePreviewPanel.vue` | 原模块在details内保持挂载；独立授权/独立费用提示；已知未开放警告；超时本页禁止重发；内容/账户/版本变化清空 | P02；D08、R02-F02/D09；T15/T18/T19/T24 |
| `c02Presentation.ts` | 仅C02有效URL、既有文件约束、来源展示/错误码映射、真实事项结果标题 | D02/D06/D07；T06/T09/T19/T21 |
| `ImportView.test.ts`、`ImportSourcesView.test.ts`、`c02Presentation.test.ts` | 新增11项定向U证据：有效来源、授权、文件约束、部分保存、未知写入查询、删除取消/失败、重复提交、迟到旧账户响应、缺事项ID、错误脱敏 | T03–T08/T18/T19；U不替代真实业务 |
| `CandidatePreviewPanel.test.ts` | 适配新增busy事件；增加超时禁重试断言；保留原账户/版本变化断言 | T15/T18/T19 |
| 本目录三份冻结文档、PREFLIGHT、本报告；C唯一开发记录 | 保留原冻结依据，记录真实核验/测试/限制；不替代最终验收 | 全部D/F/T |

没有改 C01、C01-D06、C03生成存储/正式确认、C04–C07、B/D模块、公共导航/认证/样式、draftStore/batchStore、隐私算法、后端、Provider/开关、迁移或 Android。原填表和已保存候选入口仅在更多处理方式中保留，未接通新业务。

## 工程测试（实际执行）

| 命令/检查 | 实际结果 | 证据 |
|---|---|---|
| `npm --prefix mobile test -- --reporter=dot` | 69文件、628测试通过，退出0；保留Vue生命周期/Router测试挂载警告 | mobile-tests.log |
| `npm --prefix mobile run build` | vue-tsc及Vite生产构建通过，退出0；保留既有CJS/chunk大小警告 | web-build.log |
| C02四个定向测试文件 | 4文件14项通过；不是DOM挂载的路由守卫证明，守卫另以浏览器实测 | c02-focused-tests.log |
| `pytest` 通知恢复、来源交接两文件 | 16通过，6警告，退出0；项目命名空间包装只解决全局包冲突 | backend-focused-tests.log |
| `git diff --check`、check-docs、check-paths、check-demo | 通过；真实结果以最终check日志为准 | checks.log |

新增测试首轮曾因SSR不保留watcher、缺测试emit以及异步等待时点失败，修正测试运行上下文后通过，没有删除断言或跳过失败。实际页面复核修正了file-picker公共display规则覆盖v-show，以及来源编辑按钮继承圆形删除按钮尺寸的局部样式冲突。没有为测试制造服务器延时、业务状态或假候选。

仓库未提供lint/E2E脚本，未杜撰命令。真实浏览器操作是独立R/V证据。未执行全量后端测试或Android构建/真机验收；未生成APK。

## T01—T24 矩阵

PASS表示下述已明确范围的自测证据满足，绝非GPT/A最终验收。R=真实页面/API，U=模拟/单元，S=源码，V=截图；条件子项受阻不被合并成全功能通过。

| ID | 状态 | 实际输入/操作、结果与证据 |
|---|---|---|
| T01 | PASS | 真实访客空页，三入口、帮助/分享/登录限制，无来源不能保存；T01-final-guest-empty 首屏/全页，R+V |
| T02 | PASS | A账户空页，选填标题、授权未勾、按钮禁用及原因，普通文档流；T02-final-account-empty，R+V |
| T03 | PASS | 真实输入1项、修改仍1项、手动清空0项、移除取消保留/确认清空；T03-real-input-results.json、T03-remove-cancel，R+S；编辑不触发保存/分析 |
| T04 | PASS（文字/链接） | 真实跨入口内容保留、计数及原项编辑；T06/T17图、R+U；文件切换后的对象验证受T21阻塞，不声称已验 |
| T05 | PASS | 真实风险始终可见、折叠/切换保持授权、改标题撤销；T05-final-privacy-risk、T05-real-consent.json，R+U+S+V |
| T06 | PASS | 正文+bad URL跨入口错误可见、链接0项、按钮禁用；清除链接后授权可保存；T06-final-invalid-url、T07，R+V |
| T07 | PASS（已支持链路） | 页面真实创建/保存→正确批次draft，无自动分析；正常/补充两链。访客自动恢复按现有隔离不支持，已预告文字自留/文件重选；条件缺口见下文，R+S |
| T08 | PASS | 本轮专用来源：取消保留，用户逐次确认后删除，真实回读末项0、批次仍在；失败分支U保留来源并只查询；T08-delete-cancelled/T08-final-empty-batch、real-api-readback.json，R+U+S |
| T09 | PASS | 两个.invalid链接真实返回url_dns_failed，可读原因、代码详情及来源警告语义；T09-T10-final-failed-sources/T14，R+V |
| T10 | PASS | 全失败可分析0，补充主操作、结束查看失败原因次操作，未显示成功；早期T09-T10-dns-all-failed含结束按钮，最终T09-T10-final-failed-sources为已结束后恢复态，R+S+V |
| T11 | PASS | 真实同批次补充文字，失败URL保留，原ID一致；取消补充回原空批次未写入；T11-final-supplement/T11-final-recovered-sources、T16，R+V |
| T12 | PASS | 正常真实生成并打开case；模式local-text-only；T12-final-generated/T12-final-case-opened、真实API回读200，R+V |
| T13 | PASS | DNS失败→补正文→部分分析→真实事项；独立警告可能不完整，失败链接保留；T13-final-partial-generated/T13-final-case-opened，R+V |
| T14 | PASS | 真实全部失败终态无成功入口，补充/管理可达；T14-final-analysis-failed，R+V |
| T15 | PASS（关闭环境） | 原默认不选、独立授权/费用、最多20规则；真实未开放响应；折叠再展开保留；账户/来源变更U失效；T15-final-preview-disabled、原面板和预览测试，R+S+U+V |
| T16 | PASS | 首次与补充编辑器离开确认；取消保留、确认清本地并回原入口/批次；真实浏览器back同样触发；T16-leave-cancel-preserves/T16-supplement-browser-back-cancel及操作记录，R+V |
| T17 | BLOCKED（部分已验） | 320/360/375/390/430长标题/通知/URL/授权无横向溢出；T17-final宽度指标及截图。长文件名真实选择受T21阻塞，不用文字冒充 |
| T18 | PASS（本轮范围） | A退出后清空，B空编辑器无A内容；真实B读A两个批次404；U验证旧账户迟到响应不覆盖及不续发。real-api-readback.json、T18-logout-cleared、Store/页面测试。未验证Android共享队列专项 |
| T19 | BLOCKED（客户端已验） | U验证逐段确认/部分失败保留、重复锁、旧响应、缺ID、未知查询、无预览重试；R真实正常/部分成功。真实网络超时、创建回执丢失及完整协议恢复未取得；当前接口无对应查询/幂等，不能宣称全覆盖 |
| T20 | BLOCKED | 浏览器返回已R验证；无Android真机，软键盘/系统返回/安全区设备结果未执行 |
| T21 | BLOCKED | 用户明确授权后，实际TXT/PNG chooser.setFiles被浏览器上传门禁拒绝；未上传，未转用接口/其他浏览器绕过；仅保留真实入口及U格式/数量/大小约束 |
| T22 | BLOCKED（正文成功） | 真实example.com公开示例HTML已解析为ready，T22-public-example-read；它不含附件，合成附件候选/获取闭环缺条件；单来源重试API不存在，未新增 |
| T23 | BLOCKED | 当前真实同步分析只捕获终态，未自然观察queued/processing；S/U状态映射不替代R/V，未用Demo延时或人为延迟采图 |
| T24 | BLOCKED | 真实关闭响应已验证；未配置Provider/合法开关，成功模型预览及其失败/重试闭环待A协调，不伪造候选 |

没有将强制关闭、重启、Web截图、单元测试或本地分析当作正式模型/真机/发布验收。

## 业务闭环与外置证据

外置包名：`C02-v1.0-implementation-evidence.zip`。包含实际截图、匿名页面/批次索引、真实API回读、命令日志、源码快照及SHA256清单；不含数据库、凭据、token、.env或真实个人资料。截图为合成数据。

主要链：文字→真实批次→主动分析→真实Case；invalid URL→失败→同批次补正文→部分成功→真实Case；删除取消→逐次授权删除→空批次恢复；A退出→B登录空白→真实API跨owner拒绝。页面进入Case仅验证衔接，没有修改/代验C04。

图名含final者为收尾采集优先证据；较早操作图用于保留删除/取消等已实际发生的状态。首屏最终采集使用文档顶部390×844裁剪，全页独立采集；早期无final首屏可能是当时滚动位置，不能误作顶部布局比较。基线截图仅作改造前对照。

## 未完成与责任

1. A/B协调：访客草稿交接、创建/来源写入幂等与未知回执恢复、预览状态查询。当前用明确提示、既有GET、保留未确认输入及禁重发保护；不能宣称这些能力已补齐。
2. 浏览器上传门禁拒绝，T21及T17长文件名未取得真实证据；不绕过。附件还需获准合成公开页面、真实附件与逐项授权，T22暂缺。
3. A协调合法Provider/开关环境后补T24；不擅自调整模型配置。
4. A与C安排Android真机T20；自然出现处理中再补T23。
5. 在线在途PR清单未核实。没有扩大到他人业务，不合并main；如需提交，仍按用户明确授权执行。

请保留原始Codex会话分享链接或导出；本记录不能替代原始交互证据。GPT独立评审与A最终验收尚未进行。
