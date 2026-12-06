# CampusWeave 前端页面与组件责任分配表

v1.0 · A 已确认 · 2026-12-06 · 视觉基准 #95 合入 `39df1b7`；事实核查基线 main `f6317e6`（#96 已合入，前端未变）。本表是**本轮已确认的页面优化文件级安排**，不是 RF/CM 重新分工。正式业务归属沿用 TEAM_EXECUTION_PLAN §2.1/§3、SPRINT_01_TASKS §5、NEXT_PHASE_DEVELOPMENT_GUIDE §11。`src/` 表示 `mobile/src/`；组件简称按下文路径展开。各人开始前核对最新主线和自己的业务分支，若有已合入的新入口增补本表，不复写旧实现。

## 1. 分配原则与跨模块决策

- A 保留公共页面、公共导航、样式与组件、品牌、整体设计协调、计划书和最终验收。B/C/D 不重复优化已验收的 A 页面；如果入口联动确需改动，向 A 提议。
- 按文件设置唯一 UI 修改者，业务主责不变。同一共享页面优先由 B 承担与资料/填表/文件相关的共享 UI，C、D 提供业务语义及联验；不把 C 的课程主导、RF-040 清单、RF-050 知识库或 D 的排程逻辑转交 B。若希望 B 额外代做共享外壳，须 A 和原主责同意后记录文件锁定/交接，不同时修改。以下分配已尽可能将共享资料组件独立给 B。
- **课程：** C 主责 `features/courses/CoursePreview.vue` 的列表、详情外壳、课程档案、要求、备份预览及删课协调；B 单独负责 `CourseMaterialsPanel.vue`、`CourseMaterialReadPanel.vue` 及课程资料消费；D 负责课程任务/时间业务，需改课程外壳时给 C 确认接口与布局，C 统一修改外壳。B/D 不各自复制课程详情。课程资料正式客户端未在该基线 `/courses` 路由注入；已有组件/服务不等于真实页面全链可用。
- **知识库：** C 主责 `KnowledgeLibraryView.vue` / `KnowledgeEvidenceView.vue`、原 RF-050，B 主责 CM-004 课程资料关联/范围检索/缓存、引用有效性。知识库同一页面若要新增课程资料入口，B 提方案与子组件、C 整合外壳，A 确认共同布局；不得建立第二个库。
- **材料：** B 主责 `VaultView.vue` 的文件管理、资料选择入口、填表文件消费。C 主责 `MaterialRequirementList`、事项材料办理清单和材料要求/证据，D 主责任务内关联、解绑、读取和权限（RF-038/039）。共用原件，不把上传、要求匹配、Task 状态混为一谈。B 单独承担共享 `DocumentPrivacyView.vue` 的视觉整理（C 的 RF-011 来源/脱敏业务规则与接口主责不变，C 共审）。按来源上下文设计返回；直接访问回退和自循环处理由 B/C 实际核查并提具体方案，交 A 确认。
- **办理清单与执行计划：** RF-040 的独立清单 UI 仍归 C；D 提供独立 Task/API 及日程衔接。当前 `PlanView.vue` 包含事项步骤和日程，本批外层与路由切换由 D 单一编辑，C 确认步骤/清单 UI 和已有流程，若涉及 RF-040 新接入按原任务另行协调，不因 UI 优化假装独立清单已上线。`TaskTimeline`/`TaskTimelineItem` 被 A 首页、C 事项流程和 D 执行计划共用，公共修改由 A 统筹、C/D 共审；C/D 可在自己页面局部包裹或使用现有 props。优先避免改共享文件。
- **统一导入：** C 拥有导入业务页及候选确认；B 拥有填表 intake 与草稿；D 消费 Task/日程，A 保护 RF-055 已验收入口与原生分享隔离。导入页只调整布局时不碰 draftStore、batchStore、share 桥；独立安全工作线未验收前不得恢复不安全的自动带入。

## 2. 完整实际路由责任表

