# A 开发工作记录

本文件累积 A 的实际工作证据，不替代正式比赛报告或原始交互记录。

最新状态（2026-11-08）：RF-006 进行中；APK 构建证据已归档，A 已口述初步真机验证结果；设备与业务证据待补，新增登录状态保持问题待独立修复评审。暂不建议整卡进入待验收，不标记完成。以下按日期保留历史状态。

## 2026-11-05 · RF-006 Android 当前版本基线

### 1. 基本信息

- 项目：有绪 CampusWeave；旧工程名知事 RuleFlow 保留，本次不开展全局品牌迁移。
- 负责人：A。目标：取得当前源码第一次 Debug APK 构建证据，交付文件名为 `CampusWeave-debug.apk`。
- 状态：**受阻**。Web 构建及 Capacitor sync 通过，Gradle Wrapper 启动失败，未产出 APK；RF-006 整卡未完成。
- 分支：`chore/RF-006-android-baseline`。
- 源码基准 commit：`ac9e07ce6574d4ac8303319d65cb80f00f221c6a`；本次脚本和记录为未提交工作区差异，无 commit、push 或 PR。
- 依据：`AGENTS.md`、`README.md`、`docs/development/CONTRIBUTING.md`、团队执行计划第 10 节和首批任务 RF-006 卡。

### 2. 实际完成与未完成

- 构建前在真实仓库根目录确认 main / 上述 HEAD，工作区干净，无未跟踪文件；目标任务分支不存在，随后从该 HEAD 创建并切换。
- 历史评估基线 `c589990` 存在。与当前 HEAD 比较，仅新增 5 份文档：工作量评估、团队执行计划、首批任务、初赛计划书草稿、视频方案；源码和配置无变化。
- 前期只读检查发现 PATH Java 8、JAVA_HOME 指向 JDK 21，而另有可运行的 JDK 17；当时常见位置未发现 Android Studio/JBR 或 SDK。本次没有安装或配置 Android Studio，不宣称其已安装。
- 用户随后报告安装 SDK；本次实际核实 D 盘 SDK 组件存在。此次没有执行安装、升级或全局环境变更。
- 构建前 deliverables 下无 APK，Git 不跟踪 APK；新旧交付 APK 和默认中间 APK 均不存在，无旧 APK 被覆盖。
- 仅将脚本 Debug 交付文件名改为 `CampusWeave-debug.apk`，检查 diff 后执行一次构建；失败后没有重试、权限修改或源码修复。
- 尚未完成：Gradle 构建、APK 交付及真机安装/连接/分享验收。RF-001 独立维护，本记录不将其标为完成。

### 3. 技术说明

- Windows 10.0.26300.0；Node 24.18.0、npm 11.16.0；构建进程内 java/javac 实测均为 17.0.16。
- JDK：`C:\Program Files\Java\jdk-17`；SDK：`D:\Android\Sdk`。
- SDK Platform API 34 / Android 14 / Revision 3；Build-Tools 34.0.0；Platform-Tools 37.0.1；Command-line Tools 元数据 23.0。
- 项目 Wrapper 指定 Gradle 8.2.1，AGP 配置 8.2.1，compileSdk/targetSdk 34、minSdk 22，Java 编译级别 17。此次 Wrapper 未成功启动 Gradle，不能记录为 Gradle 运行验证通过。
- `scripts/build-android.ps1` → `npm.cmd run android:sync` → `vue-tsc --noEmit` → Vite → Capacitor sync → `gradlew.bat assembleDebug --no-daemon` → 复制交付 APK。
- 仅修改脚本复制目标文件名；默认输入仍为 `mobile/android/app/build/outputs/apk/debug/app-debug.apk`。未修改 applicationId、包名、Manifest、显示名称、资源源码、业务代码或 AndroidTest APK 名称。
- README 仍记载旧交付名，此次按授权范围未同步修改；当前交付名以脚本和本记录为准。

### 4. 问题与处理

- Java 来源冲突：仅在本次 PowerShell 构建进程设置 JAVA_HOME/PATH，使 java/javac 指向 JDK 17；不改用户或系统配置。
- 之前 SDK 缺失：本次已确认组件安装存在，并在构建进程设置两个 SDK 路径变量；未创建 local.properties。
- 本次阻塞：Wrapper 打开 `<USERPROFILE>\.gradle\wrapper\dists\gradle-8.2.1-all\d8pvvlun5bx6sdtwqhf8y9z4b\gradle-8.2.1-all.zip.lck` 时抛出 `java.io.FileNotFoundException`，原输出含“拒绝访问”；随后脚本抛出 `Android build failed (exit 1).`。
- 定位：失败发生在 Wrapper 缓存锁访问阶段，尚未进入 assembleDebug 任务，不是已证实的 Android 源码编译错误。执行环境对工作区外写入有限制，可能相关；未进一步验证操作系统 ACL 或文件占用，不能断言唯一原因。
- 处理结果：保留现场并停止。未删除锁文件、未重置缓存、未提权重试、未修改 Gradle/AGP/依赖版本。Vite 的 CJS Node API 弃用警告未阻止 Web 构建。

### 5. 测试与验证

在仓库根目录实际执行（环境设置仅限该 PowerShell 进程及子进程）：

```powershell
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-17'
$env:ANDROID_HOME = 'D:\Android\Sdk'
$env:ANDROID_SDK_ROOT = 'D:\Android\Sdk'
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"
java -version
javac -version
& .\scripts\build-android.ps1
```

| 项目 | 预期 | 实际 |
|---|---|---|
| Vue TypeScript | 无类型错误 | 通过；后续 Vite 已执行 |
| Vite Web 构建 | 生成 web-dist | 通过；178 modules transformed，built in 17.48s（仅该阶段工具输出，不是总耗时） |
| Capacitor sync | 复制资源并更新插件 | 通过；preferences 6.0.4，Sync finished |
| Gradle assembleDebug | 生成新 app-debug.apk | 未通过；Wrapper 访问锁文件失败，任务未执行 |
| 最终交付 | CampusWeave-debug.apk | 未生成；大小和 SHA-256 不适用 |
| 单测、instrumentation、真机安装/登录/网络/分享 | 后续验收 | 未测试 |

### 6. 过程证据与差异

- 原始命令及输出保留在本次 RF-006 Codex 会话中。未另存截图或录屏。
- 本地 PowerShell transcript：`.runtime/rf006/build-20261105-122654.log`（Git 忽略，不纳入提交）。该 transcript 未完整收录 native 工具输出，只能作为补充，不能作为完整构建日志；下列摘录来自实际工具输出并去除个人路径。

```text
vite v5.4.21 building for production...
✓ 178 modules transformed.
✓ built in 17.48s
[info] Found 1 Capacitor plugin for android:
       @capacitor/preferences@6.0.4
[info] Sync finished in 4.714s
Exception in thread "main" java.io.FileNotFoundException: <USERPROFILE>\.gradle\wrapper\dists\gradle-8.2.1-all\d8pvvlun5bx6sdtwqhf8y9z4b\gradle-8.2.1-all.zip.lck
Android build failed (exit 1).
```

- 失败后确认 `deliverables/CampusWeave-debug.apk`、旧名交付 APK、默认 app-debug.apk 均不存在。
- 预期 Git 差异：`scripts/build-android.ps1` 一行文件名修改，以及本记录新文件。Capacitor 的受跟踪配置无内容差异，无意外受跟踪源码变化；`git diff --check` 通过。
- 正常生成/更新内容：`mobile/web-dist`、Android assets、生成 config.xml 和 Cordova 插件目录；日志位于 `.runtime/rf006`，均受忽略规则覆盖。Android `.gradle` 已存在，未将其误记为本次新增。未清理任何产物或缓存。
- 性能、流量、模型 usage：未测量；无虚构耗时或 token 统计。

### 7. 评审与后续

- 待 A 核对记录；脚本局部修改由 B 或相关模块负责人交叉评审，尚未评审/验收。
- 下一步由 A 确认处理 Wrapper 缓存写入权限的方式，例如在获授权的执行环境复用现有缓存，或为构建进程指定可写的 GRADLE_USER_HOME；本次未实施。需考虑首次缓存填充的固定版本下载。
- 构建解除阻塞后记录真实 APK 大小/hash，再安排真机安装、后端可达地址/健康检查/登录、已有页面及冷/热分享文本、URL、图片/文件、多文件、连续分享。
- 由 C 核对分享业务，B/D 协助入口与网络；验证未确认不上传、取消恢复、成功仅清理对应快照、失败保留原因。设备/系统、样本、录屏和实际后端往返证据尚缺。
- 当前准确结论：完成一次构建尝试，Web 与同步成功，Android 构建受环境访问阻塞；不能宣称 APK 或 RF-006 已完成。

## 2026-11-06 · RF-006 构建恢复与 APK 核验

### 1. 基本信息与证据来源

- 负责人 A；分支 `chore/RF-006-android-baseline`；HEAD 实测仍为 `ac9e07ce6574d4ac8303319d65cb80f00f221c6a`。
- 状态：进行中；构建阻塞已解除，阶段性修改待评审，RF-006 整卡未完成。RF-001 状态不在本次更新范围。
- 普通 PowerShell 的执行过程和成功输出由 A 在本次会话提供；本次 Codex 未重新构建，仅实测 APK 存在性、大小、SHA-256 和 Git 差异并追加本记录。未提供完整成功日志文件位置，不虚构日志或截图。

### 2. 失败过程与恢复

1. 第一次 Codex 构建：访问 C 盘 Gradle 缓存锁文件被拒绝，assembleDebug 尚未执行。随后只读诊断确认锁文件存在且可读、CodexSandboxUsers ACL 条目仅有读取/执行权限，执行进程处于低完整性级别，缓存不在允许写入的工作区内；这些证据支持沙箱访问限制这一诊断。诊断时未发现相关 Java/Gradle/Studio 进程，但不能据此断言失败当时没有占用。
2. A 补充报告：第二次尝试 D 盘独立缓存时，Gradle 下载约 50% 后报 `java.net.SocketException: Connection reset`。本次未复现或测量下载比例，未删除/迁移该缓存。
3. A 补充报告：后续验证 C 盘已缓存的 Gradle 8.2.1 可使用 JDK 17 正常启动；随后在普通 Windows PowerShell 复用 C 盘缓存，完成构建。未通过修改源码、升级依赖或删除锁文件解决问题。

### 3. 成功构建环境与命令

