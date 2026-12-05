# 有绪 CampusWeave 客户端构建与联调

## 首次准备

在任务自己的工作树根目录运行 `npm.cmd --prefix mobile ci`。Windows 已用 Node 24 验证。本地后端另需 Python 3.11 和仓库锁定依赖。

```powershell
python -m venv server/.venv
& server/.venv/Scripts/python.exe -m pip install -r server/requirements.txt -c server/requirements.lock
```

Android 构建使用 JDK 17、Android SDK Platform 34、Build-Tools 34.0.0 和 Platform-Tools。通过 Android Studio 的 SDK Manager 安装 SDK，配置 `JAVA_HOME` 指向 JDK，`ANDROID_HOME` 或 `ANDROID_SDK_ROOT` 指向 SDK。也可以在 `mobile/android/local.properties` 设置 `sdk.dir`。仓库使用 Gradle Wrapper。每个工作树独立安装 npm 依赖和生成构建资源。

## Web 云端联调

```powershell
$env:VITE_API_BASE = 'https://8.155.129.14'
npm.cmd --prefix mobile run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

打开 `http://127.0.0.1:5173/auth/login`，核对服务地址并点击「检查服务连接」。也可直接打开 `https://8.155.129.14/health` 检查 HTTPS。跨域请求还取决于页面的完整来源，端口占用时先释放 5173。需要验证生产包时，在相同配置下运行以下命令。先停止开发服务以释放端口。

```powershell
npm.cmd --prefix mobile run build
npm.cmd --prefix mobile run preview -- --host 127.0.0.1 --port 5173 --strictPort
```

切回本地可执行 `Remove-Item Env:VITE_API_BASE -ErrorAction SilentlyContinue`，检查 `mobile/.env.local` 中的地址，然后重启 Vite 并刷新页面。浏览器本地后端默认 `http://127.0.0.1:8000`。浏览 `/cases` 可使用标有「离线样例」的数据。Offline Demo 使用随客户端分发的资源，首次打开 Web 时仍需 Vite 或静态站点提供这些文件。

## 构建 Android Debug APK

```powershell
.\scripts\build-android.ps1 -Environment Integration
.\scripts\build-android.ps1 -Environment Local
.\scripts\build-android.ps1 -ApiBase 'https://backend.example'
.\scripts\build-android.ps1 -Environment Integration -WithTests
```

Android 脚本按以下顺序采用第一个适用值。

1. `-ApiBase`，可以覆盖同一命令中的预设。填写 HTTP(S) 基地址，路径前缀可选，省略 `/api/v1`，勿带凭据、查询参数或片段。
2. `-Environment Integration` 使用 `https://8.155.129.14`，`-Environment Local` 使用模拟器地址 `http://10.0.2.2:8000`。
3. 无参数时，按 Vite 的 production 优先级读取进程中的 `VITE_API_BASE`，然后读取 `mobile/.env.production.local`、`mobile/.env.production`、`mobile/.env.local` 和 `mobile/.env`。
4. 生效配置为空时，客户端回退到 `http://127.0.0.1:8000`，Android 保留原有 `https://localhost` 存储来源。需要访问本地 HTTP 后端时，请选择 Local 预设或按设备指定 `-ApiBase`。

脚本每次重新构建 Web 资源和执行 Capacitor sync，退出时恢复终端原有环境变量。输出包含产品名称、客户端 Git SHA、工作区状态、API 地址、构建类型和 APK 路径。Web 开发服务使用 Vite 的 development 模式，按相同规则读取该模式的环境文件。所有 `VITE_` 值均应视为公开信息。

APK 固定输出到 `deliverables/CampusWeave-debug.apk`，每次成功构建会覆盖上一次同名产物。`-WithTests` 额外编译 `deliverables/CampusWeave-androidTest.apk`。分享联调版时附上构建输出中的 SHA、工作区状态和 API 地址。客户端 Git SHA 只标识构建时的客户端源码基线。当前 Integration 服务端运行 `7bc935b6df6884d0095e1bc080e8192a6941658e`，数据库 v20。健康接口返回就绪状态和后端模式，确认部署 SHA 需查服务端部署记录。

