# CampusWeave 公共前端设计与实现规范

v1.0 · 2026-12-06 · A 已确认；依据 #95 合入主线 `39df1b7` 及已验收的 v1.2 决策。源码链接统一以 [该版本](https://github.com/Hanxx1/RuleFlow/tree/39df1b7118838bbd893b7ae7db489f1b59240217) 为准。本文是提取与归纳，不是重新设计。事实核查 main `f6317e6`（#96 不改前端）。源码路径无前缀时相对 `mobile/src/`；静态源码位于 `mobile/public/`，运行时 URL 从 `/assets/` 起，不带 `mobile/public/`。

## 1. 整体设计语言（已确认）

- 校园事务助手「有绪 CampusWeave」：清晰、可信、轻量、有秩序；保留原有青绿色和真实图标、插画，新绿色 CW 为统一品牌标识。不是套用新 UI 库、聊天式 AI 首页或全屏营销页。
- 减法优先：首屏应能看出当前任务、主要内容及下一步操作；减少重复解释、重复入口、层层白卡和大块留白；核心功能保留视觉权重，辅助说明按需展开。长原文、表单、复杂时间网格确需滚动时正常滚动，不以强塞一屏为指标。
- 推荐信息顺序：页面标题与必要操作 → 当前业务对象/状态/需要核对的重点 → 主要列表或表单 → 辅助证据/历史/帮助。分组合理而非每一行一个卡片。页面可以采用列表、时间轴、表单、网格等符合业务的结构。
- 四个一级导航（工作台/我的事项/执行计划/我的）无返回按钮；二级页左返回、标题、右侧按需操作。保持既有返回上下文和底栏选中归属；不因为新布局变更路由含义。
- 访客、离线样例、登录账户和真实业务明确区分；示例事项不等于个人事项，正式填表不是演示入口。知识库管理校园规则及课程知识资料，材料库管理办理材料；课程资料按课程关联，非重复原件。
- Android 移动端优先，390×844 CSS px 为已采用的截图基准，320/430px 为已采用的补充检查宽度；兼顾键盘、系统安全区、长标题、网络异常、触控和实际 WebView。不要以 PC 宽屏布局倒推手机。保留无障碍名称和焦点反馈。

## 2. 视觉基础（实码基准）

### 2.1 颜色

`style.css :root` 的现有变量。使用 `var(--...)`，不要复制新一套 token。状态必须同时有文字语义，不能仅靠颜色判断。未列入的页面专用字面色值不是新的全局色板。

| 用途 | CSS 变量 | 值 |
|---|---|---|
| 主色 | `--color-primary` | `#07856f` |
| 强主色 | `--color-primary-strong` | `#006c5b` |
| 浅主色 | `--color-primary-soft` | `#dcf6ef` |
| 页面背景 | `--color-background` | `#f5faf9` |
| 卡片表面 | `--color-surface` | `#fff` |
| 次级表面 | `--color-surface-secondary` | `#eef7f5` |
| 主文字 | `--color-text-primary` | `#102d36` |
| 次文字 | `--color-text-secondary` | `#647b83` |
| 辅助文字 | `--color-text-tertiary` | `#8fa1a7` |
| 边框 | `--color-border` | `#e2ece9` |
| 成功/浅底 | `--color-success` / `--color-success-soft` | `#0a9b79` / `#ddf8ef` |
| 警告/浅底 | `--color-warning` / `--color-warning-soft` | `#e58a17` / `#fff1da` |
| 危险/浅底 | `--color-danger` / `--color-danger-soft` | `#e65046` / `#fff0ee` |
| 信息/浅底 | `--color-info` / `--color-info-soft` | `#2388ec` / `#e7f3ff` |
| 紫色/浅底 | `--color-purple` / `--color-purple-soft` | `#7058d8` / `#f0ecff` |

外层 `html/body` 背景 `#edf7f5`，body 原有径向渐变；页面主体仍用 `--color-background`。主按钮现用 `linear-gradient(135deg,#10ac8e,var(--color-primary-strong))`，主操作白字；普通次按钮白底、边框色、主文字；危险按钮浅危险色底、危险色文字。通知主卡按钮另有 `button--hero`，不要把它作为普通按钮通用样式。