- A 报告：Windows；JDK 17.0.16；SDK `D:\Android\Sdk`；Gradle 8.2.1；GRADLE_USER_HOME 为用户 C 盘目录 `<USERPROFILE>\.gradle`（记录去除个人用户名）。
- 项目既有 AGP 8.2.1、compileSdk 34、Build-Tools 34.0.0；此前已核实 SDK Platform 34。此次没有安装或升级依赖。
- A 实际在仓库根目录执行的命令：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\build-android.ps1"
```

- Web 构建、Capacitor sync 均通过（A 提供结果）；Gradle 输出如下。6m 39s 仅为该 Gradle 输出中的时长，不作为整个任务或全部尝试的总耗时。

```text
BUILD SUCCESSFUL in 6m 39s
108 actionable tasks: 108 executed
```

### 4. APK 实测证据

仓库根目录为 `<PROJECT_ROOT>`。以下两个文件均由本次只读检查确认存在：

| 文件（相对仓库根目录） | 字节数 | SHA-256 |
|---|---:|---|
| `mobile/android/app/build/outputs/apk/debug/app-debug.apk` | 9622439 | `7B1E747E1DC85F2ED5BC7D8EF48F8E19BCEF760E270FDBD58AA5410ED4473C75` |
| `deliverables/CampusWeave-debug.apk` | 9622439 | `7B1E747E1DC85F2ED5BC7D8EF48F8E19BCEF760E270FDBD58AA5410ED4473C75` |

- 使用 `Get-Item` 和 `Get-FileHash -Algorithm SHA256` 实测；哈希一致，确认交付 APK 与当前原始构建输出字节一致。结合 A 的执行记录作为此次构建证据，未将哈希比对扩大为运行功能验收。
- APK 来源版本标记为上述 HEAD 加未提交的交付文件名补丁；不能描述成已提交的新源码版本。

### 5. Git 差异和警告

- `git status`、`git diff`、未跟踪文件清单确认：仅 `scripts/build-android.ps1` 一行交付文件名变更，以及新增的 `docs/development/records/A.md`；没有意外受跟踪源码/配置内容变化。
- `git diff --check` 退出码为 0。两个 APK 均被 Git 忽略，未暂存 APK、SDK、缓存、中间产物或私人环境数据。
- Git 曾提示两个 Capacitor 生成 Gradle 配置的 LF/CRLF 转换；没有内容差异，本次未修改换行配置。
- A 报告构建有 flatDir、SDK XML 版本及 Java 过时 API 警告，但构建成功。当前没有证据表明这些警告阻塞本次 APK 交付；因未取得完整警告上下文，不认定它们无运行风险，也不据此自动升级或修复。

### 6. 未测项目、评审与后续

- 真机安装、登录、后端通信、系统冷/热分享链路、取消恢复及上传确认：未测试。单测、instrumentation 测试、设备兼容性及性能/流量：本次未测试；无 AI token usage 统计。
- 已具备提交阶段性 commit 的产物证据和最小改动范围；提交范围应仅为脚本与本工作记录，待 A 审核，B 或相关模块负责人交叉评审仍未完成。本次未 commit、push 或创建 PR。
- 下一步确认测试设备和可达后端地址，使用该哈希对应 APK 安装，记录登录/网络/冷热分享等场景及失败证据。APK 构建成功不等于 RF-006 完成。

## 2026-11-08 · RF-006 人工真机结果补录与登录问题登记

### 1. 基本信息与证据边界

- 负责人及操作结果提供者：A。本节日期为补录日期，各场景实际操作时间和次数未提供。
- 当前分支 `chore/RF-006-android-baseline`，阶段性 commit `1d7a2cd5b8094be11e5717a1b0d98958295ba42f`；此前 APK 构建失败、下载中断、成功及哈希记录保留不变。
- A 报告使用 `CampusWeave-debug.apk` 在真实 Android 手机上测试，电脑本地 FastAPI 后端通过 USB + adb reverse 与手机连接。APK 文件证据引用上节；本轮未从设备读取安装包哈希，也未独立核对运行后端的 commit、数据库路径或完整启动参数。
- 本节真机结果来自 A 的人工操作口述，不是 Codex 本轮重新运行的测试。未提供设备型号、Android/WebView 版本、截图、录屏、详细请求日志或样本清单；不声称这些证据已存在。不记录账户、凭据、性能、流量或 AI token usage。

### 2. 实际验证结果

| 场景 | A 提供的实际结果 | 本次记录结论与边界 |
|---|---|---|
| 安装与启动 | Debug APK 成功安装并启动 | 按人工口述记为该设备上的安装/启动通过；不是多设备兼容验收 |
| 电脑后端健康 | FastAPI 启动成功，GET /health 返回 HTTP 200 | 按口述记为健康检查通过；未取得原始响应或日志 |
| USB 后端连通 | adb reverse 后 App 显示已成功连接后端 | 按口述记为该连接方式下连通通过；不外推 Wi-Fi 或其他网络 |
| 登录与基本功能 | 账号登录、基本功能可以使用 | 初步体验通过；具体功能清单、请求响应和数据核对未提供，不代表完整业务回归 |
| 网页链接分享 | 从其他 App 分享，接收正常 | 初步接收通过；不能推断网页抓取、分析、Evidence 或 Case 数据一致性通过 |
| 图片分享 | 从相册分享，接收正常 | 初步接收通过；不代表所有图片格式、OCR 或上传解析通过 |
| 文件分享 | 文件管理器分享 PDF、DOCX 等测试文件，接收正常 | 仅确认口述中的 PDF、DOCX 接收；“等”不作为其他格式已验收的依据 |
| 取消当前导入 | 用户观察未发现异常 | 初步观察通过；未核对服务器是否新增记录、原生队列/文件是否按指定 ID 清理 |
| 冷启动、热启动、连续分享 | 均实际测试，用户反馈正常 | 初步场景观察通过；启动方式、连续分享次数、顺序及队列 ID 未提供 |
| 后端停止及恢复 | 停止后端尝试导入，恢复后端后重试，用户反馈正常 | 初步恢复观察通过；不等于测试了所有断网情况或已证明重试幂等、无重复数据 |
| 登录状态保持 | 后端持续运行，关闭并重开 App 后经常需要重新登录 | 已发现体验问题，未通过；详见独立问题条目 |

### 3. 对照验收卡仍需补充的检查

- A 补设备型号、Android/WebView 版本、实际 APK/后端版本对应关系、测试日期、连接方式和合成样本标识；按场景保存脱敏截图/录屏及必要请求状态。现有构建日志不能替代真机证据。
- 纯文本分享、单次多文件 SEND_MULTIPLE 未单独确认，记为待核实，不能用连续分享代替多文件测试；未列明的格式、MIME、权限拒绝和大小边界不判通过。
- “未确认不上传”、成功后仅清理本次快照 ID、失败保留具体原因和原始待处理内容，尚缺少针对性观察及日志，待验证。取消未见异常不能代替这些安全与恢复要求。
- C 协助核对分享后的来源/附件、实际保存与解析结果、Evidence/Review/Case 关系、账户归属，以及恢复后重试有无重复或部分写入；服务端持久化与业务数据一致性尚未确认。
- B/D 按原分工协助相关页面及网络；不把初步登录/接收观察扩大为所有模块已回归。上述补测、单测和 instrumentation 本轮未执行。

### 4. 独立问题：Android App 重新启动后无法可靠保持登录状态

**用户现象：**后端持续运行时，关闭并重新打开 App 后经常需要重新登录。发生次数、后台停留时间、退出方式与设备日志尚未提供；不写成每次必现。

**已确认源码缺口（依据上一轮只读检查）：**

- `mobile/src/core/http.ts` 的 access/refresh token 仅在 JavaScript 模块变量中；`setSession` 只赋值，未发现安全持久化 refresh token 的机制。
- `mobile/src/stores/account.ts` 的 Pinia user 初始为 null；`mobile/src/main.ts` / `App.vue` 未发现启动时恢复认证会话的流程。
- 现有刷新由受保护请求返回 401 且内存 refresh 非空触发；进程或 WebView 重建后，内存令牌消失，无法依靠此流程恢复。
- `server/app/auth.py` 的 refresh token 默认有效期为 30 天，access token 为 15 分钟；服务端会话仍有效并不意味着客户端还持有凭据。
- 上轮对照本地 origin/main `ce597a1015bc58bc500abc01b65b777b4070d03c`，认证核心没有已有修复；本轮未联网或同步 main。

**尚未确认：**每次现象是否伴随进程结束或 WebView 重建；划掉任务与后台返回是否相同；是否发生刷新请求、网络失败或服务端拒绝。缺少设备生命周期和脱敏网络证据，不能把客户端缺口认定为所有发生实例的唯一原因，也不能认定是后端故障。

**建议归属与修复边界：**由 A/B 公共技术负责人协调独立修复任务及实施者，A 负责复现和真机回归，B 参与账户隔离/退出清理评审，非实施者交叉审查。单独评审安全凭据存储、启动恢复、刷新令牌轮换与持久化、网络失败重试、主动登出及并发恢复行为；不得将长期凭据直接写入 Web localStorage，不能把普通 Preferences 等同于安全凭据存储。优先限定认证与必要的原生存储接入，不借此修改其他业务、品牌或数据库结构；如需后端协议变化，另行说明兼容性与验证范围。

本问题未修复。本轮只登记，不把后续修复混入此前 APK 构建成果，不安装插件、不重建 APK。

### 5. 状态建议与下一步

- 建议 RF-006 整卡暂保持“进行中”，本次人工验证记录交 A 审核；暂不进入整卡“待验收”，更不标“已完成”。安装/连接和分享入口已有实际进展，但原卡要求的设备证据、多文件、授权与快照清理、失败原因及分享后业务核对仍未齐全；登录状态保持是额外发现、需跟踪的体验缺陷。
- 登录保持问题不否定已报告的安装、连通和初步接收结果，也不替代原卡剩余检查。后续独立修复或明确验收处置后，再结合 C 的数据核对与设备证据评估状态。
- 最小后续：A 补环境/场景证据并区分后台、划掉任务、进程终止的复现；C 核对导入数据与重试一致性；A/B 确认认证修复边界和回归用例。日志仅记录请求路径、状态码、生命周期及凭据是否存在，不保存完整 token、密码或 Cookie。
- 本轮仅更新本记录；未操作手机/后端、未修改真实账号或数据库、未执行构建或测试、未 commit/push/创建 PR。RF-001 和其他任务状态不作调整。

## 2026-11-10 · A 统一集成基线与自动回归

- 范围：A 的构建与集成验收。基线 main `d1d8647beb6710b4e51877b18354399da3077d7c`，工作分支 `chore/a-integration-baseline-20261110`。未修改 B/C/D 业务代码或安排其他成员工作。
- 原 A.md 与 stash 逐字节一致后保留，本节仅追加；原 Android 分支、独有提交和 stash 未动。当前记录尚未提交。
- 将 scripts/build-android.ps1 的交付名称统一为 CampusWeave-debug.apk，README 同步；包名、插件协议、依赖锁文件未变。
- 主线包含通知附件填表、来源移交基线测试和 RF-043 修复；合并不等于完整业务闭环或团队签认。日历网格仍按演示能力管理。
- 环境恢复：离线 npm ci 缺缓存失败，联网恢复后发现开发工具缺失，显式 npm ci --include=dev 成功。未升级依赖；npm 审计报告 16 项（9 moderate、4 high、3 critical），未做 audit fix，实际影响待审查。
- 后端：server/.venv/Scripts/python.exe -X utf8 -m pytest server/tests -q -p no:cacheprovider --tb=short --disable-warnings，223 passed、5 warnings。隔离数据库及合成资料，无真实模型调用；最初受限环境挂起进程已清理，以成功重跑日志为准。
- 前端：npm.cmd --prefix mobile test，21 文件、114 passed。类型检查、Vite 生产构建（200 modules）及 Capacitor sync 通过。首次缺工具失败未当通过结果。
- 日志：.runtime/a-integration-20261110/backend-verified.log、frontend-tests.log、android-build.log、gradle-retry.log（均忽略，不提交）。初次 Gradle 进程结束但无结果，故单独离线重试 assembleDebug；一次日志相对路径错误在执行前纠正。
- 旧 APK 已备份到 .runtime/a-integration-20261110/previous-CampusWeave-debug.apk，SHA-256 为 7B1E747E1DC85F2ED5BC7D8EF48F8E19BCEF760E270FDBD58AA5410ED4473C75。
- adb devices 未发现连接设备；本轮未安装或操作手机，未运行 instrumentation/浏览器真实 API 恢复链。现有页面脚本依赖另一工作区 Python 路径，未冒充本轮已验。
- 待设备验收：记录设备/系统/WebView、APK 与后端版本；安装与登录；后台返回/划掉任务/进程重建后的登录保持；冷热/文本/多文件分享；未确认不上传、取消和按快照清理、失败重试与重复数据。登录内存凭据缺口仍未修复，RF-006 保持进行中，公共凭据方案待评审，不用 localStorage 存长期凭据。
- 本轮不 commit/push；交叉评审和真机验收未完成。

### 本次 APK 结果

- Gradle 离线重试 BUILD SUCCESSFUL，108 tasks（66 executed、42 up-to-date），2m18s；随后按脚本相同目标手动复制新 APK。首次完整脚本未取得成功结论，成功结果来自单独 Gradle 重试。
- 路径：deliverables/CampusWeave-debug.apk；大小：9947205 字节；SHA-256：82356ABC5CED723AFC10789CEC178A0C10B2C0FE09006920C4AE2AF6CE6F4CBC。来源：d1d8647 加本轮 A 脚本/文档修改，未提交；不是签名发布版。
- flatDir、SDK XML、Vite CJS 等警告保留；构建成功不代替真机验收。


## 2026-11-12 · RF-006 人工验收补录与定向定位

### 证据与版本
- 本节依据用户本轮真实反馈补录，具体设备型号、Android/WebView版本、各场景操作时间未提供。截图曾在其他聊天提供，本仓库未取得，待归档，无虚构路径。
- 当前分支 chore/a-integration-baseline-20261110，HEAD d1d8647；本地 main/origin/main 相同。远端查询被本机代理 127.0.0.1:7897 连接失败阻断，不能保证远端无新提交。本地未发现后续修复 commit。
- 原 README、构建脚本修改及未跟踪 A.md 保留；本轮仅追加本文件。实际 APK SHA-256 再核对为 82356ABC5CED723AFC10789CEC178A0C10B2C0FE09006920C4AE2AF6CE6F4CBC，与用户测试包一致。安装到手机的包未独立提取核验。
- 历史后端223/前端114通过及构建成功只引用上一节，本轮未重跑。用户报告 server/.venv/Scripts/python.exe 启动、adb reverse 8000连接，health 200，mode=v2/backend_mode=real/analysis=local-text-only/ai.configured=false；不视作在线AI验证。

### 人工观察结果
- 初步通过：安装、启动、登录及后端页面；短时间后台返回保持登录；纯文本分享进入正确确认页；冷启动重新登录后待导入内容保留；删除重复文字后保存一条来源；分析完成并显示“已建立证据”；结果页打开并完成正式事项创建；后续一次热启动文本分享正常。
- 未通过：BUG-A01 划掉任务后重开需登录；长后台偶发失效，时长未知。BUG-A02 一次冷启动输入框出现三份相同文字，来源预览数量为1，不能写成三条服务端来源。
- ISSUE-A03 旧账号不可用，新注册账号可登录，具体错误响应未提供；原因未定。
- UX-A04 结果页过长、层级不清、技术信息多；未阻断创建，列后续交互待办，本轮不改UI。
- 未测或证据不足：设备/系统版本、长期后台边界、此次多文件/文件/图片/链接、权限拒绝、未确认零上传、按ID清理、失败重试幂等、服务端来源/证据/正式事项关系与账户隔离。界面显示与人工创建成功不能替代数据库一致性验收。RF-006 保持进行中。

### BUG-A01 定位与最小方案（未实施）
- mobile/src/core/http.ts: access/refresh是模块变量；setSession只赋值，401刷新依赖内存refresh。stores/account.ts初始化user=null；main.ts/App.vue未发现启动恢复。因此进程/WebView重建必失去客户端会话，这是明确代码缺口，与短后台正常、划掉重开失效相符；尚无生命周期和脱敏网络证据证明每次现象唯一根因。
- 最小候选：Android Keystore保护的refresh凭据保存，启动时单次恢复/刷新并恢复user，access仍在内存；轮换后原子更新、退出/撤销清理、离线失败与无效凭据分开处理。先核定现有登录/刷新响应是否足够，不默认改服务端协议或数据库，不用Web localStorage/普通Preferences裸存长期令牌。
- 回归：进程重建、后台超access时限、并发恢复/401、轮换写入失败、断网重试、撤销/退出/换账户、恢复期间系统分享保留。只记录生命周期、请求状态、凭据存在与否，不记录凭据值。
- A下一项优先任务：提交“Android安全会话恢复”最小技术方案评审，再实施；涉及公共认证生命周期、原生安全存储及账户隔离，须按A/B公共技术与相关负责人交叉评审规则确认，非A自行签认。本轮未安装依赖、未改认证业务。

### BUG-A02 定位与最小方案（未实施）
- ImportView.vue:20/26–38：shareIds/readingShared是组件局部状态；onMounted及share查询变化读取原生队列，以ID过滤后直接追加draft.text。draftStore.ts的Pinia草稿跨页面挂载保留，而已读ID不随草稿保留；离开再进入时旧队列可再次追加。队列仅保存成功或主动丢弃后清理。这是可推导的重复追加路径，尚未真机稳定复现本次三份文本。
- loadShared先追加文本，再await读取文件，最后登记ID；混合分享文件读取失败时ID未登记，重试可能再次追加文本。
- ShareReceiverActivity.onCreate不检查重建状态，onNewIntent也enqueue；每次生成新UUID。PendingImportStore.append直接追加，缺少同一次投递恢复幂等保护。原生重建/重复投递是另一待验证路径，不可用内容相同一律去重（用户可能主动再次分享相同内容）。
- App.vue启动及pendingImportsChanged都会导航，需结合页面重挂载事件核实；插件事件本身只通知，不直接追加文本。draftStore对整个非空text始终生成一条来源，故预览1不能证明原生队列只有1项，也不能证明服务端重复创建。
- 最小候选：让已吸收的队列ID与草稿同生命周期管理，读取/合并失败保持一致，保存/取消仅确认对应ID；原生投递去重单独验证后再改。不提前清队列、不按文本hash吞掉新分享。
- 回归：一个队列ID反复读取/页面重挂载/登录往返不重复；不同ID相同文字保留；混合文件读取失败后重试；保存清理失败后重试；连续新分享与按快照清理；Activity重建与冷/热分享。修改涉及分享协议/消费确认时先评审并运行原生及移动端相关测试。本轮不宣布修复。

### ISSUE-A03 安全检查
- 只读源码与文件元数据，未连接SQLite、读取账户记录、输出密码/token/Cookie/资料或执行初始化/迁移。
- settings.py默认real数据库为server/data/ruleflow.db；DATABASE_PATH覆盖，显式相对值按启动cwd解析；DEMO_MODE选择另一数据库。当前检查进程未设置这三个路径/模式环境变量，不能据此推出用户服务进程环境。
- 实际存在server/data/ruleflow.db（536576字节，检查时mtime 2026-11-11 11:05:20）及.runtime/http-smoke/ruleflow.db（536576字节）。不以大小相同认定内容相同。
- android-usb-test.ps1 Server指定.runtime/android-usb/ruleflow.db；start-deepseek-backend.ps1指定.runtime/deepseek/server/ruleflow.db。本次未在这些位置找到ruleflow.db。Python解释器一致不代表数据库路径一致；health real也不指明具体数据库。
- USB脚本每次生成refresh pepper会影响旧会话，但密码验证采用Argon2，不能用pepper变化解释旧账号密码登录失败。需核对原/本次启动方式、进程实际DATABASE_PATH与登录错误码；仍不读取真实账户内容。本轮无账号丢失或库损坏结论。
- 顺带发现USB脚本Prepare仍复制旧名Zhishi-RuleFlow-debug.apk，与当前构建目标名不一致；登记A脚本兼容待办，勿用Prepare选错旧包，本轮不改脚本。

本轮仅记录与只读定位，无业务改动、构建、测试、提交、推送或PR；未修改其他成员记录或任务安排。

## 2026-11-12 · RF-006 Android安全会话恢复本地实现

- 基线仍为 chore/a-integration-baseline-20261110 / d1d8647。本地没有用户提及的a408d0a；远端代理连接失败，fetch提权首次审批超时，未合并新主线。原README/构建脚本修改及既有A.md保留。未提交、推送、创建PR。
- 根因沿用前述定位：内存token和无启动恢复；服务端access为15分钟，refresh默认30天，refresh撤销同family旧会话并轮换。服务端数据库、Pepper变化会令旧会话无效，不由客户端绕过。
- 实现文件：core/http.ts、core/native/credentials.ts、stores/account.ts、main.ts；原生SessionVaultPlugin.java及MainActivity注册；core/session.test.ts、stores/account.session.test.ts。
- 原生存储：AndroidKeyStore的RSA-2048私钥不导出；RSA/ECB/PKCS1Padding仅包裹每次随机生成的AES-256密钥，AES/GCM/NoPadding认证加密refresh正文；AtomicFile写入noBackupFilesDir，现有allowBackup=false保留。仅持久化密文和包裹密钥，不持久化access，不使用Preferences明文。读不到密钥、密文损坏时清理并报告重新登录；写入失败明确报错。清理删除专用密钥，应用清数据后无恢复来源。
- 方案取舍：Keystore直接AES需要API23；为保留minSdk22采用标准JCA混合加密调用，无手写密码算法、无新依赖。代价是本项目负责文件格式/异常恢复及旧设备兼容验证；不是经过独立密码学审计的通用保险库。RSA旧API有弃用编译提示。参考Android官方KeyGenParameterSpec API文档：https://developer.android.com/reference/android/security/keystore/KeyGenParameterSpec 。上线前重点评审API22实际provider行为、无备份目录及OEM迁移、密钥失效处理。
- HTTP：保留现有协议/单飞刷新；比较请求发出时access避免迟到401再次轮换；epoch防止退出后迟到结果发布会话；凭据写操作串行；先可靠保存轮换结果再发布access；网络/429/5xx保留凭据，明确401清理；启动恢复单飞，使用account/settings恢复id/email后才设置user。恢复刷新和身份请求有15秒超时。Web保持内存会话，无持久化。
- Account：退出立即清空身份和关联UI状态；操作序号阻止迟到恢复覆盖退出/新登录；保持原owner workspace退出删除语义。启动在路由挂载前恢复会话，失败仍挂载应用，错误放入account.error。未修改分享或页面布局。
- 验证：npm.cmd --prefix mobile test -- src/core/session.test.ts src/core/http.test.ts src/stores/account.session.test.ts src/stores/dashboard.test.ts src/features/imports/batchStore.test.ts：5文件25通过。包括登录保存/保存失败、重新读入与身份、轮换、并发401、网络/429/500、401清理、密钥错误Mock、退出迟到响应、账户隔离。npm.cmd --prefix mobile run build：最终vue-tsc/Vite通过（201 modules）；中途account括号错误经类型检查发现并修正。git diff --check最终通过。
- Android：JDK17/既有SDK，gradlew.bat compileDebugJavaWithJavac --offline --no-daemon，初次缓存锁拒绝访问，提权重试BUILD SUCCESSFUL，46 tasks，1 executed。仅Java编译，无新APK打包；已有deliverables/CampusWeave-debug.apk仍是旧基线，不可用于验证本修复。
- 未验证：Android22及现代系统真实加解密、密钥失效/密文损坏/备份恢复/清数据、进程重建、后台长驻、真实服务器轮换及原生桥错误。Mock不是Keystore或真机验收。本轮未跑分享全套/后端全量测试，未操作真实账号或数据库。
- 保留协议边界：服务端已轮换但响应丢失、或轮换成功后本机无法可靠保存，可能必须重新登录；不重用旧refresh、不改服务端协议。若设备存储及Keystore清理同时失败，只能明确报错，不能保证跨进程清理成功。稳定数据库与Pepper是跨服务端重启保留会话的前提。
- 待交叉评审：上述加密封装及API22兼容、存储失败与退出清理、启动错误体验、与a408d0a及后续主线的定向兼容；之后单独打包并做Android会话恢复真机回归。RF-006不标完成。

## 2026-11-12 · RF-006 定向代码评审与小修复
- 基于当前diff及新增文件审查，保留全部既有未提交内容，不重新设计认证或改服务端。
- 已修：SessionVaultPlugin原先只检查主文件存在，会跳过AtomicFile旧式.bak恢复；现允许readFully恢复备份。写入增加显式fd.sync及读回字节一致性检查，避免仅凭finishWrite返回判成功；写入异常仍调用failWrite。GCM显式指定SecureRandom生成12字节nonce及128位认证标签，与读路径一致。
- 已修：http.apiBlob原先仅在响应头时检查epoch；读取body期间退出仍可能返回旧账户blob，现读取完成再次检查，新增回归。
- 已修：启动恢复失败没有应用内自动重试触发；main增加online事件，仅对网络/Abort/429/5xx恢复失败触发恢复；store记录retryable并在登录/退出清零，成功清除旧错误，损坏凭据不自动重试。NETWORK_ERROR作为客户端错误码保留。后端恢复但没有online事件时可重开App重试，不声称后台持续探测。
- 审查结果：凭据写操作串行，epoch和store操作号防迟到写回；身份完成前user为空；Web不写原生存储；owner workspace删除语义保留。未发现明文进入日志/普通持久化，异常仅固定文案。密钥和密文清理同时失败仍须报错，不能保证故障存储跨进程恢复状态。
- API22调用路径使用KeyPairGeneratorSpec/RSA Keystore及软件AES-GCM，未误用API23 Keystore AES生成。JCA调用检查和编译不等于设备验证。官方核对：https://developer.android.com/reference/android/security/KeyPairGeneratorSpec 、https://developer.android.com/reference/android/util/AtomicFile 。noBackupFilesDir及allowBackup=false保留，OEM备份迁移仍待实测。
- 本轮受影响测试：npm.cmd --prefix mobile test -- src/core/session.test.ts src/stores/account.session.test.ts src/core/http.test.ts，3文件24通过；较原测试新增blob迟到、恢复重试、重试标志退出清除及损坏凭据不重试。未重跑无影响的dashboard/batch测试，沿用此前通过记录。
- Android compileDebugJavaWithJavac --offline --no-daemon：BUILD SUCCESSFUL，46 tasks/1 executed；保留flatDir、SDK XML、弃用API警告。原生失败注入、磁盘回滚、API22与现代设备加解密、杀进程恢复仍未真机验证。
- 协议限制不变：refresh已轮换但响应丢失可能需重新登录；Pepper/数据库变化也可使会话失效。本轮未改协议。
- 已具备生成用于定向真机验证的Debug APK的本地条件，不代表发布放行；本轮未打包APK、不提交/推送/PR。

## 2026-11-12 · RF-006 修复后 Debug APK 完整构建

- 源码分支：chore/a-integration-baseline-20261110；HEAD：d1d8647beb6710b4e51877b18354399da3077d7c，加当前未提交的安全会话恢复与评审小修复。不是纯HEAD构建，不声称已合入远端。
- 构建前后git status清单一致：6个已跟踪修改（README、MainActivity、http.ts、main.ts、account.ts、build-android.ps1），5个未跟踪文件（本记录、SessionVaultPlugin、credentials封装和两份session测试）。现有成果保留，无额外业务或服务端修改；清单位于.runtime/rf006-session/build-package/status-before.txt、status-after.txt。
- 旧交付包9947205字节，SHA-256：82356ABC5CED723AFC10789CEC178A0C10B2C0FE09006920C4AE2AF6CE6F4CBC。构建前复制到.runtime/rf006-session/build-package/previous-CampusWeave-debug.apk，哈希已核对。
- 构建命令：仅本次进程设置JAVA_HOME=C:\Program Files\Java\jdk-17、ANDROID_HOME及ANDROID_SDK_ROOT=D:\Android\Sdk，前置对应bin至PATH，然后执行 & scripts/build-android.ps1。使用已有Gradle缓存并获得提权执行授权以避开已知缓存锁限制；未改全局配置、未清缓存、未加-WithTests。
- 实际结果：vue-tsc/Vite生产构建通过（201 modules），Capacitor sync通过，Gradle assembleDebug BUILD SUCCESSFUL in 32s；108 tasks：25 executed、83 up-to-date。完整脚本退出0；日志.runtime/rf006-session/build-package/build.log。
- 新包：deliverables/CampusWeave-debug.apk；大小：9894916字节；SHA-256：65BA36FE4CF44EB4685A18557AA38524566A020E787BBFF82038B9656A45DF9A。与mobile/android/app/build/outputs/apk/debug/app-debug.apk SHA-256相同，与旧包不同，确认交付目标已更新。
- 用途：RF-006安全会话恢复修复后的Debug真机测试包，已具备安装测试条件；尚未安装到手机或操作真实账户，不宣称会话恢复/API22/真机验收通过。
- 未重复单元测试，未改服务端、数据库、协议，未提交/推送/PR。保留构建过程Vite/flatDir/SDK相关警告，不以构建成功取代设备验证。

## 2026-11-12 · BUG-A01 新版 APK 人工真机回归未通过，暂缓处理

- 证据来源：A 本轮提供的真实人工真机反馈，非 Codex 本轮重新操作设备。设备为三星手机，具体型号、系统/WebView版本及操作时间未提供；设备品牌仅为测试环境信息，不作为失败原因。截图/日志未取得，不虚构证据路径。
- 测试版本：据A反馈为本轮新版APK，构建证据沿用上一节：deliverables/CampusWeave-debug.apk，SHA-256为65BA36FE4CF44EB4685A18557AA38524566A020E787BBFF82038B9656A45DF9A。本轮未从设备提取安装包独立核验。

| 场景 | 人工实际结果 |
|---|---|
| 正常安装和登录 | 通过 |
| 从最近任务划掉后重新打开 | 失败；未保持登录，直接进入登录页面 |
| 强行停止后重新打开 | 失败；未保持登录，直接进入登录页面 |
| 其他恢复场景 | 尚未验证 |

**BUG-A01 当前状态：代码修复已实施，但真机回归未通过，原因待定位。** Android安全会话恢复代码已实现、已有自动化测试通过，但不能据此标记问题已修复。具体失败环节尚未定位，不归因为三星设备。

按A明确要求，本问题暂缓继续修复，转入后续待办；保留已有代码、测试结果和新版APK构建证据，不回滚、不继续反复尝试修复、不扩展到其他模块。RF-006整体仍未完成验收。

本轮仅追加本记录，未修改代码、运行测试或构建、操作设备、提交、推送或创建PR。停止BUG-A01相关工作，等待A的下一项任务。

## 2026-11-19 · 恢复持续开发记录与归档后成果补录

### 记录恢复与当前状态

- 本节为恢复当日补录，不改写此前开发过程。历史正文恢复自本地 `.runtime/a-archive-20261112/original/docs/development/records/A.md`；原始备份未修改，另有 `backup/A-rf006-unverified-20261112` / `344d2cc` 开发快照。此前“未提交”等描述是各节当时状态。
- 本文件恢复为 A 持续维护的正式开发工作记录；后续任务在此增量追加，供比赛技术报告、开发文档和测试文档引用，不再作为临时文件归档后停止维护。开头的 2026-11-08 状态保留为历史描述，当前状态以本节及后续记录为准。
- RF-006：已有开发、自动化测试及 APK 构建证据，但 BUG-A01 划掉任务/强行停止后重开均未保持登录，真机验收未通过，仍未完成。认证修复仅在归档快照中，本次没有恢复未验收代码。
- UX-A04 仍为已登记、尚未实施的页面体验问题。2026-11-18 定向核对复用了历史记录和代码；仅给出结果页信息分层建议，没有实施或新增测试，不计为功能交付。

### RF-007 FileProvider 权限收窄（2026-11-18 成果，今日核实补录）

- 实际提交：`704a620988101119433c6f6105d09a1760f9c85f`，分支 `fix/RF-007-fileprovider-roots`；[PR #20](https://github.com/Hanxx1/RuleFlow/pull/20) 已于北京时间 2026-11-18 21:24 合入 main，合并提交 `a7d59866197782d04cf2dbcd7031f8f16d7566c9`。本轮通过 GitHub PR 元数据及本地提交差异核实，不把合并等同于整卡验收。
- 修改 `mobile/android/app/src/main/res/xml/file_paths.xml`：移除整个 external/cache 根目录的共享配置，限定为应用外部文件目录的 `Pictures/`（相机输入）和缓存 `exports/`（输出文件）。未扩大为文件导出或提醒完整业务实现。
- 修改 `ShareReceiverInstrumentedTest.java`：合成分享文件改放 `cache/exports/`；新增 `providerRejectsFilesOutsideExportDirectory`，断言缓存根目录下、导出目录外的文件无法生成 FileProvider URI。该提交共 2 文件，14 行新增、4 行删除。
- 测试证据核实（2026-11-19）：根据 A 提供的位置读取本地 `<PROJECT_ROOT>/../rf007-adb-instrumentation.log`，确认 AndroidJUnitRunner 对 `ShareReceiverInstrumentedTest` 输出 `OK (4 tests)`；四项均有成功状态，分别为原始文件路径拒绝、多文件 ContentResolver 读取与快照清理、URL 离线入队、导出目录外文件拒绝。保留此前 ADB 真机仪器测试四项通过的结论；本轮仅复核日志，未重新运行测试。日志本身未记录设备型号、完整启动命令或安装包哈希，不能据此独立绑定具体设备及 APK/提交版本，也不外推完整文件输出、提醒或 RF-007 整卡验收通过。原始日志留在本地，不纳入公开提交。

### 本次公开内容检查与差异边界

- 历史正文仅将一处个人项目绝对路径替换为 `<PROJECT_ROOT>`，不改变历史事实；原始备份保留原文。通用 JDK/SDK 环境路径、公开文档链接、提交 SHA 和 APK 哈希作为技术证据保留。
- 检查未发现真实账号邮箱、密码、Token/Cookie 值、设备序列号或私人业务资料。文中的 token 等为技术名称，三星为历史环境品牌描述，不是唯一设备标识；未引入原始日志、数据库或上传资料。
- 本轮仅恢复和追加 A.md，未改 B/C/D 记录、业务代码或原始备份。独立分支 `docs/RF-006-restore-a-record` 从已合入 PR #20 的 `704a620` 工作分支建立；尚未提交或推送，待 A 检查差异后确认。

## 2026-11-24 · RF-051 服务端停写备份与隔离恢复

- **负责人及基线**　A。`git fetch origin` 更新远端跟踪引用至 `9a2bd4199eeef389be98724a46a5e79cf4c9ad8a`。执行 `git worktree add --no-track -b feat/RF-051-server-data-backup ../rf051-server-data-backup origin/main`，核实新工作树 HEAD 与该 SHA 一致、状态干净后开工。原 UX-A04 工作树的 5 个已改文件、1 个未跟踪测试和另一工作树均保留。成果位于任务分支工作区，待交叉评审，无提交或 PR。
- **交付**　`scripts/server-data-backup.py` 提供 backup、verify、restore。操作人确保单实例停写，工具使用 SQLite backup 读取含已提交 WAL 的状态，保存 Document 与 Vault 两棵原件树，核验完整性、外键及 owner/key 对应的文件。Document 对照入库摘要；Vault 核对入库大小并从本次备份建立摘要。暂存结果经核验后发布到新位置。运维说明补齐 `document_uploads`、自定义 Document 根目录、权限和隔离读回步骤。服务端 API、数据库结构和 Workspace 行为均沿用现有实现。
- **实际演练**　Windows、Python 3.11.9，复用已有后端虚拟环境。通过现有接口创建两个合成账户、两份 Document（含一份解析失败的原件）和一份关联旧 Case Task 的 Vault 原件。用 CLI 备份、核验并恢复，移走源库和原件后，恢复实例按旧 ID 返回相同原件字节和两条证据行，任务材料关联保留，另一账户读取三个原件及 Case 资源均返回 404。其余用例覆盖已提交 WAL、空原件根、源文件丢失或同大小变更、Vault 副本同大小篡改、已有目标、路径重叠、文件硬链接、目录联接、清单越界键及坏外键。
- **验证命令与结果**　在任务工作树 `server/` 下以 Python `-B -X utf8` 调用 pytest，实参为 `-q -p no:cacheprovider --tb=short --basetemp <本轮专建私有临时目录>/pytest tests/test_server_data_backup.py tests/test_notice_migration_baseline.py tests/test_legacy_task_link_checker.py`。父目录由 `tempfile.TemporaryDirectory` 在仓库外创建并在最终演练后清理。最终 **15 passed，5 warnings，15.88s**（RF-051 新增 9 项，C/D 既有兼容用例 6 项）。警告来自现有 FastAPI/Starlette 生命周期和测试客户端。验证证据为上述可复跑测试及本次命令输出，备份、上传及凭据不入库。
- **调试记录**　沙箱首次 pytest 长时间无输出，已中断并切换本机权限。首次本机执行中，合成 Task 的 Vault 请求漏传所属 Case，默认临时目录的上级又含 Git 仓库标记；分别补齐现有接口要求并改用仓库外临时目录。后续 Windows 演练因空闲 SQLite 句柄尚未释放而无法移走源库，在测试夹具回收空闲连接后复跑通过，保留物理移走源数据的断言。
- **范围与后续验收**　本轮完成 RF-051 的本地工具及合成恢复演练。Docker/Linux 和真实部署卷、生产 ACL、停机与切换、HTTPS 及真实账号均未验收；未运行全量回归，未构建 APK。RF-051 整卡继续开放，由 B 或相关负责人交叉审查，部署操作人待资源就绪后验证实际卷恢复与服务读回。

### RF-051 提交前补核：脱敏副本与清单元数据

- A 在同一工作树、同一源码基线补充 `validate_database()`。沿用 Document 目录清单，按 `document_derivatives.owner_id/id` 查找副本，并对照该条记录的 SHA-256。备份、核验和恢复均执行此检查。必要业务表、迁移版本记录和核验所需字段必须可读，迁移 10 起要求脱敏副本表存在。
- 新生成的 v2 清单记录 UTC 备份时间及库中实际登记的最高迁移版本；运行服务的源码提交无法从卷可靠确定，记录为 null。v1 清单沿用其现有字段，读取时也执行新增的数据核验。部署说明已同步。
- 仅运行 `tests/test_server_data_backup.py`，沿用前节的 Python、pytest 选项及仓库外临时目录，结果 **14 passed，5 warnings，28.53s**。新增 5 个用例覆盖通过现有接口生成的合成 PDF 脱敏副本恢复、缺件和同大小篡改、清单时间与迁移版本核验、v1 兼容，以及缺表、缺摘要字段和空迁移记录。临时数据已清理，5 条警告均来自既有 FastAPI/Starlette。RF-051 的生产卷及 Linux/Docker 验收仍待执行。


## 2026-11-19 · UX-A04 解析结果页信息分层与定向验证

### 基线、范围与状态

- 独立任务分支 `feat/UX-A04-analysis-layout` 最初从当时最新 main `69f012a` 建立，开发期间同步至 `4db2b6d`。当时 main 尚无 A.md，按 A 要求未重复创建记录；恢复记录现已由 [PR #28](https://github.com/Hanxx1/RuleFlow/pull/28) 合入，合并提交 `3bcd0d7`。本次快进同步该基线后增量追加本节，原历史内容保留。
- 状态：一版可运行页面改进及定向验证已完成，等待 A 查看效果；UX-A04 尚未由用户验收，代码和本节记录均未提交、未推送。未处理 BUG-A01、恢复 RF-006 代码或修改后端接口与业务语义。

### 实际改动

- `AnalysisResultView.vue`：移除前置大幅插画与重复概览，优先呈现通知、已有截止日期及证据入口、待核对问题、日期与行动核对；提供直达核对区入口。材料/文件/规则、分析历史与帮助入口按需展开，已有执行步骤仍可查看。
- `AnalysisReviewPanel.vue`：精简说明和局部布局，日期与行动原文引用可展开查看；保留日期候选选择、人工日期、暂不设置日期、行动勾选、逐步骤日期、依赖与明确同意后的确认流程。缺年份等复核提示不折叠。
- `AttachmentPanel.vue`：完整度与风险说明保持可见，附件明细、上传和重新分析操作收纳到展开区。缺失附件警告同时在确认区之前呈现，避免用户错过分析不完整的提示。
- `LocalMatchPanel.vue`：新增仅由结果页启用的紧凑模式，资格未知、资料冲突、缺字段与不可计算条件仍可见；依据按需展开，相关性判断页面保留原有展开展示。
- 使用原生 details 收纳内容，展开/收起不卸载内部表单。切换事项时清理上一事项的保存提示、编辑状态及证据弹层；浏览器检查曾发现旧保存提示残留，已修复并回归。
- 新增 `mobile/src/features/cases/analysisLayout.test.ts`，覆盖主次顺序、默认折叠、重复问题去重、附件风险前置、已有任务/证据控件与离线导航保留；未增加依赖或开展全局样式重构。

### 实际验证及证据边界

- 定向测试：`npm.cmd --prefix mobile test -- src/features/cases/analysisLayout.test.ts src/services/review.test.ts src/services/localMatching.test.ts src/services/privacyGuard.test.ts`，最终 **4 文件、13 项通过**。初版测试夹具缺路由 id 和 SSR 所需 DOM 弹层替身，曾出现 2 项失败及 document 未定义异常；修正测试环境后同组通过，未删减业务断言。
- 构建：`npm.cmd --prefix mobile run build`，最终 vue-tsc 与 Vite 生产构建通过，213 modules；保留既有 Vite CJS API 弃用警告。没有生成新 Android APK。
- 手机尺寸实际页面检查：Edge 无头浏览器运行真实 Vue 页面，使用合成通知、临时合成账户状态和受控 API 响应；320/390/430px 宽度无横向溢出、无 pageerror。检查人工日期、候选日期、暂不设日期、行动选择、折叠后输入保留、确认请求载荷、证据弹层、附件选择与上传、附件重新分析、历史重新分析、事项编辑、跨事项状态清理和离线样例均通过。该结果不等于真实后端往返或 Android 真机验收。
- 浏览器检查脚本初次因受限环境无法启动 Edge/访问本地服务而失败；改用同一本机权限环境运行。随后修正 Vite 热更新导致的重复路由实例引用、按钮定位和合成会话初始化，最终使用已挂载应用实例验证。失败尝试不计为通过。
- 同一份合成通知、同一 390×844 视口：默认页面高度由 3250px 降至 1936px，约缩短 40%；这仅是该样例布局对比，不外推全部通知或性能指标。改动前后完整截图和首屏截图已实际查看。
- 本地证据（忽略目录，不随代码提交）：`.runtime/ux-a04-check.mjs`、`.runtime/ux-a04/after-results.json`、`verification.json`；截图 `.runtime/ux-a04/before.png`、`after.png`、`before-first-screen.png`、`after-first-screen.png`、`after-offline.png`。请求记录只含合成内容，不使用真实账户或上传文件。
- 上述执行验证针对同步至 `4db2b6d` 后的 UX-A04 工作区；后续 `3bcd0d7` 同步只带入 A/D 记录和课程测试文件，不涉及本次页面源码，故本轮补录未重复测试或构建。`git diff --check` 通过。
- 未验证：Android 真机、APK、真实网络与上传、完整后端业务回归。RF-006 真机未通过状态不变；本次不是 RF-006 或 RF-007 整卡验收。

### 2026-11-26 · UX-A04 最新主线集成与零任务入口复核

- A 从 `origin/main` 的 `a8374ab` 建立 `feat/UX-A04-analysis-layout-integration` 独立工作树。转入时核对四个 Vue 文件及布局测试与原工作树逐字节一致。以主线 A.md 为底追加原 UX-A04 记录，保留 RF-051 记录及其提交前补核。原 UX-A04 工作树保留。
- 在已有结果页布局上移除“执行步骤”区的任务数/登录态显示条件，复用原空态和当前事项流程链接。新增登录账户、零任务时的空态及链接目标断言。主线的提醒、账户与任务状态逻辑沿用现有实现。
- 运行 `npm.cmd --prefix mobile test -- src/features/cases/analysisLayout.test.ts src/services/review.test.ts src/services/localMatching.test.ts src/services/privacyGuard.test.ts`，4 文件、14 项通过；`npm.cmd --prefix mobile run build` 通过，220 个模块完成转换。Vite 输出既有 CJS 弃用提示。
- Edge 无头浏览器、390×844，使用合成账户、零任务及一项缺失附件的受控响应。点击“打开完整执行流程”进入同一事项的流程空态，再点页面返回按钮回到核对页；确认按钮保持禁用，附件警示在核对区之前。该次往返无业务写请求、页面异常或结果页横向溢出。截图存于本工作树忽略目录 `.runtime/ux-a04-final/`。真实后端及 Android 真机未验，本次未构建 APK；交互效果待 A 确认。
- A 已查看最终页面截图及完整源码补丁，认可当前交互效果与修改范围，同意提交并创建 PR。真实后端及 Android 真机验收仍待执行。

### 2026-11-26 · UX-A04 / PR #43 跨事项保存回写修正

- 在 `b80ace0` 上按独立评审意见修正。结果页按保存批次处理成功、失败和结束回调；切换事项立即清除旧编辑与保存状态。store 收到成功 PATCH 后更新目标事项的列表项，仅在该 ID 仍被选中时更新详情。页面模板和已认可布局沿用原版。
- 使用两个可控 PATCH 响应，覆盖 A 保存、切换 B、B 开始保存后 A 才成功或失败。检查两条列表项、B 的详情、草稿、编辑/保存状态和提示，并验证 B 自己的成功与失败回调。附件顺序断言先定位带 alert 角色的段落并核对其中的缺件文字，再检查核对区存在且排在警示之后。
- 定向命令 `npm.cmd --prefix mobile test -- src/features/cases/useCaseEditor.test.ts src/features/cases/analysisLayout.test.ts src/services/review.test.ts src/services/localMatching.test.ts src/services/privacyGuard.test.ts`，5 文件、16 项通过。生产构建 `npm.cmd --prefix mobile run build` 通过，221 个模块完成转换，保留既有 Vite CJS 弃用提示。原有浏览器证据保留，本轮使用受控响应验证保存时序；真实后端及 Android 真机仍待验收。

## 2026-12-01 · Integration 云端接入、构建工程及移动端品牌

### 基线与云端兼容性

- 在独立工作树 `../campusweave-integration-build` 上实施，分支 `chore/campusweave-integration-build`，客户端基线 `caff096f5e638fc1e64961260286bd8e8a20acf2`。收尾重新获取远端后，`origin/main` 与该基线相同。改动保留在工作树，等待 A 授权提交、推送和创建 PR。
- Integration 地址为 `https://8.155.129.14`，部署记录标明后端 `7bc935b6df6884d0095e1bc080e8192a6941658e`、数据库 v20。HTTPS `/health` 返回 200，报告 `backend_mode=real` 及已配置的 `deepseek-flash`。从 Web 来源 `http://127.0.0.1:5173` 和 Android WebView 来源 `https://localhost` 验证了 CORS 预检及未登录读取 `/api/v1/profile` 返回 401。健康状态不证明线上 AI 已实际调用。
- 公开 OpenAPI 路径返回 404，接口兼容性依据上述实测及两份 Git 源码比对。后端差异涉及启动及迁移运行器，API 路由与请求模型没有差异，排程完成接口在已部署源码中已存在。已验证的接入路径无需升级服务端。CM-002 课程资料查询仍依赖 CM-004 的鉴权列表与检索客户端及应用层接线。

