# CM-002 本机课程与交互样例

课程档案、要求和自定义字段有未保存输入时，切换编辑项／分区、返回列表、取消或离开主应用课程页会先询问是否放弃；拒绝后保留当前输入。点击当前分区不关闭编辑器。保存失败及“读取最新记录，保留草稿”继续保留输入；保存要求不会将尚未添加的自定义字段当成已保存。刷新／关闭页签注册浏览器离开提醒，实际提示由浏览器决定，不能保证进程回收时恢复草稿。切换账户直接清除本页输入，不把前一身份的草稿带给新身份。

自动验证：`npm.cmd --prefix mobile test -- src/features/courses/courseDraftGuard.test.ts src/features/courses/coursePersistence.test.ts`。启动下方本机 Vite 服务后，可通过 `COURSE_TEST_BASE` 指定回环地址，运行 `node scripts/test-course-draft-browser.cjs`；默认端口 5186。浏览器脚本需要现有 Playwright 与 Edge，可用 `PLAYWRIGHT_MODULE` 指定 Playwright 模块位置，不是新增运行时依赖。脚本使用独立浏览器上下文、合成课程、真实 IndexedDB；账户切换由合成 Pinia 身份驱动，不代表真实登录验收。

从仓库根运行 `npm.cmd --prefix mobile run dev -- --host 127.0.0.1 --port 5174 --strictPort`，打开 `http://127.0.0.1:5174/course-preview.html`。

主应用入口为工作台“我的课程”→`/courses`，由路由懒加载，按当前身份读取和保存本机课程。`course-preview.html` 保留为独立 Vite 内存样例入口，未单独配置为生产构建入口。品牌文案使用有绪 CampusWeave。

- 列表按学期筛选；同名课程按独立 ID 区分，不按名称合并。
- 详情包含总览、课程要求、任务、资料；任务区明确未查询真实数据，资料区接入范围见下文。
- 可新增样例、编辑档案和简单小组说明；档案编辑按顺序保留名称、学期、教师、地点和小组旧值，未改变内容的保存不增加历史。要求支持六类常用字段、自定义字段、四种状态、来源和旧值历史。
- 主应用编辑采用主动保存；取消不写入。Workspace v3 的 `courseProfiles` 保存档案、要求、自定义字段和旧值历史，已有 `courses` 继续承载旧课表，不自动建立 Task／时间规则／资料关联。
- IndexedDB 仍使用原有数据库和 object store；v3 是记录版本。v1/v2 读取时转换到内存，首次显式保存通过同一 revision 事务写回，不在读取过程中改写旧数据。陈旧版本拒绝写入，保留草稿；可读取最新记录后核对再保存。
- 账户数据按 owner 分区，未登录身份使用既有 `offline` 分区。切换身份清空旧草稿；退出登录沿用删除当前账户 Workspace 的策略，退出前提示备份。不会自动上传、跨设备同步或保证浏览器清理后的恢复。
- `courseModel.ts` 复用编辑逻辑，`courseRecords.ts` 校验持久化记录；`demoModel.ts` 仅提供合成样例，绝不用于初始化账户资料。独立样例编辑仅在内存中生效，刷新重置。
- 要求编辑可在快捷与完整方式间切换，同一份未应用草稿保持不变；完整方式提供多行编辑和修改前/本次输入对照。两种方式均保留四态与依据校验，取消不修改原记录，相同内容保存不追加历史。要求与依据各限 2000 字，保存后保留换行。

记录校验上限为 100 门课程、每课 100 项要求、每档案／要求 500 条旧值历史，超过上限拒绝保存，不静默裁剪。沿用界面字段长度：名称／教师 100、学期／自定义标签 60、地点 200、小组 1000，要求及依据各 2000 字。依据文字是用户声明，尚未验证教师原文，不当作服务端 EvidenceRef。

验证：`npm.cmd --prefix mobile test -- src/features/courses/demoModel.test.ts src/features/courses/coursePersistence.test.ts src/services/clientWorkspace.test.ts src/services/timetable.test.ts`；全项目类型/构建检查用 `npm.cmd --prefix mobile run build`。浏览器交互另见成员 C 的工作记录。

备份导出包含课程档案与历史，不包含原文件。CM-003 已增加“预览课程备份”：选择不超过 2 MB 的现有 Workspace JSON，按课程 ID 区分新增、相同和冲突，可对照档案、要求、依据及历史；同名跨学期不自动合并。初始不选课程，合并预期保留冲突，覆盖预期仅替换选中的同 ID 课程及其历史，不影响未选课程；只展示统计，不提供写入操作。跨账户、损坏、未知版本及非法课程记录拒绝预览，旧 v1/v2 备份不自动生成课程档案。身份变化、重新读取或本页保存后清空预览及选择；取消零写入。课表数量仅展示，不执行时段合并；Task、日程、资料及正式依据均待跨模块核验。独立开发入口仅对比内存合成样例。

实际恢复尚未开放：本期仍禁止导入含课程档案的备份，或用直接恢复覆盖已有课程；原无课程资料的旧备份仍可按原入口恢复。备份格式升级后旧版本 App 不能读取，请保留兼容的 App 版本。恢复写入、删除影响与外部引用核验仍须 CM-001/RF-012 及相关成员确认。

待办：正式来源引用、课程恢复写入／删除影响关联核验、跨模块关联与真机验收。本机旧值历史不等于防篡改审计。快捷/完整编辑仅整理文本，不解析或执行结构化规则；任务、资料、时间规则继续由相应模块提供。