CW 标志直接复用 `mobile/public/assets/brand/campusweave-logo.svg`（运行时 `/assets/brand/campusweave-logo.svg`），品牌背景实际为 `#e8f8f4`（首页及认证页 scoped 样式）；不要根据标志色另行替换全局主色。Web 图标在 `mobile/public/assets/brand/`，PWA 配置 `mobile/public/manifest.webmanifest`，Android 资源由 A 管理。功能图标可多色（材料库紫色文件夹、知识库橙色叠放书籍、课程绿系）；不要求全部统一为单色。

### 2.2 字体与文字层级

字体栈（`:root`）：`Inter,"SF Pro Text","PingFang SC","Microsoft YaHei",system-ui,-apple-system,sans-serif`。无新的字体安装要求。默认 body 14px、400；`p` 行高 1.65；`h1/h2/h3` margin 0、letter-spacing -0.025em；标题和段落可 `overflow-wrap:anywhere`。字号变量如下：

| 层级 | 变量 | 默认 / ≤390px |
|---|---|---|
| 品牌 | `--text-brand` | 32px |
| 页标题 | `--text-page` | 28 / 27px |
| 核心大标题 | `--text-hero` | 24 / 22px |
| 区块标题 | `--text-section` | 20px |
| 卡片标题 | `--text-card` | 16px |
| 正文 | `--text-body` | 14px |
| 辅助说明 | `--text-caption` | 12px |
| 标签 | `--text-label` | 11px |
| 按钮 | `--text-button` | 16px |
| 数字 | `--text-number` | 26px |

实际组件：`AppHeader` h1 800、line-height 1.16；subtitle 12px/1.5；`SectionHeader` 750；`.button` 700；`.form-card label` 13px/650，输入16px/400，textarea 1.55；`.settings-row` label 14px/700；`.text-label` 750、字距 .1em。原有 `StatusBadge` 10px/750、辅助行甚至有 9/10px；属于既有实现而不是鼓励继续缩小字。不可为一屏展示把关键内容变成难读小字。

已验收局部示例：`HomeView.vue` 标题 `clamp(19px,5.8vw,26px)`、小区块标题18px，紧凑任务名称15px/1.4；`AuthView.vue` label14px/650、输入16px、提示13px；`PrivacyView.vue` 正文14px/1.65。它们说明可以因业务调整，不能将局部覆盖直接推广到全局。

### 2.3 间距、圆角、阴影、分隔

| 类别 | `style.css` 变量与值 |
|---|---|
| 间距 | `--space-1:4px`、`--space-2:8px`、`--space-3:12px`、`--space-4:16px`、`--space-5:20px`、`--space-6:24px`、`--space-7:32px`、`--space-8:40px` |
| ≤390px 覆盖 | `--space-4:14px`、`--space-5:18px` |
| 圆角 | `--radius-sm:10px`、`--radius-md:14px`、`--radius-card:18px`、`--radius-hero:24px`、`--radius-pill:999px` |
| 阴影 | `--shadow-card:0 7px 24px rgba(20,75,65,.07)`；`--shadow-floating:0 15px 38px rgba(0,91,75,.16)` |

`.app-shell` 最大宽520px、居中、最小高度100vh/100dvh；`.page` 左右 `--space-4`，顶部 `calc(16px + env(safe-area-inset-top))`，底部 `--space-6`；≤390px 顶部14px＋安全区；≥430px 左右20px。`.surface-card` 边框1px、内边距 `--space-5`、圆角18px、卡片阴影；`.form-card` gap12px、padding `--space-4`。`.settings-group__card` 圆角16px、行间线 `#edf2f1`，默认行高至少62px、padding9px 12px；已验收 `AccountSettingsView` 行高56px、`SettingsDisclosure` 49px。`HomeView` 列表圆角14px、容器统一边框、行间 `--color-border`，不再逐行加阴影；区块间14px。`TaskTimelineItem` compact 行 padding7px 12px、无独立阴影。均是已有值，按场景选用。