来源 [router.ts](https://github.com/Hanxx1/RuleFlow/blob/39df1b7/mobile/src/router.ts)。以下包括静态/动态路由、兼容重定向、utilityPages；同一路由组件内的多个状态见第 3 节及各人清单。入口“直达/兼容”仅说明路由存在，不保证普通用户有可见入口。状态为源码可见实现，不代表本轮运行验证。

| 实际页面或路由 | 源码（src/下） | 入口 / 当前内容 | 本轮责任 |
|---|---|---|---|
| `/` | router.ts | 重定向 `/welcome` | A，保护 |
| `/welcome` | views/WelcomeView.vue | 登录账户、先体验一下 | A，已验收 |
| `/auth/login` | views/AuthView.vue | 登录、连接帮助及返回 | A，已验收；认证专项另线 |
| `/auth/register` | views/AuthView.vue | 注册及验证引导 | A，已验收 |
| `/auth/verify` | views/AuthView.vue | 邮箱验证令牌流程 | A，已验收视觉，非正式邮件验收 |
| `/auth/reset` | views/AuthView.vue | 请求、输入令牌、新密码、结果 | A，同上 |
| `/home` | views/HomeView.vue | 四栏首页，主导入/快捷入口、今日任务及最近事项 | A，已验收 |
| `/courses` | features/courses/CoursePreview.vue (`integrated:true`) | 首页我的课程；列表及课程内总览/要求/任务/资料、档案编辑 | C 外壳，B 资料组件，D 任务/时间语义；C07/B04/D04 |
| `/cases` | views/CasesView.vue | 底栏我的事项；搜索、分类、状态、排序 | C01 |
| `/plan/schedule` | router.ts | 重定向 `/plan?tab=schedule` | A 保护，D 消费 |
| `/plan` | features/planning/PlanView.vue | 底栏/首页查看计划；行动步骤、日程、账户/样例网格 | D01；C 步骤/RF-040 联验 |
| `/me` | views/MeView.vue | 底栏个人中心 | A，已验收 |
| `/demo/forms` | features/formDemo/FormDemoView.vue | 访客个人中心智能填表演示 | B02，明确 demo |
| `/forms/import` | features/formDemo/FormDemoView.vue (`fromNotice:true`) | 首页智能填表、导入草稿入口；保留 from | B02，C/A 联验 |
| `/imports/:id/forms` | features/formDemo/FormDemoView.vue (`savedBatchId`) | 已保存来源页填表 | B02，C 来源、A 返回 |
| `/guide` | views/GuideView.vue | 首页/个人中心/GuideLink，topic/from 深链、搜索/展开 | A，已验收 |
| `/help` | views/HelpView.vue | 个人中心、指南；FAQ/诊断 | A，已验收 |
| `/about` | views/AboutView.vue | 个人中心；品牌、前端版本、隐私 | A，已验收 |
| `/settings/privacy` | views/PrivacyView.vue | 账户/关于等；隐私授权、数据说明 | A，已验收，最后 P1 文案已合入 |
| `/profile` | views/ClientProfileView.vue | 个人中心/相关性页面；本机画像、仅登录显示的经历、资料备份（含课程时恢复被拒绝） | B01 |
| `/timetable` | views/TimetableView.vue | 画像管理课表及日程相关入口；导入和手录 | D03，B Workspace 协验 |
| `/settings/devices` | views/DevicesView.vue | 账户与安全；查看/撤销 | A，已验收 |
| `/settings/account` | views/AccountSettingsView.vue | 个人中心；邮箱、昵称弹窗、安全管理 | A，已验收 |
| `/vault` | views/VaultView.vue | 首页/我的/事项材料、填表页归档取得回执后查看；材料库 | B03，C/D 关系协验 |
| `/knowledge` | views/KnowledgeLibraryView.vue | 首页/我的/规则依据；导入、索引、原文检索 | C05，B 课程资料协验 |
| `/documents/:id/privacy` | views/DocumentPrivacyView.vue | EvidenceViewer 原件隐私入口；扫描/选敏感项/永久脱敏副本 | B05（B 唯一 UI 编辑），C 来源/权限主责 |
| `/imports/new` | features/imports/ImportView.vue | 首页大卡/事项列表/系统分享；文字、链接、文件、待核对分享 | C02，A/B 隔离与填表衔接 |
| `/imports/sources` | features/imports/ImportSourcesView.vue | 无 ID 兼容来源路径 | C02，保留缺失批次/继续语义 |
| `/imports/:id/sources` | features/imports/ImportSourcesView.vue | 保存导入后；来源管理、预览/正式分析、附件、填表 | C02，B 填表消费 |
| `/imports/:id/progress` | features/imports/ImportProgressView.vue | 分析开始后；进度、来源结果、失败时重新读取状态 | C02 |
| `/imports/:id/review` | features/imports/CandidateReviewView.vue | 多候选核对/恢复入口 | C03 |
| `/cases/:id/analysis` | features/cases/AnalysisResultView.vue | 解析结果、候选/事项核对 | C04 |
| `/cases/:id/relevance` | views/RelevanceView.vue | 事项相关性/资格判断 | C04，B 画像消费 |
| `/cases/:id/knowledge` | views/KnowledgeEvidenceView.vue | 规则证据、知识条款关联 | C05 |
| `/cases/:id/rules` | views/KnowledgeEvidenceView.vue | 兼容规则路由，与上项同组件 | C05 |
| `/cases/:id/schedule` | router.ts | 重定向 `/plan?tab=schedule&case=:id` | A 保护，D 消费，C 联验 |
| `/cases/:id` | features/cases/AnalysisResultView.vue | 事项卡点击；同分析结果组件 | C04 |
| `/cases/new` | views/Page.vue | 我的事项手动新建；名称、分类 | C06（仅 Page 的 Case 分支） |
| `/cases/:id/questions` | views/Page.vue | 补充信息兼容路由，事项上下文内占位提示，无独立编辑区 | C06，能力缺口如实记录，不新造表单 |
| `/cases/:id/materials` | views/Page.vue | 材料兼容页；要求、已有文件、材料库跳转 | C06，B 核库入口 |
| `/cases/:id/flow` | views/Page.vue | 流程兼容页；TaskTimeline/状态操作 | C06，D 核状态契约 |
| `/cases/:id/sources` | views/Page.vue | 来源兼容页；来源名、位置、原文和证据 ID | C06 |
| `/cases/:id/conflicts` | views/Page.vue | 冲突复核兼容路由，事项上下文内占位提示，无独立编辑区 | C06，非已实现冲突编辑 |
| `/inbox` | views/Page.vue | 消息兼容路由；通用暂无内容 | A 保留，不分配新消息中心 |
| `/settings/notifications` | views/Page.vue | 通知设置兼容路由；通用暂无内容 | A 保留；D 的提醒业务另线，不新造设置页 |

共 45 条实际路由声明（含 3 条重定向、8 条 utilityPages）；动态参数的实例不另计。业务组编号见下表，非新的 RF/CM 编号。课程编号 C07，C01 仅事项列表。

## 3. 实际子页面/组件责任（不新增路由）

| 组 | 实际文件（src/ 下） | 状态/编辑区 | 唯一 UI 修改者 / 边界 |
|---|---|---|---|
| B01 | `views/ClientProfileView.vue`、`features/experience/ExperienceArchive.vue` | 通用画像、适用事项/有效至、补充候选、确认/冲突、关注分类、本机备份/历史（备份或当前空间含课程时拒绝恢复）、登录态经历列表/编辑/删除/来源 | B；C 资格消费，D 课表/课程备份语义 |
| B02 | `features/formDemo/FormDemoView.vue`、`NoticeIntake.vue`、`SavedNoticeIntake.vue`、`GenericMappingReview.vue`、`AccountProfileFill.vue`、`AccountAwardFill.vue`、`SmartFormFill.vue`、`ApplicationReasonDraft.vue`、`OriginalCopyEditor.vue`（同目录，经两个 Intake 异步加载） | 原件/通知附件、字段位置核对、资料/经历带入、AI 候选、理由、草稿/版本、预览与原格式导出、原件页码/OCR待核对/文字放置/副本下载（非可编辑原格式导出）、原页材料库归档及回执 | B；C 导入/证据，A 路由与隔离，不能换正式与演示 |
| B03 | `views/VaultView.vue` | 搜索/分类、上传和编辑 bottom sheet、原件预览/下载、整份删除、单事项及步骤编辑、多关联保留；单独解绑由 D 随 Task 联验 | B；C/D 保持各关系 |
| B04 | `features/courses/CourseMaterialsPanel.vue`、`CourseMaterialReadPanel.vue` | 正式路由未注入 client 的受限状态；组件层资料读取/范围检索/关联选择/解除确认/异常重试（样例单列） | B；C 课程外壳与 RF-050；只改这两个 UI 子组件，消费逻辑按正式任务 |
| B05 | `views/DocumentPrivacyView.vue` | 原件预览、敏感扫描、选项与同意、永久脱敏副本下载 | B 单一 UI 实施，C 核 RF-011 接口及原件/Evidence 权限；具体返回方案由 A 确认 |
| C01 | `views/CasesView.vue`、`components/CaseCard.vue`（共享） | 搜索、状态、分类、排序、空/失败及手动新建/导入 | C 页；CaseCard 公共默认/compact 修改需 A |
| C02 | `features/imports/ImportView.vue`、`ImportSourcesView.vue`、`ImportProgressView.vue`、`ImportSourceCard.vue`、`ImportSourceList.vue`、`CandidatePreviewPanel.vue` | 文件选择、原生分享提示、待保存/来源、附件候选、预览开关/取消、进度状态重读（非重新分析）；受控预览联调条件见 C02 | C；不改 A 已评审 draftStore 生命周期；B 填表入口 |
| C03 | `features/imports/CandidateReviewView.vue`、`CandidateReviewPanel.vue` | 逐项编辑、创建/关联/忽略、保存未变化草稿并明确同意、确认后锁定、撤销未保存编辑、版本/待核实、回执查询及按原键重试 | C；B/D 消费，公共确认契约不变 |
| C04 | `features/cases/AnalysisResultView.vue`、`views/RelevanceView.vue`、`components/LocalMatchPanel.vue`、`AnalysisReviewPanel.vue`、`AnalysisHistoryPanel.vue`、`AttachmentPanel.vue`、`MaterialRequirementList.vue`、`CaseContextHeader.vue` | 编辑事项、原文依据、资格、材料、附件、日期/行动核对、分析历史与重试 | C；B 画像/文件，D Task/排程；Evidence 公共展示由 A 协调 |
| C05 | `views/KnowledgeLibraryView.vue`、`KnowledgeEvidenceView.vue` | 知识导入/索引/失败、查询、原文定位、关联/删除确认 | C；B 课程资料及引用，不重复库 |
| C06 | `views/Page.vue`（Case utility 分支） | 手动创建、材料、流程、来源；questions/conflicts fallback | C 唯一编辑 Case 分支；A 管其它 fallback，B/D 不直接改 Page |
| C07 | `features/courses/CoursePreview.vue`、`CourseDeletePreview.vue`、`CourseRestorePreview.vue` | 学期列表、课程档案、总览、要求快捷/完整编辑及历史、自定义字段、删除/恢复影响预览（实际恢复尚未开放）、任务/资料 tab | C；B04 改子组件，D 任务/时间；C 整合外壳 |
| D01 | `features/planning/PlanView.vue` | 事项选择浮层、行动步骤/日程、网格入口 | D 单一整合外层，C 核步骤清单，A 核共享任务显示 |
| D02 | `features/planning/PlanSchedule.vue`、`components/ClientCalendarPanel.vue` | 周期导航、任务耗时/拆分、约束、多事项选择、候选比较、草案固定/开始时间编辑（结束由时长计算）/重算/确认、手工日程起止编辑、提醒/完成反馈、本机演示 | D；C 门禁/任务依赖，B Workspace 与 Vault 消费 |
| D03 | `views/TimetableView.vue` | 学期、手工课表、本机文字整理、登录并授权的图片/PDF/.docx 文件识别、差异/冲突预览、取消课程次、删除及样例 | D；C 课程身份，B 本机数据 |
| D04 | `features/planning/ScheduleGridView.vue`、`ScheduleTimeGrid.vue` | 日/周网格、重叠/短时段详情、冲突/刷新、来源与样例 | D；C 课程入口与 Task，B Workspace |

## 4. 其他真实组件及保护范围

`mobile/src/components/` 中所有通用组件由 A 统筹（不代表 A 包办业务测试）：`AppHeader`、`AppBottomSheet`、`AppState`、`BottomNav`、`ConnectionDiagnostics`、`FeatureShortcut`、`GuideLink`、`HeroCard`、`SectionHeader`、`SettingsDisclosure`、`SettingsGroup`、`SettingsRow`、`StatusBadge`、`UnavailableFeatureCard`、`AnalysisSection`、`EvidenceBottomSheet`、`EvidenceLink`、`EvidenceViewer`。`EvidenceSourceCard`、`RelevanceCard` 已有源码，未确认当前实际入口消费，先按 C 相关展示组件登记、不单独发起页面优化；如果当前成员分支真实使用，C 核查后纳入 C04/05，公共使用变化由 A 协调。`CaseCard`、`TaskTimeline`、`TaskTimelineItem` 共享 A/C/D，已确认首页 compact 外观受保护；`CaseContextHeader`、`LocalMatchPanel`、`AttachmentPanel`、`MaterialRequirementList`、`AnalysisReviewPanel`、`AnalysisHistoryPanel` 为 C 的业务展示（B/D 核消费者）；`ClientCalendarPanel` 为 D 的本机课表/排程业务组件。所有组件后缀 `.vue`。

A 公共页源码清单：`views/{HomeView,MeView,WelcomeView,AuthView,AccountSettingsView,PrivacyView,DevicesView,GuideView,HelpView,AboutView}.vue`。`App.vue`、`router.ts`、`style.css`、`content/guide.ts`（指南主题）、`core/http.ts`、`stores/account.ts`、`public/assets/brand`、`public/manifest.webmanifest`、`public/sw.js` 和 Android 公共配置保护；`stores/dashboard.ts` 首页数据，涉及 B/C/D 的接口消费由 A 协调。共享 `services/clientWorkspace.ts`、`services/privacyGuard.ts`、`services/profileFacts.ts`、`core/native/{share,reminders}.ts` 以及 `features/imports/{draftStore,batchStore}.ts` 不以视觉调整为由改数据语义；正式业务修改走对应规范。

## 5. 实际存在但不应当作已上线的页面或能力

| 文件/能力 | 核查结论 | 处理 |
|---|---|---|
| `views/ProfileView.vue` | 有旧服务端画像表单源码，但当前 `/profile` 实际路由是 `ClientProfileView.vue` | B 不重复做旧页；若后续证实被引用，补充清单 |
| `views/Page.vue` 内旧 `/profile`/`/rules` 分支 | 当前路由分别指向 ClientProfileView/KnowledgeEvidenceView | 不重写旧兼容逻辑，不误当正式入口 |
| `features/courses/MixedImportPreview.vue` | 合成响应、模拟回执样例；当前 router 无单独路由 | C 的 CM-007 真执行另线；不将样例连接到正式业务伪造成功 |
| `features/formDemo/OriginalCopyEditor.vue` | 已由 NoticeIntake/SavedNoticeIntake 异步加载，属于正式填表条件可达子组件 | B02 负责，原件页码、OCR 待核对、文字放置及副本下载；副本不同于可编辑原格式导出 |
| `CoursePreview.vue` 内任务/时间与资料 | 任务/时间仍有待接入说明；`materialReader/materialClient` 为可注入，路由仅传 integrated；课程资料子组件和后端服务存在但不等于实际路由注入 | C/B/D 保留限制；正式功能实现按 CM 原任务推进，不借本轮新增假入口 |
| 独立 Task 的完整创建/编辑清单、任务关联材料 UI | #88 已提供 Task 材料关联后端能力；#96 新增 `POST /api/v1/tasks`（登录、明确同意、幂等操作键），排程可显式选符合条件的独立任务；空 task_ids 仍使用事项任务范围。当前前端没有完整独立任务创建/编辑清单；C 负责 RF-040 UI、D 负责独立 Task 能力及排程、B 负责材料选择和管理。 | C 的 RF-040 UI、D 的 RF-038/039 能力按正式任务；B 核 Vault 选择，不宣称已完成 |
| `/inbox`、`/settings/notifications`、事项上下文内 questions/conflicts 占位 | 路由存在，不代表完整消息、提醒设置或问题编辑功能 | 不在 UI 优化中新增业务 |

未列出为真实路由的业务弹窗/组件已按使用者归组。后续成员若发现最新分支有新增实际页面，应在实施前提交差异清单及所有者，不能按本表删掉已实现的新功能。

## 6. 交付和并行顺序（建议，不新增 DDL）

A 已确认可运行组并行启动；各组先核查当前工作树、依赖并采集真实页面；冻结状态另由 A 与集成工作线判断。优先已有核心闭环的关键操作；简单列表/表单可一轮处理。共享文件先登记并确认修改者，先各自子组件、后由外壳负责人整合；B/C/D 并行，不等待 A 再做统一视觉设计。改公共文件或新增功能需 A 单独协调。各成员按 [流程](FRONTEND_OPTIMIZATION_WORKFLOW.md) 自测、截图和小 PR；A 按当前正式目标统筹冻结、真机、计划书与最终验收。已合入 #95 的待验 Android/分享/认证安全限制不转移给本轮业务 UI。