CM-003 删除影响只读预览：课程详情“总览”中可展开“预览删除影响”，核对当前课程档案、要求、依据文字及旧值数量。任务、上课规则、日程、提醒、草案和共享资料未查询，统一标待核对，不按名称推断关联。没有删除／解绑／恢复按钮或写入；关闭和 Escape 保留全部数据并返回触发按钮。身份、记录、revision 或本机变更提示变化后关闭预览；旧资料未重读时不能重新展开。独立开发入口仅查看合成内存记录。实际关联核验和删除执行仍依赖 CM-001/RF-012 及 B/D 已确认能力。

## CM-002 课程资料只读消费（2026-11-30）

`CoursePreview.vue` 的资料区使用 `CourseMaterialReadPanel.vue`。调用方可传 `materialReader`，仅消费 B 的 CM-004 `list(ownerId, courseId)`／`search(ownerId, courseId, query)` 结构；未提供客户端时不查询、不使用样例填充。客户端须由认证服务授权并核验 Document／索引版本，页面传入的 owner 不是服务端授权凭据。本次没有新增 HTTP DTO、路由、数据库或客户端默认实现，主应用默认仍显示未接入。

课程 ID 使用当前 `courseProfiles[].id`。账号、课程、Workspace revision、客户端或本机记录有效性变化立即清空旧数据，丢弃迟到响应；离开资料区销毁组件。检索仅在已读取的本课程有效资料中进行，无权资料隐藏名称和正文；未知版本、索引缺失、原件缺失、离线和资料改版分别展示。服务端仍须在检索前限制授权资料集合，前端检查不能替代权限。暂无资料、尚未查询、查询失败及无检索命中分别显示；来源文字不升级为正式 EvidenceRef，无来源文字的命中不展示正文。此组件仅只读，不关联／解绑资料、不执行混合候选。

验证：`npm.cmd --prefix mobile test -- src/features/courses src/services/clientWorkspace.test.ts src/services/timetable.test.ts`。启动回环 Vite 后，设置 `COURSE_TEST_BASE`（脚本默认 `http://127.0.0.1:5187`）和现有 `PLAYWRIGHT_MODULE`，运行 `node scripts/test-course-material-reader-browser.cjs`。浏览器脚本使用真实 Vue 组件及注入的合成客户端，不代表真实账号或后端联调；截图输出到忽略目录 `.runtime/course-material-reader/`。

正式接入待 B 的认证 HTTP 客户端、课程登记、列表／范围检索 URL 和版本反馈获评审后提供；由 A 协调相应迁移和合入顺序，再给主应用装配客户端。不借用全库知识检索接口冒充按课程授权检索，不复制 B 的执行器。

### CM-004 关联操作接入（2026-12-01）

`CourseMaterialsPanel.vue` 组合上述读取组件，通过操作插槽加入关联、解绑及二次确认；列表、检索、失败重试和失效提示仍由 C 的读取组件负责。`CoursePreview` 保留 `materialReader` 只读注入，并新增可选 `materialClient: CourseMaterialClient`；完整客户端同时提供 list/search/available/link/unlink，优先于只读 reader，避免读写使用不同来源。成功写入刷新同一个读取组件，清除旧检索结果。身份、课程、Workspace revision、服务及有效性变化同步清除操作选择，迟到写入响应不得刷新新账户页面。

主应用未注入正式客户端时仍显示未查询，不启用关联操作。独立课程样例使用单独的合成身份和内存客户端，样例数据不进入账户存储。正式 HTTP、v25/v26 迁移、幂等操作键及原件删除保护仍待联合接入。

新增浏览器验证：`node scripts/test-course-material-management-browser.cjs`（同上 Vite/Playwright 配置）。覆盖关联后查询、取消/确认解绑、保留其他课程与原件、只读兼容及退出清理，检查 320/390/1280px；截图来自注入合成客户端。

## CM-007 混合建议核对样例

使用同一 Vite 服务打开 `/mixed-import-preview.html`，或 `/mixed-import-preview.html?course=sample-linear` 查看课程入口上下文。两个入口复用 `MixedImportPreview.vue` 与同一纯逻辑；课程上下文不会重写其他建议的归属。该独立开发页尚未接主应用路由、统一导入页或课程详情，默认主应用生产构建不输出此 HTML。

- `mixedReviewSamples.ts` 每次创建独立合成来源、两门秋季课及同名春季课、要求／Task／普通事务／资料建议。无真实输入解析、模型调用、账户读取、IndexedDB 或网络执行，刷新与取消重置全部样例核对及模拟回执，不初始化正式数据。
- `mixedReviewModel.ts` 管理逐项选择、归属、内容及新增／更新／关联／忽略。只在有同归属的合成既有记录时提供更新或关联；变更归属、内容或操作后清除旧确认，递增本页决策版本。原句保持不变，人工修改不冒充原文。缺少来源、原句不符、空白内容、无效归属或未确认冲突均不能模拟执行；忽略不产生操作。
- 未选项零执行；独立建议分别模拟，前置建议成功后才能执行依赖建议，前置归属改变或引用失效则拒绝。这里仅为建议执行顺序，不写 Task 依赖，不改变已有排程事务语义。
- 合成场景提供单项失败后重试、响应丢失后查回执；成功与结果未知项锁定为只读，成功不重复执行，结果未知不盲目重试；适用性始终保留 UNKNOWN 及缺字段。全部状态明确标为样例，没有返回正式资源 ID 或声称实际办理成功。
- 纯逻辑测试：`npm.cmd --prefix mobile test -- src/features/courses/mixedReviewModel.test.ts`。手机／桌面交互及样例独立构建证据见成员 C 工作记录。

该模型不是公共 DTO、RF-014～018 候选持久化或正式执行器。后续主应用入口及公共文件接入需协调范围，真实来源、owner/revision、幂等回执及 B/D 执行能力按 CM-001 和 RF-002/008/014～018 契约推进；不得把本页模拟结果传给正式 Case／Task／知识接口。