### 2.4 图标与素材

| 路径（`mobile/public/` 下） | 用途 |
|---|---|
| `assets/brand/campusweave-logo.svg` | 正式 CW 标志 |
| `assets/icons/navigation/nav_home.svg`、`nav_tasks.svg`、`nav_plan.svg`、`nav_profile.svg` 及 `_active.svg` | 四项底栏，保留 A 的配置 |
| `assets/icons/features/icon_个人画像.svg`、`icon_courses.svg`、`icon_材料库.svg`、`icon_知识库.svg` | 对应既有功能 |
| `assets/icons/features/icon_使用指南.svg`、`icon_帮助反馈.svg`、`icon_关于.svg`、`icon_账户设置.svg`、`icon_邮箱.svg`、`icon_重置密码.svg`、`icon_登录设备.svg`、`icon_隐私设置.svg` | 公共入口图标 |
| `assets/icons/actions/icon_attach.svg` | 已用于正式智能填表和访客演示的同一图标 |
| `assets/icons/actions/icon_add.svg`、`icon_search.svg`、`icon_calendar.svg`、`icon_delete.svg`、`icon_arrow.svg` | 对应动作 |
| `assets/icons/files/file_pdf.svg`、`file_word.svg`、`file_excel.svg`、`file_image.svg`、`file_link.svg`、`file_other.svg` | 文件格式 |
| `assets/icons/status/icon_chevron.svg`、`icon_info.svg`、`icon_warning.svg`、`icon_external.svg` | 辅助状态/操作 |

优先使用实际 SVG；保留插画用于必要主入口和独立空状态，不为每个功能生成新插画。`FeatureShortcut compact` 图标30×30px；普通设置行默认32×32px 图标，`MeView` 局部23×23px；底栏图标23×23px；普通 `.icon-button` 40×40px、内部图21px。图标大小是已有实现，不授权将所有图标强制同尺寸。缺少语义明确的图标时先向 A 提议，禁止各人擅自替换公共素材。

## 3. 公共组件使用规范（实际接口）

以下路径均为 `mobile/src/components/<名称>.vue`，不是新的组件库。实际调用示例优先查看 `views/HomeView.vue`、`MeView.vue`、`AccountSettingsView.vue`、`GuideView.vue`、`AuthView.vue`。组件没有提供的 prop 不自行假设。不能为了使用统一组件而改变业务状态结构。