## 模拟器、USB 安装与本地开发

在 Android Studio 的 Device Manager 创建并启动一个 Android Virtual Device。真机开启开发者选项和 USB 调试，接线后确认设备上的调试授权。以下命令假设 `ANDROID_HOME` 已设置。

```powershell
$adb = Join-Path $env:ANDROID_HOME 'platform-tools/adb.exe'
& $adb devices -l
& $adb -s DEVICE_SERIAL install -r .\deliverables\CampusWeave-debug.apk
& $adb -s DEVICE_SERIAL shell am start -n com.zhishi.ruleflow/.MainActivity
```

将 `DEVICE_SERIAL` 换成设备列表中的序列号，例如 `emulator-5554`。安装后在 Android 桌面查找「有绪」。更新应使用同一台电脑的调试签名。若出现 `INSTALL_FAILED_UPDATE_INCOMPATIBLE`，先换回同签名包。卸载会清除客户端本机数据。

在独立的 PowerShell 终端按以下配置启动本地 HTTP 后端。

```powershell
$env:CORS_ORIGINS = 'http://127.0.0.1:5173,http://localhost:5173,http://localhost'
& server/.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir server --host 127.0.0.1 --port 8000
```

| 客户端 | 本地 API 地址 | 访问方式 |
| --- | --- | --- |
| 电脑浏览器 | `http://127.0.0.1:8000` | 开发服务的回环地址 |
| Android Studio 模拟器 | `http://10.0.2.2:8000` | `-Environment Local`，Android 模拟器映射到电脑回环 |
| USB 真机 | `http://127.0.0.1:8000` | 先运行 `& $adb -s DEVICE_SERIAL reverse tcp:8000 tcp:8000`，再用 `-ApiBase 'http://127.0.0.1:8000'` 构建 |
| 同一局域网的真机 | `http://电脑局域网IP:8000` | 后端须绑定电脑局域网 IP，防火墙须允许受信网络访问，按实际地址构建 |

USB 本地联调也可以用脚本打包、配置转发并安装。先启动本地后端，再运行安装命令。

```powershell
.\scripts\android-usb-test.ps1 -Action Prepare
.\scripts\android-usb-test.ps1 -Action Install -Serial DEVICE_SERIAL
```

`Prepare` 生成 `deliverables/CampusWeave-usb-debug.apk`，同时会覆盖 `deliverables/CampusWeave-debug.apk`。

HTTPS APK 的 Android WebView 来源是 `https://localhost`。显式配置本地 HTTP 的 Debug APK 来源为 `http://localhost`。两个来源各有独立的本机存储。Integration 接受 `http://127.0.0.1:5173` 和 `https://localhost`。HTTP Debug 仅用于自己的本地服务，其中只使用专门的本地测试数据。HTTPS 使用系统信任的证书，IP 证书须匹配 IP 本身。

## 定位问题与验收范围

- 依赖、TypeScript 或 Vite 失败时，先在同一工作树执行 `npm.cmd --prefix mobile ci` 和 `npm.cmd --prefix mobile run build`，从第一个错误定位。
- Android 构建失败时，核对 SDK Platform 34、Build-Tools、JDK 17 和 SDK 路径。也可在 `mobile/android` 执行 `./gradlew.bat assembleDebug --stacktrace` 查看 Gradle 错误。脚本构建失败时，目录可能还留有上次成功的 APK。
- 接通 `/health` 但客户端报错时，在浏览器开发者工具查看 Network 和 Console，核对请求 URL、CORS 来源和 HTTPS 错误。模拟器和真机 Debug 包可用 Chromium 的 `chrome://inspect/#devices` 或 `adb logcat` 排查。
- 生产 Web 的 Service Worker 会校验并缓存同一个构建的入口和静态资源。新版本下载完整后，关闭同源的全部页面再重开，以便新版接管。资源缺失时，原有可用版本继续提供离线样例。Vite 开发服务需保持运行。
- Web 可查客户端请求、CORS 和有权限的常规业务流程。模拟器可验证 APK 安装、WebView 网络、离线内嵌资源及部分原生功能。真实分享来源、系统权限、通知和文件交接等场景需要真机，团队可由 A 协助验收。