### 实际改动与独立评审

- API 配置由 `mobile/api-environment.mjs`、`mobile/src/core/api-base.mjs`、Vite 和 Capacitor 共享校验，Web 开发和生产、Android 构建及请求层采用一致规则。`scripts/build-android.ps1` 支持 `-Environment Integration`、`-Environment Local`、`-ApiBase` 及 `-WithTests`。显式地址优先于预设，其次是进程变量、Vite 模式环境文件和默认回环地址。脚本恢复终端原有环境变量，输出产品名、源码 SHA、工作树状态、API 地址及产物路径。测试包构建目标限定在应用模块。README、示例环境文件及[客户端构建与联调指南](../client-integration.md)补齐工具链、Web、模拟器、USB 和本地后端接入说明。
- Capacitor 与 Android 系统应用名称使用「有绪 CampusWeave」，Android 桌面入口和 iOS 应用显示「有绪」，iOS 分享扩展显示「分享到有绪」。APK 统一为 `CampusWeave-debug.apk`、`CampusWeave-usb-debug.apk` 和 `CampusWeave-androidTest.apk`，同步了 USB 脚本及安装命令。`com.zhishi.ruleflow`、签名体系、原生插件标识及持久化 Key 沿用原有约定。
- P1 在线切换至 Integration 后，断网重新导航仍从旧缓存启动并使用 Local 地址，已用真实产物复现。Vite 现在生成包含完整产物摘要的构建清单，Service Worker 校验同一版本的入口与资源，下载完整后才具备接管条件。新版资源缺失时，已有可用的离线版本继续提供服务。Edge 回归通过了同源版本切换、断网加载 Integration 的入口、样式和离线样例，以及缺失延迟加载脚本时保留 Local。
- P2 旧版 Web 会接受非法地址，网络异常可能带出请求路径、搜索词、查询和片段。统一的校验拒绝带凭据、查询或片段的 API 地址，网络错误仅显示协议、主机和端口，并透传 `AbortError`。非法地址和隐私回归已先在旧实现复现，再在修复后转绿。
- P1、P2 通过独立复审后，另发现导航探测会等待已接受连接但始终不发送响应的服务。旧版在 Edge 回归中超过 6 秒仍无法启动。探测改为 2 秒后取消请求并回退当前已接管构建，实测 2.59 秒从 Integration 缓存启动。正常开发服务响应、同源版本切换、断网回退和新版资源缺失回归继续通过。A 确认最终独立评审通过，所有阻塞问题关闭。