| 组件 | 真实接口 / 使用 | 要点 |
|---|---|---|
| `AppHeader` | `title`, `subtitle?`, `backTo?:RouteLocationRaw`, `backLabel?`; `#leading`、`#action` | 一级无返回，二级优先 `backTo` 明确目标，特殊草稿返回使用 leading 中既有守卫；右侧只放实际操作 |
| `BottomNav` | 无业务 props，内部按 route 匹配 | A 管；不要在业务页重复渲染 |
| `SectionHeader` | `title`, `description?`, `#action` | 区块标题、可选操作；避免重复描述 |
| `SettingsGroup` | `title` + 默认 slot | 同组白底列表容器 |
| `SettingsRow` | `label`, `icon`, `description?`, `value?`, `to?`, `action?`, `disabled?`, `@activate` | 导航用 to、事件用 action；无动作或 disabled 会显示受限，不能拿它直接替代所有只读信息行；长值可截断，要有可读详情 |
| `SettingsDisclosure` | `label`, `icon?`, `v-model:open`（默认 false）+ slot | 解释、FAQ、辅助资料，必须可展开；重要确认不可藏得无法发现 |
| `FeatureShortcut` | `label`, `icon`, `to?:string`, `disabled?`, `hint?`, `compact?` | 快捷入口；compact 用于首页同类场景，非任意列表 |
| `HeroCard` | `title`, `description`, `image` + slot | 核心功能大卡；非所有业务页面必需 |
| `AppState` | `kind?:empty/loading/offline/search/coming`, `title`, `description?`, `image?` + slot | 真实状态与可执行操作；没有 error kind，失败使用 notice 等真实错误反馈；紧凑列表可用简短空状态而非大插画 |
| `StatusBadge` | `value?:string|null` | 按实际值映射，不能把资格 UNKNOWN 当 false 或 done |
| `AppBottomSheet` | `open`, `title`, `@close`, slot | 底部浮层，Teleport 到 body，关闭遮罩/Escape/×，锁定 body 滚动，打开聚焦；业务页负责取消与提交守卫 |
| `GuideLink` | `topic:GuideTopic`, `label?` | 自动拼接 `/guide?topic=...&from=route.fullPath`；主题来自 `content/guide.ts`，不要破坏原深链 |
| `ConnectionDiagnostics` | 无需业务 prop | 界面提供健康检查与脱敏复制；请求在组件销毁或 8 秒超时时中止；不要复制另一个诊断实现 |
| `AnalysisSection` | `title`, `count?` + slot | 分组展示证据及分析条目；可复用，不强制所有区域套卡 |
| `EvidenceLink` | `label?`, `@open` | 默认查看依据 |
| `EvidenceBottomSheet` | `open`, `evidence`, `@close` | 复用原文证据，不伪造来源 |
| `EvidenceViewer` | `evidence` | 原图、真实高亮/文字定位、读取失败重试。B05 已取消，证据查看器内的文件脱敏入口已退役 |
| `CaseCard` | `item`, `compact?`, `deadlineLabel?` | 事项卡，首页 compact 已验收；C 若需调整默认布局先评估首页 |
| `CaseContextHeader` | `item`, `compact?` | 当前事项上下文 |
| `TaskTimeline` | `tasks`, `compact?`, `@change(id,status)` | 任务展示/状态选择；`TaskTimelineItem` 内实现 compact；C/D 与 A 共用 |
| `UnavailableFeatureCard` | `title`, `description`, `status?` + slot | 如实说明受限能力，不伪装已完成 |

基本调用例（摘取现有 `VaultView.vue` 登录门禁及真实公共属性，不是业务重写模板）：

```vue
<AppHeader title="材料库">
  <template #action>
    <button v-if="account.signedIn" type="button" class="button button--small button--primary" @click="openUpload">上传</button>
  </template>
</AppHeader>
<AppState v-if="!account.signedIn" title="登录后管理材料">
  <RouterLink class="button button--primary" to="/auth/login">登录</RouterLink>
</AppState>
<template v-else>
  <AppState v-if="loading" kind="loading" title="正在读取材料" />
  <!-- 保留实际筛选、列表、空状态、错误、上传门禁及表单，不新增重复上传入口 -->
</template>
```

`VaultView.vue` 当前标题栏无显式返回目标；二级页返回按真实来源上下文与 A 确认，不硬编码 `/me`。如采用 `AppBottomSheet`，沿用实际 `open/title/@close` 与保存取消守卫。以上示例只说明组件用法，不代替完整页面和权限逻辑。

### 3.1 按钮、表单与状态样式

