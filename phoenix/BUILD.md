# 旅人营地 Phoenix · 本地构建

客户端使用 NSH 0.9.0 的 TSX 和 Rust Native Modules。界面与业务进程均随便携包提供。用户解压后保留 `nsh/` 目录，直接运行 `旅人营地 Phoenix.exe`。登录在系统浏览器中授权，桌面程序只领取当前设备凭据。联网首次启动默认连接营地。开发和验收请用隔离的本地站点与测试账号。

## Windows x64

使用 PowerShell 7.2 以上、Git、Node.js 26.13.1、Rust 1.100.0 的 MSVC 工具链、VS 2022 C++ x64 生成工具及 Windows SDK。准备 [NSH](https://nsh.dev/) 0.9.0 的 Windows x64 发行包，保持解压后的目录结构，把 bin 加入当前进程的 PATH 或传入 -Cli。默认命令从本文件所在目录执行。首次执行需要下载 Rust 依赖。项目原生模块通过 Cargo.toml 中的 rev 和 Cargo.lock 固定 mfm-rs。

```powershell
& ./ext/prepare-windows.ps1
$env:CARGO_BUILD_JOBS = '1'
nsh --version
cargo test --locked --manifest-path ./ext/phoenix-native/Cargo.toml
nsh check
nsh test -j 1
& ./verify/windows.ps1
& ./verify/package.ps1
```

Windows 端通过 `ext/stage-windows.ps1` 在独立构建目录应用 [NSH 输入法补丁](ext/nsh-windows-0.9.0.patch)。首次进入输入框时启用文本服务，随应用界面销毁释放。MiSans 发帖框保留系统输入法与选区，彩色表情按原生字形位置绘制。原生验收、耐久和 ZIP 打包共用这条路径。直接运行 `nsh package` 会漏掉补丁。请使用上面的打包脚本。

准备脚本只设置当前进程工具链变量。未找到完整 SDK 时使用缓存目录内的 Microsoft SDK NuGet 归档。打包脚本建立新目录，运行 NSH Release 构建，按实际启用模块收集第三方许可和对应源码，生成便携 ZIP 后解压检查。输出位于 `../artifacts/phoenix/windows-*/Phoenix-0.1.0-windows-x64.zip`。随包的 `LICENSES/windows-runner-Cargo.lock` 记录该次构建的 NSH 生成工程依赖，`LICENSES/rust-dependencies.json` 列出本平台实际链接的第三方库。未使用正式版安装器或发布服务。无需 Inno Setup。

## 站点嵌入页

时间线、发帖、设置、游戏目录和个人二维码使用原生界面。由游戏目录、Play、AiScript 和动态页面入口打开的同站页面按需使用 NSH WebView。Windows 通过系统 WebView2 加载，平台缺少该能力时改用默认浏览器。嵌入页使用独立临时会话，站点可能要求单独登录。桌面设备令牌留在原生客户端。页面能力与二维码生成模块需要新版宿主，升级旧便携版时请替换整个解压目录。

## 签名前端包

`nsh.json` 只保存实验更新公钥。UI 与随包文件经签名清单、包签名校验后，在确认重启时切换。Rust 模块、NSH 版本、原生能力或依赖的变化需要重建桌面宿主。站点媒体及 MiSans 字体通过资源版本更新。MiSans 与私有素材不随包分发。NSH 数学排版模块内置 KaTeX 开源字体，许可见 LICENSES 下的字体声明。静态资源变更无需重启，后台窗口在恢复时重新检查。更新校验失败继续使用本地版本。

维护者在项目外的独立签名目录准备 `manifest.pub`、`manifest.secret`、`root.pub`、`release.cert` 和 `release.secret`。设置当前进程的 `PHOENIX_SIGNING_DIR` 后，使用更大的本地 build 编号和空闲的输出路径。根私钥无需在场。

```powershell
& ./verify/sign-update.ps1 -Build 2 -Output ../artifacts/phoenix/update-2
```

该命令在本机生成和验证 .nshpkg、latest.json 与独立清单签名，清单地址限回环 30281 端口。没有上传步骤。构建便携包、开发和运行测试无需私钥。

## 验证

### 原生窗口与本地联调

`verify/windows.ps1` 启动隔离的 Windows 宿主，记录 1440×900 和 900×640 的首页、动效、详情和编辑器。加 `-Headless -Platform macos` 或 `-Headless -Platform linux` 检查平台条件分支。提供 `-Fonts` 或 `PHOENIX_TEST_FONTS` 时走本地 HTTP 与 WebSocket，加载四个字重的 MiSans，验证退出账号后的静态资源变更。指向合法取得的 misans-v1 目录。Node.js 需能从本地营地后端依赖目录或项目环境解析 ws。Twemoji 路径使用后端的 @misskey-dev/emoji-assets/built/twemoji，可用 `PHOENIX_TEST_EMOJI` 指定目录。测试资源只读，不进入 ZIP。

`verify/site.ps1` 会写入本地营地，仅适用于隔离数据库 camp_phoenix、地址 http://localhost:3000、两个专用账号。团队验证目录 `../artifacts/phoenix/site` 下有本地营地及其开发依赖，同级私有 `test-users.json` 保存 camp_azusa、camp_rita 两个测试账号的 id 和 token。需已安装 Playwright 的 Chromium。测试只批准自己窗口生成的登录请求，经 Web、原生窗口和服务端独立回读核对授权、回应、撤回、投票、回复、附件、网盘文件复用及通知。系统选图时选用 `src/ui/branding/app-icon-192-v1.png`。

macOS 图形会话执行 `bash verify/macos.sh`。Linux 在 Ubuntu、GTK、软件 GL、Xvfb 与 D-Bus 下实测原生控件。嵌入页使用 WebKitGTK 6.0，构建宿主前需安装 `libwebkitgtk-6.0-dev`，Ubuntu 桌面运行时使用 `libwebkitgtk-6.0-4`。宿主关闭 WebView 能力时，交互页通过系统浏览器打开。Docker 与 Podman 等容器中若 Bubblewrap 无法创建命名空间，Linux 宿主直接沿用浏览器打开流程，保留 WebKit 的进程隔离。下列 PowerShell 命令在项目目录执行，SDK 目录存放官方 `nsh-linux-x86_64.tar.gz` 与同名的 `.sha256` 文件。

```powershell
docker build -t camp-phoenix-eval:rust-1.100 -f ../benchmarks/linux/Dockerfile ../benchmarks/linux
docker build -t camp-phoenix-native:0.9.0 -f ./verify/Dockerfile ./verify
& ./verify/run-linux.ps1 -Sdk ../artifacts/phoenix/linux-check -Fonts $env:PHOENIX_TEST_FONTS
& ./verify/run-linux.ps1 -Suite release
```

首条 GTK 回归在独立 Docker 卷中缓存依赖。后两类验证使用该卷，容器通过 `--network none` 隔离。release 从实际 tar.gz 解压启动，检查 1440×900 初始窗口右侧的背景、调整尺寸后的内容、关闭、重开恢复 900×640 和 Alt+F4。窗口默认大小与位置恢复在 `nsh.json` 声明，使 GTK 创建宿主时就能拿到与 App.tsx 一致的初始尺寸。

Linux 本机在脚本所在项目根目录用下列命令构建。提供空闲路径，脚本会新建目录并复制本次构建需要的文件。Cargo 继续按锁文件解析依赖。两个 Linux crate 使用 [Cargo 本地路径替换](https://doc.rust-lang.org/cargo/reference/overriding-dependencies.html#paths-overrides-via-configuration)。[NSH 0.9.0 输入补丁](ext/nsh-linux-0.9.0.patch)只应用到该目录的私有副本，保持全局注册表源码与 Cargo 配置原样。Ubuntu 测试也走同一入口。

```bash
run=$(mktemp -d)
bash ext/prepare-linux.sh "$run/phoenix"
cd "$run/phoenix"
nsh check
nsh package --target linux --out "$run/out"
```

GTK 输入合成结束时与文本提交事件使用相同的高优先级空闲回调，保证文字先于合成结束抵达应用。系统已选择 IBus 且版本为 1.5.29 时，启动器仅在没有显式设置 `IBUS_ENABLE_SYNC_MODE` 的情况下为本进程采用异步按键处理。[IBus 1.5.29 的同步事件分支](https://github.com/ibus/ibus/blob/1.5.29/src/ibusinputcontext.c#L1447-L1502)缺少隐藏预编辑文字的事件，[1.5.30](https://github.com/ibus/ibus/blob/1.5.30/src/ibusinputcontext.c#L1475-L1479)已处理。用 `& ./verify/ime-linux.ps1 -Archive <实际的旅人营地 Phoenix.tar.gz 路径>` 在隔离图形会话测试拼音和日文转换，细节见 [输入法验证](../docs/phoenix/agents/ime.md)。

### Windows 游戏目录、二维码和 Deck

在 `phoenix/` 执行 `./verify/pages.ps1 -Cli nsh`。这一项需要可用的 WebView2。按需设置 `PHOENIX_TEST_WEB_ASSETS` 指向营地 Web 工作树的 `packages/frontend/assets`，使回环服务能读取两个游戏图标和公开品牌图片。表情图标读取 `PHOENIX_TEST_EMOJI` 或本机测试站点的 Twemoji 目录。脚本在隔离项目内使用测试账号，检查设置双栏、键盘搜索、同站导航、返回后的卸载、Deck 双列切换与在光标处连续插入表情，生成 `settings-theme.png`、`games.png`、`qr.png`、`deck.png`、`emoji-palette.png` 与 `pages.xml`。回环页只检查加载与请求边界，测试不向线上站点发送游戏请求。音频和视频的本地样本工具为 `verify/MediaNative.mjs`，在含 Windows 开发宿主的测试副本运行。

### Windows 输入法

`pwsh -NoProfile -File ./verify/ime.ps1 -Cli nsh -Fonts $env:PHOENIX_TEST_FONTS` 在隔离副本加载四个 MiSans 字重。省略字体目录且环境变量未设置时，验证系统字体。需要 Windows 拼音转换服务和 C++/WinRT。组合文本前置 🌙A，检查 UTF-16 偏移、选词、回车换行和防误发。测试宿主记录预编辑、确认和两次实际请求，详情见[输入法验收](../docs/phoenix/agents/ime.md)。

### 同内容视觉与断线恢复

提供字体的 Windows 和 Linux 原生测试会验证首次 503、重试登录、服务端已创建帖子但回执中断、WebSocket 重新连接、补取新帖、后台自动回读与草稿清理、顶部跟随和离开顶部时的居中新帖按钮、注销和静态资源热更新。recovery.json 中两种尺寸各应只有一次受干扰的提交和一次回读，重连从最后确认的时间线页首 n80 开始。三个系统共用 [native-results.mjs](verify/native-results.mjs) 核对写入次数、重连游标、热更新请求、字体和 38 张共用截图。两轮热更新分别核对 hot-requests.json 中的图标请求、hot-fonts.json 中四个字重的 GET 和 ui.log 中完整的 MiSans 注册结果。layout.mjs 再比较欢迎页更新前后的图标像素。Windows 另记录彩色表情、选区与深色长文换行。macOS 可在运行前导出 PHOENIX_TEST_FONTS 及 PHOENIX_TEST_EMOJI 的绝对路径，在独立测试目录安装 ws 并使用同一站点逻辑。macOS 脚本只在图形会话执行。

用真实本地营地、测试账号、Playwright 和已安装的 Chromium 生成同内容的 Web 截图。将输出目录作为第二个参数，传给原生窗口布局比较脚本。脚本使用隔离站点后端提供的 sharp。输出为原生测试目录下的 layout.json。

```powershell
node ./verify/web-reference.mjs
$web = (Get-ChildItem ../artifacts/phoenix/web-layout-* -Directory | Sort-Object Name -Descending | Select-Object -First 1).FullName
$native = (Get-ChildItem ../artifacts/phoenix/native-* -Directory | Where-Object { Test-Path "$($_.FullName)/windows.xml" } | Sort-Object Name -Descending | Select-Object -First 1).FullName
node ./verify/layout.mjs "$native" "$web"
```

### 独立 ZIP 与本机站点

在 `../artifacts/phoenix/` 创建 `portable-ui-<当前 Unix 毫秒>` 空目录作为 `$run`。本项与 `site.ps1` 共用隔离的 `camp_phoenix` 和专用账号。只为此次客户端进程指定 `APPDATA=$run/Roaming`、`LOCALAPPDATA=$run/Local`，只在 `Roaming/cafe.stellasora.camp.phoenix/storage.json` 写入 `{"phoenix.site":"http://localhost:3000"}`。从 ZIP 的解压目录启动。下列各步通过相同的命令独立读取服务器和磁盘数据。

```powershell
node verify/portable-client.mjs $run prepare
```

将末尾的步骤依次改为表中名称。操作对象为打印的本地帖子，正文中的标签是输出的六位 `tag`。每次只运行当前一步。验证程序在本地测试站点创建测试内容，最后只撤销本轮登录生成的测试设备。它不会在发行程序中注册 API 或插入驱动。

|检查点|客户端与站点|
|---|---|
|prepare|生成账号 B 的投票，记录帖子 ID。用 A 授权解压后的应用。|
|voted、heart、undo|先投第二项，再添加爱心并撤回。每次操作后各执行对应步骤。|
|reply、image|回复「好，等我一起！ · 标签」，另发「今夜的营地 🌙 · 标签」并选择 `src/ui/branding/app-icon-192-v1.png`。|
|notify、read|notify 由 B 新发一帖并回应 A 的图片帖。A 显示新帖，前往通知页全部已读，再执行 read。|
|restored|离线输入「离线编辑 あした 月明かり $[ruby 星空 ほしぞら]」后正常退出。复联，重启检查账号和原文。|
|updated|通过本机签名源更新并重启。重新检查草稿，并在 updated 后附签名包文件路径，核对生效包。|
|revoke、revoked|revoke 撤销本轮设备。确认窗口显示失效与登录入口后执行 revoked。|

完成后保留 `operations.json` 在本机。归档用的 `zip-client.json` 只记录检查点与计数，不含用户、会话及帖子 ID。客户端可见内容通过原生可访问性树和截图复核。

### 已解压程序与更新

将 `$exe` 设为生成目录下 `unpacked/旅人营地 Phoenix/旅人营地 Phoenix.exe` 的路径。使用本地营地，确保未运行其他同 ID 程序。以下命令分别记录三次全新数据目录启动与每次 60 秒空闲、检查签名拒绝与两次升级的回退流程。签名目录同上，两个本地更新包需同属 Phoenix 并按 build 递增。

```powershell
& ./verify/startup.ps1 -Exe $exe
& ./verify/sign-update.ps1 -Build 3 -Output ../artifacts/phoenix/update-3
node ./verify/portable.mjs "$exe" ../artifacts/phoenix/update-2 ../artifacts/phoenix/update-3 ../artifacts/phoenix/update-test
```

使用此前不存在的 update-test 目录。隔离站点停止后可用 `& ./verify/startup.ps1 -Exe $exe -Offline` 验证离线启动、重试入口、空闲采样和正常退出。测试程序仅对自己启动的新版本试运行进程模拟一次中断，验证下次启动自动使用已通过健康检查的版本。账号与草稿跨包保留另用本地授权账号在真实设置界面验证。

### 持续运行

`verify/endurance.ps1` 使用独立应用 ID 与只允许回环网络的 Release 副本。需要 Windows 计数器、隔离站点内的 ws 和 Twemoji、`../artifacts/phoenix/bench/input` 的本地基准输入。准备数据使用 `node ../benchmarks/prepare.mjs`，该命令依赖 67 条本地公开测试帖子、三个测试作者及已挂载的授权字体。运行中的对照保持原输入不变。提供 `-Fonts` 时用四种真实 WOFF2，否则沿用原对照的两种 TTF。

```powershell
& ./verify/endurance.ps1 -Cli nsh -Driver wheel -Fonts $env:PHOENIX_TEST_FONTS -Rows 10000 -Switches 100 -Seconds 28800
$run = (Get-ChildItem ../artifacts/phoenix/endurance-* -Directory | Where-Object Name -Match '^endurance-\d+$' | Sort-Object Name -Descending | Select-Object -First 1).FullName
node ./verify/report.mjs "$run"
```

`$run` 为脚本打印的独立结果目录。滚动默认向本次窗口发送 Win32 精细滚轮增量，`-Driver offset` 复现逐帧设置绝对位置的对照。脚本按原生可见项去重，记录相邻视口间跳过的 ID、挂载的语法树、活动图片、后台清理和恢复。报告使用带时长权重的 Windows 计数器、每分钟数据与应用采样。首轮滚动结束后持续接收实时帖子和同一通知的两种事件。窗口可见时每分钟切页并滚动，后台仅处理事件。只将可见比例至少四分之一且视口列表保持 40 ms 的帖子计入 unique，exposures 记录未要求驻留的去重数。完成前标为 running，缩短场景标为 full=false。脚本支持现存的 trace.jsonl 及其 gzip 归档。

### 附件滚动与淡入

用同一批图像做滚轮加速检查。先执行上面的持续运行命令，或单独执行以下命令。每次运行会创建独立目录。

```powershell
& ./verify/endurance.ps1 -FastMedia -Rows 420 -Switches 32 -Seconds 0 -Driver wheel -Fonts $env:PHOENIX_TEST_FONTS
```

`-FastMedia` 将滚轮目标速度从每秒 1,150 个逻辑点调到 2,300。采样器比对附件首次进入可见项后的下一帧与对应图片的 onLoad 时间，将至少提前 175 毫秒的附件记为完成淡入。超过 9 行而收起的测试帖单列。报告的 readyImages 要求有已完成淡入的附件，且每条带图的可见项均为已完成或收起。五种预载范围的[实际数据](../docs/phoenix/agents/media.md)使用同一批输入。

### 设置与配置文件

`nsh test src/features/InterfaceSettings.test.ts -j 1` 检查窄屏目录、搜索键盘操作、侧栏顺序、Deck 与需要手动开启的确认项。`nsh test src/features/PreferenceProfiles.test.ts -j 1` 使用本机响应和文件保存替身检查导入、导出、备份、会话切换及冲突处理。正式运行时导出通过 Rust 模块 `PhoenixProfiles` 调用系统“另存为”，导入通过 NSH 文件选择器读取。Linux 桌面需要可用的文件选择器门户。使用新增原生模块的前端需要相应版本的宿主。

### 电源状态与 Linux 长测

滚轮驱动在自己的线程中通过 [SetThreadExecutionState](https://learn.microsoft.com/windows/win32/api/winbase/nf-winbase-setthreadexecutionstate) 为可见测试请求显示器保持开启。只向本次启动的窗口发消息，最小化或 NSH 进入后台时暂停。隐藏恢复和首次循环切页完成后释放显示请求，持续运行期间保留系统运行请求，停止或退出时由该线程释放。系统电源方案保持原样。报告按整分钟的生命周期采样分组，visible 包括仍可见的非焦点窗口，background 单独计算，两种状态同时出现的分钟归入 mixed。

`& ./verify/run-linux.ps1 -Suite endurance -Fonts $env:PHOENIX_TEST_FONTS` 在隔离的 D-Bus、密钥环和 Xvfb 会话中执行同样的 28,800 秒场景。沿用同一数据、四个字重、Twemoji 与窗口尺寸，走 X11 原生滚轮。容器只开放回环接口。日志与报告在本轮打印的 `linux-client-*` 目录中。Linux 每次从 /proc 采样进程 CPU、线程、文件描述符及 smaps_rollup。RSS 含共享驻留页，私有驻留量为 Private_Clean 与 Private_Dirty 之和。Windows 的 Private Bytes 记录私有提交量，两个平台分表呈现。软件 GL 无硬件显存读数。