### 实际验证、产物与后续验收

- 定向命令 `npm.cmd --prefix mobile test -- src/core/http.test.ts src/core/native/share.test.ts src/features/account/request.test.ts`，最终 3 文件、20 项通过。独立 TypeScript 检查及 Local、Integration 生产 Web 构建通过，`node scripts/check-demo.mjs` 的 8 份离线样例通过。Edge 执行 `scripts/test-offline-build-switch-browser.cjs` 验证真实产物，最终导航超时修复后重建两套 Web 并复跑该回归。收尾仅复核证据、版本管理边界和差异，未重跑全量测试。
- 较早阶段用真实 Chrome 验证了 Web 开发服务与生产预览的云端健康检查和未登录只读请求。Android API 37 模拟器安装当时的 Integration Debug APK 后，实际 WebView 完成 HTTPS 健康检查、CORS 和未登录 401 验证，屏蔽 API 后仍能加载包内离线样例。同期 Local APK 在模拟器通过 `http://10.0.2.2:8000` 连接本机健康服务。本机服务以关闭启动生命周期的方式运行，验证范围限于健康检查及 CORS。
- 品牌阶段成功构建 USB Debug、Integration Debug 和应用 instrumentation APK，核对 APK 资源标签、包名及与旧包一致的调试签名。测试 APK 的证据限于构建和解包，品牌阶段模拟器处于 offline，未完成覆盖安装。iOS 已验证两个 Plist 的显示名称及标识占位符，待 iOS 设备验证。
- P1、P2 修复后重建的本地 `deliverables/CampusWeave-debug.apk` 经解包确认 API 地址为 `https://8.155.129.14`，SHA-256 为 `da45b26b0507707a9333003d141c179a114285d8d2917e673a9f881bce30036c`。它包含构建版本一致性和完整资源接管修复。最后的 2 秒导航探测超时修复仅重建并验证了 Web，现有 APK 不含该修复。前述模拟器证据对应更早的安装包。APK、生成资源、日志和缓存留在 Git 忽略目录。
- 待验收事项包括真实账号登录、有权限的上传与下载、业务写入及 AI 业务联调，Android 真机的 USB、分享和升级，以及 iOS 设备上的应用与分享扩展。此次验证未修改服务器、执行数据库迁移或发起付费 AI 调用。
- 与 RF-055 集成时，`mobile/src/core/http.ts` 的导入和文件顶部需保留本分支的地址规范化，`connectionError` 需保留错误脱敏与 `AbortError` 透传。同时保留 RF-055 的会话身份捕获、按会话隔离刷新与并发处理、身份变化后的重试保护和退出隔离，合入后定向复核两侧行为。