- `.button` 基础：min-height42px，padding9px 16px，圆角14px；`.button--primary` 主要提交，`.button--secondary` 次操作，`.button--danger` 危险操作，`.button--small` min-height34px / 12px 字 / padding7px 12px，`.button--block` width100%。`.button-row`、`.state-actions` gap12px。不要把所有按钮变成渐变主按钮；列表内可用 `.text-button` 或 `.text-link`，但实际触控仍可达。已验收退出登录在 `MeView.vue` 用局部白底红字 `.me-logout`（`#ad333a`），不是所有删除操作默认样式。
- 原生 input（非 checkbox/radio）、textarea、select：width100%、margin-top6px、padding10px 12px、1px `#d7e5e1`、圆角10px、背景 `#fbfdfd`、16px 字；focus 边框 `#70cdb9` 和 3px `rgba(16,183,150,.12)`。checkbox/radio 18px、accent-color 主色。`.form-grid` 双列，≤390px 单列；长字段按内容单列。选择文件复用 `.file-picker`（min-height78px、虚线）及 `.selected-files`；`.consent-row` 保留明确授权，不能默认勾选或压到不可读。
- 搜索没有独立通用 SearchInput 组件；优先用原生 `input type="search"` 与实际逻辑。`GuideView.vue` 的 `.guide-search` 为已验收参考：白底、边框、圆角12px、输入 min-height42px / 16px、清除按钮 min-height40px，focus-within 保留清晰外框。可局部仿其结构，不复制全页样式成新全局。
- `.notice` padding13px 15px、13px/1.55、radius14px；`notice--danger` 浅危险底 `#9a352e` 字；`notice--success` 浅成功底 `#176951` 字；`notice--warning` 浅警告底 `#805917` 字。错误/成功与 busy 状态基于真实结果，适时 `role=alert/status`；失败重试与取消必须可达。
- `StatusBadge` tone：true/done/completed/active/相关→success；false/failed/error/不相关→danger；in_progress/review/processing/进行中→info；skipped/unknown/待确认→warning，其余 neutral；实际 label 字典包含 `true:相关`、`false:不相关`、`unknown:待确认`、`todo:待完成`、`in_progress:进行中`、`done:已完成`、`skipped:已跳过`、`review:待复核`、`draft:草稿`、`demo:演示数据`。不适用资格/材料/排程的业务值时保留原语义，不能自行重写共享映射。状态颜色样式位于 `.status-badge--*`，白名单外值需业务说明。
- 加载不显示虚假结果；空状态区分无数据、无搜索结果、未登录、离线、未支持；不可用要说明原因，真实失败不能显示“暂无”；UNKNOWN、来源不完整、过期、stale、冲突、无命中等需要保留。

### 3.2 编辑、浮层与反馈

简单同一字段编辑参考 `AccountSettingsView.vue` 的 native `<dialog>`（`.nickname-dialog`，width calc(100% - 40px)，max-width360px、padding20px、radius18px、内部滚动）；这是已验收局部实现，并无通用 Modal 组件。较长表单或原文可使用 `AppBottomSheet`：`style.css .app-sheet` max-width520px、max-height min(76dvh,650px)，body max-height calc(76dvh - 78px)，底部 padding含安全区，顶部圆角22px，≤390px 左右14px。原有 window.confirm 和业务草稿守卫继续保留；对复杂跨页编辑不能为了简洁移入小弹窗、破坏上下文。尚无统一替代确认框、toast、日期选择器或焦点陷阱标准，必要时 A 协调，不各自造一套。

## 4. 交互与移动适配（已确认原则＋实码）

- 主操作突出，次操作降权；一屏可有多条业务行但不要全部强调。删除、解绑、撤销、退出、放弃草稿、正式确认按已有规则明确影响和授权，取消不写入；失败保留输入、回到可重试状态；保存成功反馈及跳转只对应本次有效操作，旧响应不得清除新内容。
- 支持从真实入口返回：使用 `from`/`formBatch`/事项 ID/课程上下文等已有参数。`router.ts` 的 `/plan/schedule` 与 `/cases/:id/schedule` 是重定向；兼容旧路径。不把 history.back 机械当作所有场景的返回策略。
- 日期：已确认首页中文年月日、24 小时时分、纯日期不跨日、带时区按工作台时区；其他业务日期显示可参照，但 D 的 `Asia/Shanghai` 网格、账户时区与截止/执行时段/课程周期必须保持实际语义。不凭视觉统一重算时间。
- `App.vue` 的 `app-shell--with-nav` 底部 padding `calc(74px + env(safe-area-inset-bottom))`；底栏 fixed z-index40、padding `6px 8px calc(6px + env(safe-area-inset-bottom))`，最大520px；仅欢迎/auth 当前隐藏底栏。`.page` 顶部安全区、100dvh；不要另建固定底栏或用硬编码屏高。浮动按钮/表单底部需实际检查不被导航、系统键盘遮挡；长内容内外滚动合理，横向溢出仅对必须横滚的表格/网格局部处理。`@media(prefers-reduced-motion:reduce)` 已降低动画时长，保留。
- 焦点：`style.css` 全局 focus-visible 为3px `rgba(16,183,150,.24)` outline、offset2px；输入有自身 focus；不要移除而无替代。使用真实 button、label、aria-label、disabled，注意键盘操作与长文本；安全区和点击范围不能仅凭截图认定通过。实际 Android 软键盘、遮罩、覆盖安装需要设备验收。
- 隐私文案根据真实数据流：例如 `PrivacyView.vue` 已说明完整本机课表与经同意发送并保存的占用时段、标识、版本区别；不承诺所有数据不上云、不将开发令牌描述为邮件服务。AI、来源上传、预览和正式写入应区分；诊断不包含个人资料、原文、令牌和原始异常。账户切换、owner/revision、来源引用、授权、安全门禁不因美化修改。