## 2026-12-02 · 公共 HTTP 会话生命周期修复

### 基线与问题复现

- 从最新 `origin/main` 的 `2efecacca0f6f9df0eb83cb19da9781a7ae9fb77` 建立独立工作树 `../campusweave-http-session` 和工作分支 `fix/public-http-session`。原 UX-A04、RF-055 及其他工作树的已有源码改动保留。
- 在基线 HTTP 实现中用合成凭据和可控响应复现两项缺陷。A 上传迟到返回 401 后触发 Refresh，并以 B 轮换后的 access token 重发上传。A 的 Refresh 在 B 建立会话后完成，B 下一次 API 请求实际使用了 A 轮换后的 access token。两项安全断言在基线上均失败，修复后均通过。

### 实施与影响

- `mobile/src/core/http.ts` 为每个登录代际保存凭据和单飞 Refresh。普通 JSON、FormData 和 Blob 请求按发起代际发送，并在响应、重试和解析完成时核对代际。失效代际抛出 `SessionChangedError`。同一会话的 Token 轮换保留代际，迟到 401 复用已有的新凭据。登录、注册、验证及密码重置走匿名请求路径。退出同步结束本地会话，服务端注销使用退出前的凭据快照。
- `mobile/src/stores/account.ts` 在准备好表单草稿代际后同步发布账户身份及 HTTP 凭据，按登录尝试顺序和 HTTP 代际拒绝过期提交。退出立即清除本地账户状态，旧账户的本机数据按原 owner 清理。同账户重登先等待该 owner 的本机清理，服务端注销独立完成。账户设置、设备和完整度写回以及 `Page.vue`、`MeView.vue` 的认证导航均核对代际。
- 主线业务继续使用现有 `api`、`apiBlob` 入口、FormData 及重试参数。#76、#77 的业务实现在各自分支复验。RF-055 本地工作树的 `batchStore.ts` 和 `savedNotice.ts` 使用该分支的 `captureApiSession`，集成时需将这些检查接到本次的代际边界。BUG-A01 后续可直接复用本次会话建立、失效及迟到结果检查，跨进程凭据存储、启动恢复和真机验收仍是独立工作。

### 验证与交付状态

- `npm.cmd --prefix mobile test -- src/core/http.test.ts src/stores/account.test.ts`，2 文件、28 项通过。覆盖两项原始缺陷、退出后迟到 Refresh、旧 Refresh 结束时新 Refresh 继续单飞、同账户重登的迟到 JSON 和 Blob、同代际并发及延迟 401、登录 401、迟到登录和退出、本机清理顺序及退出网络错误。
- `npm.cmd --prefix mobile test`，51 文件、410 项通过。`npm.cmd --prefix mobile run build` 的 vue-tsc 和 Vite 通过，523 个模块完成转换，Web 产物位于 `mobile/web-dist/`。Vite 输出 CJS 弃用和大于 500 kB 的分块提示。`node scripts/check-demo.mjs` 的 8 份离线样例核对通过，Git 差异及新增测试文件的空白检查通过。
- 本轮验证覆盖客户端受控响应、回归测试及 Web 构建。服务端已接收的请求按现有服务端逻辑执行。真实服务联调、Android 真机与 APK 构建未在本轮执行。改动留在工作树待 A 确认及独立评审，尚未提交、推送、创建 PR 或合并。

### 2026-12-02 · 独立评审退出流程修正

- 独立评审确认两项原始 HTTP 串会话缺陷已修复。沿用 `fix/public-http-session` 工作树及基线。本轮修改草稿撤销、账户重登时的提示和 `MeView.vue` 退出导航，保留已评审的 `http.ts` 会话隔离实现。
- **P1 草稿撤销失败**　修复前用失败的写入事务复现旧草稿 epoch 仍可打开。退出动作先在现有 `localStorage` 记录按账户区分的待撤销标记，再尝试原有 IndexedDB 清理事务。标记仅包含状态，无草稿内容或凭据，无数据库结构变化。同账户下次登录先重试，事务提交后清空旧草稿、递增 epoch 并移除标记。未能确认清理时，登录继续，页面提示原因，已打开的旧会话也无法再读写受保护草稿。回归覆盖模拟重启、撤销持续失败、其他账户、正常登录及标记写入失败时的内存保护。
- **P2 迟到退出导航**　修复前访客进入离线填表 Demo 后，迟到的退出完成会将页面带回登录入口。现在本地退出后立即发起登录导航，异步退出完成时没有第二次导航。失败提示仅在原登录页面仍有效时展示。受控成功和失败结果均保留访客打开的 Demo 页面，正常退出仍到达登录页。
- 定向运行 `npm.cmd --prefix mobile test -- src/features/formDemo/savedFormDrafts.test.ts src/features/formDemo/FormDemo.test.ts src/views/MeView.logout.test.ts src/stores/account.test.ts src/core/http.test.ts`，5 文件、67 项通过。全量 `npm.cmd --prefix mobile test`，52 文件、417 项通过。`npm.cmd --prefix mobile run build` 的 vue-tsc 和 Vite 通过，523 个模块完成转换。8 份离线样例及 Git 差异检查通过。
- 若浏览器同时无法持久化撤销标记且 IndexedDB 撤销也失败，当前进程仍会阻止旧草稿读写。该失败状态若未能写入持久化存储，重启后无法凭现有信息恢复。进程重启用替身和模块重载模拟，真实设备及 APK 留待后续验证。改动在工作树待复评，尚未提交、推送、创建 PR 或合并。