## 5. 工程复用与公共修改边界

| 类别 | 处理规则 |
|---|---|
| 可直接使用 | `style.css` 变量和公共类；`components/` 已有 props/slots；`mobile/public/assets/icons/` 与品牌；现有 router 的 `RouterLink`/路由上下文 |
| 可局部调整 | 所属页面/业务组件的 scoped CSS、结构、分组/可展开说明、业务操作排列；必要的小尺寸/长内容布局，保留实际行为；已有局部组件可在自己职责内复用 |
| A 统筹的公共文件 | `mobile/src/App.vue`、`router.ts`、`style.css`、`components/BottomNav.vue`、`AppHeader.vue`、通用组件及 A 已验收页面；`mobile/public/assets/brand/`、导航图标、`mobile/public/manifest.webmanifest`、`mobile/public/sw.js`、Android 工程配置。成员不自行修改；公共样式增量由 A 协调，既有 scoped 覆盖先考虑局部 |
| 跨模块安全/数据文件 | `core/http.ts`、`stores/account.ts`、`core/native/share.ts`、`core/native/reminders.ts`、`services/clientWorkspace.ts`、`services/privacyGuard.ts`、公共契约、迁移、权限、接口等。按正式责任与加强评审处理，不借 UI PR 顺手改 |
| 业务共享组件 | `CaseCard`、`TaskTimeline`/`TaskTimelineItem` 等已被 Home 复用；C/D 可在自身页使用，若要改共享实现需 A 确认并兼顾消费者。完整责任见 [责任表](FRONTEND_PAGE_OWNERSHIP.md) |

公共组件不满足需求时：提交现有路径/截图、真实场景、已有 props 无法解决之处、最小修改建议、涉及调用者与回归范围。A 与相关成员确认：局部 scoped 方案、可选 prop/slot 向后兼容扩展、或统一公共调整，指定唯一实施者。普通公共变更由一名未参与实施的 A/B 牵头人及受影响模块负责人评审；关系/权限/迁移/公共协议（含原生）按 A/B 共同协调确认及相关负责人评审。不要把新的业务组件直接放入通用目录并要求全员迁移。

## 6. 未统一细节与验收参考

- 已确认：品牌、整体信息层级、底栏及返回方向、材料/知识库命名及图标、公共页实际布局；详见 v1.2。
- 实码基准而非强制精确像素：以上 CSS tokens、已有组件大小、局部覆盖；可在本业务 scoped 内合理调整，不能新增全局设计系统。
- 待确认：每个业务页首屏/表单分组、复杂编辑方式、排程网格密度、跨模块入口优先级、是否需要新图标、新的通用弹窗或表单组件。必须根据真实截图讨论，不能把本文示例当作业务设计已定稿。统一新的触控最小尺寸、所有日期格式、弹窗焦点/无障碍标准等尚未形成单独正式规则；以可操作性测试及 A 决策为准。
- [参考截图索引](references/README.md)：工作台紧凑列表、个人中心分组、欢迎/认证独立表单、账户编辑、指南折叠、帮助诊断、关于页。截图来自已验收版本，不是全体业务页面的像素复制要求；第五轮隐私文字补丁以最终源码为准。

建议每个 PR 引用本规范与自己的已确认页面方案，逐项对照实际效果、真实流程和异常状态；不再为了统一视觉反复调整 A 已验收页面。