### 2026-12-02 · 草稿撤销重复执行修正

- 在同一 `fix/public-http-session` 工作树复现最终定向复核发现的问题。标签页 A 开始退出并暂停其 IndexedDB 打开操作，标签页 B 重试清理、以 epoch 1 重登并保存新草稿。恢复 A 后，修复前数据库变为 epoch 2，新草稿列表为空。
- 退出及后续重试共用待撤销标记中的同一 ID。现有账户草稿记录以可选字段保留已完成的 ID，撤销事务同时更新该字段、epoch 和草稿。重复 ID 只清除与自身匹配的待撤销标记，无额外写入或广播，跨越下一次独立退出后仍可识别旧 ID。独立退出分配新 ID 并照常清理。兼容无该字段的旧记录，沿用现有 IndexedDB 对象仓库和版本。
- 修复后，双标签页时序中的新草稿保留，epoch 保持 1。下一次独立退出推进 epoch 并清空草稿。撤销持续失败仍保留原标记、显示上轮提示并阻止草稿读写。双重存储故障的既有限制及已评审的 HTTP、退出导航逻辑保持不变。
- 定向运行 `npm.cmd --prefix mobile test -- src/features/formDemo/savedFormDrafts.test.ts src/features/formDemo/FormDemo.test.ts src/stores/account.test.ts`，3 文件、44 项通过。移动端 `vue-tsc --noEmit`、Git 差异和新增账户测试文件的空白检查通过。本轮验证范围为定向回归和类型检查。工作树改动待复核，尚未提交、推送或合并。

### 2026-12-02 · 独立评审通过与正式合入准备

- 独立代码评审已通过公共 HTTP 隔离、退出导航、草稿清理失败保护和撤销幂等性。A 确认结束开发并进入正式合入流程。原始复现及各轮定向结果见上文。
- 获取远端后将 `fix/public-http-session` 无冲突快进至 `8a76a2e5f408288099b033fe8508f6c00188efcf`。主线新增的 RF-015 涉及服务端、测试及 C 的文档，与本次待提交文件无重叠。其他工作树的源码改动保留。
- 最终验证通过。移动端全量测试 52 文件、419 项，vue-tsc 与 Vite 生产构建通过，共转换 523 个模块。8 份离线样例、路径规范、文档链接和 OpenAPI 指纹均通过。OpenAPI 检查使用已有 Python 虚拟环境，验证范围为契约比对。Vite 保留 CJS 弃用和分块大小提示。
- #76 的课表导入预览和 #77 的网格与排程继续在接入本公共分支后的组合版本复验。RF-055 集成时将 `batchStore.ts` 与 `savedNotice.ts` 的会话检查对齐公共代际边界，保留现有地址校验与错误脱敏。BUG-A01 的跨进程登录恢复留在独立任务。
- 已接受的边界包括客户端无法撤销已发往服务端的操作，以及持久化待撤销标记与 IndexedDB 清理同时失败时，重启后无法识别未记录的失败。本轮验证覆盖客户端自动化和 Web 构建，真实服务端联调及 Android 真机验收待进行，本轮未生成 APK。正式 PR 提交成员评审，等待 A 确认后合入。

## 2026-12-05 · 公共前端体验优化第二轮 A · RF-055 基线移植

- **基线**　从只读核实的远端 main `c306c7790b7e71bae73155e7bd664bdd634b120c` 建立独立工作树 `../campusweave-public-ux`，分支 `feat/campusweave-public-ux`。原 `../rf055-public-navigation` 的未提交成果保留，本轮变更未暂存、未提交。
- **导航与填表**　移植 RF-055 已有品牌文字、四栏导航归属及 `aria-current`、工作台和个人中心的正式本机填表入口、导入页 `share` 往返、已保存批次及登录后的 `formBatch` 返回，保留访客离线演示。第二轮 B 的布局和正式 CW 资源接入待实施。
- **账户导入状态**　按账户保存和恢复活动批次指针，旧无归属指针不继承。切换身份时清除草稿与内存批次、取消旧请求。旧响应及较早请求不得写回当前账户或当前批次的界面。沿用 #86 的 HTTP 会话代次、凭据续期、退出和本机表单草稿清理机制。来源页保留 #81 的多事项预览及授权边界，同时保留已保存候选、正式确认及回执链路。
- **原生分享**　同账户的队列 ID 去重和失败文件重试跨页面保留。迟到回调不导入、不跳转，只清理已归入当前或前一草稿的 ID。已跳过 RF-055 中身份变化后持续暂停自动带入的临时逻辑。尚未绑定账户的设备级队列跨登录、退出或重启后的归属仍需独立修复，并纳入正式 Android 候选包的安全验收。
- **前端验证**　定向 Vitest 28 个文件、343 项通过，vue-tsc 与 Vite 生产构建通过。候选预览、候选确认与公开接口集成的后端回归 90 项通过。Edge 生产预览验证三个本机填表返回、访客和 A/B 草稿隔离、模拟原生桥去重及延迟创建和回读。#81 浏览器回归以模拟接口验证授权、取消、账户切换和空结果。Edge 和本地真实 FastAPI 另验证隔离令牌注册、登录、文本来源实际保存回读、候选核对、A/B 批次隔离和 `formBatch` 返回。通过后清理联调进程及临时合成数据库。
- **验收边界**　本轮为 Web 与隔离联调回归。Android APK、真机分享、原生队列归属和重启恢复留待候选包验收。开发令牌暴露和真实邮件能力沿独立技术工作线处理。浏览器脚本及日志保存在本工作树的忽略目录 `.runtime`。

### 第二轮 A · 独立评审两项 P1 的增量修复

- **原生分享交接**　恢复 RF-055 的临时保护。应用入口和导入页共用草稿队列读取。身份交接后，迟到快照直接作废，当前身份重新读取队列时只显示未确认项数量。该分支不读取附件，也不认领或清理未确认 ID。退出、放弃和保存只处理已归入对应草稿的 ID。同一身份且未发生交接时保留去重和失败附件重试。此保护限当前 WebView 生命周期，正式原生归属、重启恢复及正常自动带入仍独立交付并纳入 Android 安全验收。
- **提交快照**　在点击保存时捕获身份、草稿修订和独立输入快照。表单修改及新增已认领 ID 会推进修订。隐私检查前后重新确认快照，保存完成时仅清理仍匹配的草稿。旧批次保存成功后仍可从原续办入口打开。若已有新输入，则保留草稿和页面。桥接清理期间出现新输入时，旧操作也不会触发跳转。
- **定向验证**　前端 24 个文件、320 项通过，生产 Web 构建通过。新增测试覆盖交接前后取得的混合队列快照、当前身份重读、未确认 ID 不清理、旧提交完成、恢复同值仍算一次修改，以及原生清理未完成时的新输入。Edge 生产预览的两项 P1 反例通过，验证登录后重读混合队列仍保留未确认条目，以及离页返回编辑后旧保存成功仍保留新标题、正文、链接和附件。浏览器复现脚本为 `.runtime/rf055-review-p1.mjs`，使用合成接口与原生桥。已复跑填表来源返回、三种身份往返、同账户分享去重及创建和回读迟到，结果均通过。
- **范围**　沿用第二轮 A 基线和已复核的 #86、#81、填表返回及批次隔离。本轮未涉及第二轮 B 或真实邮件，未构建 APK，已交回原独立评审会话增量复核。暂存区为空。

## 2026-12-05 · 公共前端体验优化第二轮 B · 标杆页面

- **实施基线**　续用 `feat/campusweave-public-ux` 工作树与 `c306c77` 基线，保留第二轮 A 的已复核改动。依据体验决策 v1.1 接入可选左返回标题栏、简洁设置行、工作台快捷项、任务和事项行。业务页面沿用组件原先的默认样式。
- **工作台**　保留原导入通知大卡片、插画和业务入口。四个快捷入口依序为智能填表、我的课程、材料库、知识资料。工作台引导弹层收敛到已有指南，事项独立统计卡从页面移除。今日任务保留状态操作、前置提示及按需查看的时长、材料和文件。最近事项保持排序、资格状态和详情链接，日期按工作台时区展示，纯日期保留原自然日。
- **个人中心和账户入口**　采用「我的资料」「设置与帮助」两组，沿用真实昵称、邮箱和画像完整度。正式填表从工作台进入，访客的独立填表演示仍可达。账户与安全保留账户原表单，聚合隐私、登录设备及重置密码入口并接通返回。访客可读隐私说明，退出清理逻辑沿用原实现。昵称弹窗和认证、隐私页的完整调整留到第三轮。
- **品牌资源**　直接接入正式包的透明底 CW SVG、3 个 favicon、PWA 192/512 通用图标及 512 maskable 图标。7 个文件均与正式包逐字节一致，并进入生产离线完整性清单。CW 已显示于工作台标题栏，欢迎、认证、关于及 Android 图标按后续轮次接入。
- **验证**　全量前端 63 个文件、570 项通过，生产构建通过。默认并行的一次中途重跑有 1 项现有 IndexedDB 测试超时，限制至 4 个 worker 后全量通过，测试断言未修改。Edge 在 320、390、430px 宽度验证四种页面状态及四栏导航，真实本地 FastAPI 验证登录、账户状态、资料入口、任务展开、任务状态写入、空状态和退出。Chrome 通过 Service Worker 验证全部 7 个品牌文件入缓存，以及断网打开访客样例。
- **截图与预览差异**　390×844 的首屏与完整页存于相邻目录 `../CampusWeave-第二轮B-2026-12-05`。工作台完整页高 930px（访客）及 1096px（登录），个人中心两种状态均为一屏。使用隔离合成账户、5 条事项及 2 条真实 API 合成任务。Vite Preview 会把现有 OCR `.gz` 当作传输编码，影响离线完整性校验，最终截图及离线验证使用按原字节提供文件的本地静态服务。正式部署的静态响应与 Android 设备显示留第五轮验收。
- **检查点**　未暂存、未提交。停在第二轮 B 体验确认，未进入第三轮。

### 第二轮 B · 体验确认后的细节收尾

- 今日任务改为名称与状态同排、时间与详情同排，保留状态修改、前置步骤提示及展开详情。工作台统一为中文年月日及 24 小时时分。纯日期保留原自然日，带时区时间沿用工作台时区。跨日排程显示实际开始日期。
- 访客工作台使用「示例事项」和离线样例提示。访客个人中心的智能填表演示复用工作台图标。材料库、知识资料库、整体布局和品牌资源沿用已确认版本。
- 定向 Vitest 5 个文件、29 项及生产 Web 构建通过。Edge 在 320、390、430px 宽度检查任务名称、状态、时间和详情入口，并用本地真实 FastAPI 验证展开、状态更新和退出。复采三个受影响状态的首屏和完整页。相同合成样本下，登录工作台完整页由 1096px 降至 1052px。截图在 `../CampusWeave-第二轮B-细节收尾-2026-12-05`。

### 第二轮 B · 知识库定名与图标定稿

- 依据体验决策 v1.2，工作台、个人中心、知识库页面与路由标题、使用指南、规则依据页均统一使用「知识库」。工作台四个快捷入口、个人中心两个资料库入口以及已验收的布局继续沿用。
- 材料库沿用原图标，说明办理材料及事项、步骤关联。知识库以暖橙色叠放书籍 SVG 区分材料库、我的课程和使用指南，说明校园规则及课程知识资料的管理与检索。知识条目的业务语义、课程资料关联、现有路由和服务接口继续沿用。
- 前端定向回归 7 个文件、60 项通过，生产构建通过。Edge 在 320、390、430px 检查入口和图标，使用隔离合成账户及真实本地 FastAPI 验证课程资料文本导入和来源片段检索。390×844 复采工作台、个人中心各两种账户状态，共 8 张首屏与完整页截图。产物位于 `../CampusWeave-第二轮B-知识库定稿-2026-12-05`。
- [前端体验设计决策 v1.2](../../product/FRONTEND_EXPERIENCE_DECISIONS.md) 已随工作树更新。第二轮 B 收口，暂存区为空，第三轮尚未开始。

## 2026-12-05 · 公共前端体验优化第三轮 · 欢迎、认证与账户安全

- **基线**　沿用 `campusweave-public-ux` 工作树和 `feat/campusweave-public-ux` 分支，基于 `c306c77` 及第二轮 B 已验收的未提交状态。按体验决策 v1.2 实施 UI-03 至 UI-07；工作台、个人中心和知识库定稿页面未改动。
- **欢迎与认证**　欢迎页使用正式 CW 标识、原通知插画、已确认的标题与简介，以及登录和访客体验入口。登录、注册、邮箱验证与重置密码共用品牌、表单样式、左返回和反馈。密码默认遮蔽并可切换。注册后的隔离联调令牌在路由间通过内存传递，验证与重置表单遮蔽令牌。认证 API 及已保存通知的 `formBatch` 登录返回沿用既有行为。重置页如实说明联调和邮件能力。
- **账户与安全**　账户页显示只读邮箱、验证状态与昵称，沿用设备、重置密码和隐私入口。昵称弹窗提交 `display_name` 单字段 PATCH，沿用 100 字符限制，支持取消、Escape、失败后保留输入与重试。语言和时区选择器从界面隐藏，后端字段继续保留；工作台仍读取账户时区，执行计划继续依现有北京时间规则。设备页沿用原会话撤销接口，最近活动以明确标注的北京时间展示。隐私说明保留本机预览和导入授权、账户隔离及访客离线边界。账户、设备、隐私及相关认证页面均有一致的左侧返回入口。
- **连接诊断**　认证页在「连接帮助」内按需展开共享诊断组件，「帮助与反馈」的原有诊断区域也接入同一组件。用户发起无账户凭据的健康检查，8 秒超时后可重试。复制内容仅包含构建版本、运行平台、服务来源、结果和生成时间。第四轮的帮助页布局调整留待体验确认后开展。
- **验证**　前端全量 Vitest 64 个文件、575 项，vue-tsc 和 Vite 生产构建、8 份离线示例一致性检查通过。Edge 使用本地真实 FastAPI 和隔离数据库走通注册、错误令牌、验证、错误密码、登录、重置后登录及 `formBatch` 返回。实际保存昵称后复查账户设置，`en-US` 与 `UTC` 保留。验证昵称取消、Escape、模拟保存失败后的重试、第二条真实会话的撤销及其凭据失效、健康检查失败恢复和诊断复制字段。验证 320、390、430 CSS px 及 320×430 缩短视口的密码输入焦点。
- **截图**　使用生产 Web 构建，390×844 移动触控视口采集 20 种页面状态，提供 40 张首屏和完整页截图。产物与路由索引位于相邻目录 `../CampusWeave-第三轮-2026-12-05` 及同名 ZIP，索引记录构建 ID、合成数据和模拟状态。浏览器脚本及联调日志保存在忽略目录 `.runtime`。临时服务与数据库已清理。
- **检查点**　Web 验证完成，停在第三轮体验确认。开发令牌暴露、真实邮件和原生分享归属继续由独立技术工作线处理；Android 候选包的分享安全、真机键盘和 WebView 显示待设备验收。本轮未构建 APK，暂存区为空，未提交。

### 第三轮 · 视觉验收后的细节收尾

- 账户与安全的邮箱与重置密码分别使用信封和锁形 SVG，沿用现有功能图标的尺寸和渐变风格。
- 隐私与数据保护分别说明本机、服务端、离线样例及导入授权。按源码区分通知分析的脱敏文本片段与智能填表需确认发送的摘录。
- `GET /api/v1/auth/sessions` 返回可撤销的刷新会话 ID、设备名和时间。登录响应不包含会话 ID，设备名称可重复，因此维持登录设备页现状。定向验证使用同名两条真实会话，均未误标为当前设备。

## 2026-12-05 · 公共前端体验优化第四轮 · 指南、帮助、关于及 Android 品牌

- **使用指南**　六类功能默认折叠，保留七个原有章节、快速上手四步、搜索、内置离线样例及上下文返回。在 URL 提供有效主题时展开所属分类，定位并聚焦原章节。搜索仍能匹配正文和常见问题。
- **帮助与反馈**　使用指南改为列表入口，四条常见问题默认折叠，展开后可跳到指南相应主题。连接诊断沿用认证页组件，访客也能检查服务并复制脱敏摘要。
- **关于有绪**　采用正式 CW 标识、定稿宣传语和当前构建打包的前端版本。隐私页从关于页或账户与安全进入时分别返回原入口。APK 系统包版本仍沿用原有 Gradle 的 `versionName`。
- **Android 品牌**　Manifest 指向正式 `cw_launcher` 与 `cw_launcher_round`。资源与确认包逐字节一致，共 17 份，覆盖五种密度的两套 PNG、API 26 适配图标及 API 33 单色层。沿用既有包名和原生插件。
- **验证**　前端全量 Vitest 64 个文件、578 项全部通过，生产 Web 构建及 8 份离线样例一致性检查通过。Edge 在 320、390、430 CSS px 验证指南折叠、搜索、深链与返回、离线样例、FAQ 键盘操作、连接检查和复制、关于及隐私入口。用本机真实 FastAPI 验证合成登录账户、独立图标和两条同名会话。390×844 共采集 12 个 Web 状态、24 张首屏与完整截图，索引和 ZIP 位于相邻目录 `../CampusWeave-第四轮-2026-12-05`。指南默认页由第一批的 4245 px 缩短至 844 px。
- **APK**　使用本机 JDK 17、SDK 34 及离线 Gradle 缓存构建 Android Local Debug，产物为 `deliverables/CampusWeave-debug.apk`。APK SHA-256 为 `182b45dcc0c0ba02a07903e1441a5390360938626278286b67d63b01b84132ae`。APK 签名验证通过，解包核对 Manifest、各密度及版本限定资源、API 33 单色节点和 Web 品牌 SVG。
- **检查点**　停在第四轮体验确认。开发令牌、真实邮件及原生分享归属由独立工作线推进。暂存区为空，未提交。
- **设备验收限制**　单独创建的 API 37 模拟器两次启动及 ADB 重连后仍显示 `offline`，无法安装运行。已关闭该实例。Android 桌面不同遮罩、主题图标及 WebView 运行截图留待设备复验。现有证据包含 Web 实际页面截图及 APK 构建、签名和资源核验。

## 2026-12-05 · 公共前端体验优化第五轮 · 集中回归与评审准备

- **集成基线**　读取远端后，当前分支仅快进到 `b160fa5`。主线 #88 的四个后端接口和测试文件与本候选无直接文件交集。核对开放 PR #85（课程材料缓存）、#82（通知差异）、#78（本机资格刷新），暂无文件重叠。保留前四轮已验收的页面。
- **功能回归**　前端全量 64 个文件、578 项通过；后端 #88、候选预览与确认、排程证据和表单上下文定向共 61 项通过。仓库的真实启动、OpenAPI 指纹、路径、文档链接、离线样例及共享语义检查通过。Edge 使用真实本机 API 验证账户/导入隔离、导航返回、注册验证及重置、设置与设备撤销、任务状态和关联材料、知识库及诊断。验证正式填表的本机草稿和原格式导出，受控浏览器复跑第二轮 A 两项 P1、跨账户迟到批次及导航反例。
- **后端补跑范围**　另行启动的 947 项全量后端测试在桌面更新中止。末次日志记录 523 项通过、6 项跳过，其余未形成结论。上述 61 项定向测试已独立跑完。
- **小屏与 PWA**　检查 320、390、430 CSS px、缩短视口的输入焦点与弹窗按键、底栏遮挡、指南深链及连接失败恢复。生产 Web 构建通过，Chrome 验证 7 个正式品牌文件缓存及断网样例。Edge 用两个真实产物验证 PWA 旧版本升级、保留本机样例状态、慢导航超时及更新缺资源时保留旧版。
- **Android**　JDK 17、SDK 34 与离线 Gradle 构建 `deliverables/CampusWeave-usb-debug.apk`，使用 USB 回环服务，SHA-256 为 `7e777f41b73a52d2e325c888d7a257483ed9207cd71a6cd7398478cecd43bdbc`。验证签名与旧 USB 包一致，包名、版本及 WebView 来源匹配，解包核对五种密度及 API 26 / API 33 资源。本机无已授权手机，专用 API 37 模拟器未成为可用 ADB 设备，安装、覆盖、遮罩、主题图标及 WebView 实际画面待手机验收。
- **交接**　候选差异、独立评审说明及手机验收清单位于相邻目录 `../CampusWeave-第五轮-2026-12-05`。停在独立评审检查点，暂存区为空，未提交或推送。原生分享正式归属、自动带入及开发令牌和真实邮件工作线仍是正式 Android 候选包交付前的待验事项。当前 APK 仅供隔离手机联调。

### 第五轮 · 独立评审后的隐私文案修复

- 在现有「服务端账户数据」卡片补充课表授权与排程草稿说明。完整课表保存在本机。用户同意生成排程预览时，占用时段、时段及证据标识和课表版本会发送到服务端，并保存在当前账户的排程草稿中。课程名称和原文件不会随该请求发送。保持原有四个分区、样式与返回路径，排程逻辑和接口无改动。
- 隐私页渲染及排程候选定向测试 17 项通过，生产 Web 构建通过。Edge 生产预览检查 320、390 px 两种宽度和两条入口的返回目标，新增说明完整可见。候选补丁已更新，暂存区为空。

## 2026-12-08 · B05 文件脱敏交付范围调整

- **决策与原因**：A 确认移出用户侧文件敏感项扫描、手动选择遮盖区域、生成及下载永久脱敏副本。2026-11-02 的 `b6c4984` 移除的是独立 SafeShare 工具。12 月 6 日前端规范因文件脱敏页面仍存在而将其纳入 B05，本次按竞赛交付范围撤销该安排。停止 B05 的视觉优化、功能完善、专项验收，以及 `B05_AC_COORDINATION.md` 中 EvidenceViewer 自循环、来源返回与直达回退、多页核对三项在 B05 内的后续实施。
- **实施边界**：只修正文档。保留 [草稿 PR #105](https://github.com/Hanxx1/RuleFlow/pull/105)、原工作分支和已有验证与截图。B01–B04、C/D 其余任务、RF/CM 编号和日期照原计划执行。RF-011 继续承担薄引用、授权读取、隔离、版本和引用保护。系统隐私与证据能力继续执行，详见[开发指导](../NEXT_PHASE_DEVELOPMENT_GUIDE.md#83-文件脱敏工具的产品范围与遗留实现)。
- **遗留清理边界**：后续可先单独评审脱敏入口及页面退役，原件预览、高亮和授权路径保留。接口和专属服务退役需先核实消费者与存量副本。原件删除、Demo 重置、备份与恢复校验仍涉及脱敏表或副本文件，历史迁移及存量数据须按独立方案处理。
