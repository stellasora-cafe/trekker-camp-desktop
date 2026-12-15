# Phoenix 桌面平台

## 接线

平台接口从 `phoenix/src/platform/index.ts` 导出。主窗口使用 `id="main"`、`closeOnPress={false}`，关闭事件交给 `installDesktop(...).close()`。创建时传入 `closeToTray()`、`beforeQuit()`、`onNotification(id)`，可选 `icon` 与 `onHiddenChange(hidden)`。收起到托盘通知一次 `true`，托盘、再次启动和点击通知唤回时通知一次 `false`。退出前等待草稿处理，保存失败或取消时恢复主窗口。根组件清理时调用 `dispose()`。

- `createCredentials(origin, profile?)` 和 `createDraftStore<T>(origin, userId, profile?)` 均返回异步 `load / save / clear`，缺失记录返回 `null`。相同键的操作按请求顺序执行。按站点、配置和草稿所属账号分键。草稿仅保存可序列化字段和服务端附件 ID。
- `createDesktopPreferences(origin, userId)` 使用 NSH Storage，访客传 `null`，`load()` 返回 `{ closeToTray, notificationsEnabled }`，`save(settings)` 写入两个开关。站点或账号变化时重新加载，旧请求不能覆盖新账号。
- `requestNotifications()` 由用户启用通知时触发，`showNotification({ id, title, body?, silent? })` 发送精简通知。`setBadge(count)` 设置未读数，退出账号、授权失效、已读后调用 `clearNotifications()`。系统操作会串行执行。当前账号的通知定位交给上层使用回传 ID 校验。
- `openExternal(url)` 仅接受没有用户名和密码的 HTTP(S) 链接。`pickImages(limit?, maxBytes?)` 返回 `File[]`，用户取消返回空数组。默认最多 16 张、单张 30 MiB，按文件头识别 PNG、JPEG、GIF、WebP、AVIF。

## 存储与构建决策

Windows、Linux 和 macOS 通过同一组 `PhoenixVault.load / save / clear` 方法访问原生模块。原生代码读取 `nsh_core::data_dir()`，前端仅提供作用域。固定子目录 `phoenix-vault` 以作用域摘要选择记录。先写密文临时文件并同步，再替换旧记录。清理时可以直接删除文件与残留的临时密文，无需先解密。凭据和草稿均不进入 NSH Storage。

- Windows 沿用当前系统用户的 DPAPI，数据目录和作用域作为附加熵。旧版平台宿主与新版签名资源包使用相同的文件格式。
- Linux 使用 [Secret Service](https://specifications.freedesktop.org/secret-service/latest/) 默认集合和加密 D-Bus 会话。macOS 使用 [Keychain](https://developer.apple.com/documentation/technotes/tn3137-on-mac-keychains) 通用密码项。每个应用数据目录在系统密钥库中存放一把随机 32 字节密钥。每次读写重新查询密钥，首次并发写入串行建立密钥。原文件存在时拒绝用新密钥覆盖缺失的旧密钥。
- Linux 与 macOS 在本地使用 [RustCrypto XChaCha20Poly1305](https://docs.rs/chacha20poly1305/latest/chacha20poly1305/) 加密和认证记录。每次保存生成随机的 24 字节 nonce，目录及作用域作为附加认证数据。系统密钥库仅接收密钥，草稿长度不受系统密码项容量限制。
- 无数据目录、密钥库不可用、锁定或拒绝时，写入会明确失败。协议层提示本次登录无法持久化。Linux 与 macOS 在内存中保留最近一次草稿，编辑器提示临时状态并在退出前重试保存。旧密文保留，成功重试或主动清理后移除临时草稿。Windows 写入失败时继续由编辑器保留未保存的草稿并阻止误退出。

Windows 使用 `phoenix/ext/prepare-windows.ps1` 配置当前进程的 MSVC、Windows SDK、libclang、Rust 及最多两个 Cargo 编译任务。测试使用独立应用 ID 和独立 APPDATA、LOCALAPPDATA。开发测试和 OTA 实验均在已忽略的 `artifacts/phoenix/platform-check/m5/`，严禁将签名材料、账号或测试目录打入 ZIP。

## 授权、窗口与重启

- [控制器](../../../phoenix/src/app/controller.ts) 对窗口关闭、应用退出和前端包重启使用同一个退出检查。浏览器授权期间提示用户先完成或取消登录。选择取消后旧授权立即失效。仅当凭据已经开始写入时，才等待该次写入及随后的删除。清理完成前不开放新站点和重启入口。确认完成后加载偏好及草稿时显示连接状态，原授权的取消按钮已关闭。
- [协议客户端](../../../phoenix/src/camp/index.ts) 在凭据写入结束并核对授权仍有效后，才允许受保护的请求。取消期间的迟到结果不会恢复登录。相邻两次授权按旧写入、清理、新写入的顺序处理。
- [平台凭据存储](../../../phoenix/src/platform/vault.ts) 在删除凭据失败时拒绝读取旧记录，向用户提示在登录设备中撤销授权。常规 Storage 仅在此处记录按站点、登录配置隔离的 `skipRestore` 标记，值为 `1`。成功删除或新授权成功写入后移除。若密文无法删除且常规存储也拒绝写入，当前进程继续拒读，重启后缺失标记时本机仍可能重新读到旧文件。此时应先从站点撤销该设备。

### 2026-12-15 授权回归

在 `phoenix/` 使用 NSH 0.9.0 单任务执行以下测试。网络、授权、凭据和更新由测试提供合成响应。窗口生命周期使用真实 `App.tsx` 与 headless 引擎，更新测试检查重启入口的调用次数。签名校验、系统桌面和密钥库的实机检查另见专项记录。

```sh
nsh test src/app/desktop-lifecycle.test.ts -j 1
nsh test src/camp/client.test.ts -j 1
nsh test src/app/composer.persistence.test.ts -j 1
nsh test src/app/updates.test.ts -j 1
nsh test App.test.tsx --filter 'cancels browser login' -j 1
```

- [窗口回归](../../../phoenix/src/app/desktop-lifecycle.test.ts) 5 项通过。覆盖等待授权时的关闭、退出、更新，取消后可退出或重启。关闭至托盘期间仅上传一次图片，尝试退出会唤回编辑器，文字和附件保持可用。未保存的新草稿会阻止更新，明确丢弃后仅重启一次。删除失败的同一条凭据在带标记的新应用中不触发读取，账号接口请求为 0 次。去掉标记的对照正常恢复，账号接口请求 1 次。正常删除后再次打开仍是访客。加载原生模块并替换凭据接口的头测记录位于 `artifacts/phoenix/logs/app-lifecycle-controlled.xml` 和同名 `.log`。
- 独立副本位于 `artifacts/phoenix/platform-check/m5/lifecycle-1797279632728/`。客户端 17 项、草稿 10 项、更新 2 项、原登录取消 1 项通过，见 `final-{client,persistence,updates,cancel}.xml`。额外 4 项见 `final-minimized.xml`。该副本的 `host/LifecycleProbe.tsx` 绑定测试快捷键调用 `Window.minimize()`，再模拟进入后台和唤回。期间授权轮询 2 次，确认成功。延迟 4500 毫秒的图片在最小化、隐藏至托盘及关闭请求中均保留对应草稿。独立可读凭据对照见 `vault-control.xml`。
- 在上述副本目录用 `node credential-disk.cjs` 运行文件锁对照。脚本调用真实平台存储逻辑，在临时目录用随机密钥和合成记录模拟原生密文，独立 PowerShell 进程用 `FileShare.Read` 持锁。Windows 删除返回 `EBUSY`，文件仍在。常规存储可写时，同进程与新加载的模块均拒绝旧记录，仅写入 1 个值为 `1` 的标记。解锁后新授权覆盖和重试删除均成功。若同时拒绝标记写入，新模块仍读到原记录。详见 `disk-after.log`。
- `verify/macos.sh` 通过 Bash 语法和两段嵌入 JS 语法检查。有无 MiSans 两种配置、生成的 Keychain 探针和原生测试均通过静态检查。保留轮播、单图、缩放与遮罩四个截图断言，回补游标合成对照接受 `n80`、拒绝 `n82`。日志为 `macos-and-types.log`，本轮未运行 macOS 或 Keychain。

## 验证记录

2026-12-14，Windows x64、NSH 0.9.0、Rust stable MSVC 1.100.0。以下日志相对 `artifacts/phoenix/platform-check/m5/`，只覆盖平台隔离副本。

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| Rust 格式与离线锁定单测 | 通过，5/5，含 4 项 DPAPI 和文件测试，覆盖跨目录、实际文件锁拒写、保留旧草稿、损坏密文 | `format.log`、`native-tests.log` |
| NSH 类型检查 | 通过 | `nsh-check.log` |
| NSH 无界面测试 | 12/12，含 5 项 Rust 与 7 项平台用例。模拟 Windows 无数据目录时拒写，模拟 Linux、macOS 断言临时草稿可恢复、写入报告失败、普通存储为空 | `headless.log`、`headless.junit.xml` |
| Windows 开发宿主 | 已用模拟会话和草稿对真实 DPAPI 执行写入、读取、账号和站点隔离、排队删除，1/1 | `windows-initial.log`、`windows-test.log` |
| Windows 独立进程 | 两个密文记录均无明文，系统托盘图标已注册，收起、托盘唤回、关闭、再次启动唤回的状态依次为 H、V、H、V | `runtime.log` |
| 签名包与重启 | 独立 build 2（33,434 字节）由本地签名清单下载，重启后成为 current.nshpkg，可恢复旧进程的凭据、草稿及偏好。新包完成草稿写回，清理后再次启动无遗留记录 | `ota-publish.log`、`ota-verify.log`、`ota-manifest.log`、`runtime-1797255748320/report.json` |
| Windows 通知 | 系统接受静默通知，实际通知历史包含目标记录。调用测试应用注册的 Windows 激活回调后，收到原通知 ID 并唤回隐藏窗口 | `runtime.log`、`runtime-1797255748320/report.json` |
| 跨平台改动后的 Windows 热更新 | 旧版平台宿主加载 34,652 字节的新版签名资源包，恢复旧凭据、草稿和偏好，使用新版资源写回草稿。托盘、通知唤回和清理后重启均通过 | `ota-current/runtime.log`、`ota-current/runtime-1797256842853/report.json` |
| Linux 原生加密与文件模块 | 单测 2/2，覆盖大草稿、随机 nonce、错密钥、错账号、截断、密文损坏及密钥丢失保护 | `unix/test-rust.log` |
| Linux 系统密钥库 | Ubuntu 24.04、GNOME Keyring 46.1，在三个独立 D-Bus 会话执行 8 步。并发写入只建立一把密钥，跨进程读取，锁定与总线拒绝访问时旧文件不变，重新登录恢复，密钥丢失与无服务时拒写，可离线清理 | `unix/system-keyring.log` |
| macOS 系统密钥库 | `aarch64-apple-darwin` 的文件和 Keychain 模块通过 `cargo check --tests`。没有 Mac 实机，未验签名身份、钥匙串授权弹窗、持久化及系统通知 | `unix/apple-check.log` |
| Apple Silicon 原生模块 | Rust 1.100.0 以 `cargo check --manifest-path ext/phoenix-native/Cargo.toml --tests --locked --target aarch64-apple-darwin` 交叉检查完整模块。包含 NSH 0.9.0、MFM、图像和 Keychain。未链接 AppKit 程序 | [完整记录](../../../benchmarks/archive/2026-12-14/client/apple-native.txt) |

独立进程实验复用了 `artifacts/phoenix/package-first/` 里的 release EXE，加载同版本 NSH 编译的独立平台测试入口。专用 ID 是 `cafe.stellasora.camp.phoenix.platformtest`。系统托盘通过 Shell_NotifyIconGetRect 定位该进程的图标并向其投递选择事件，通知通过 INotificationActivationCallback 自动化激活。没有手工点击或连接生产站点。正式实验应用的通知定位页面和整体 OTA 回滚由集成测试另验。

## 重跑平台测试

在桌面仓库根目录打开独立 PowerShell 进程。以下命令使用本机留存的平台副本，避免与主工程共享 `.nsh`。更新副本时复制 `phoenix/src/platform/` 至 `m5/app/platform/`，同步原生模块的 Cargo.toml、Cargo.lock 与 src 到 `m5/app/ext/phoenix-native/`。运行时需要可用的 NSH 0.9.0、Node.js、Windows PowerShell 与 PowerShell 7。

```powershell
$work = Join-Path $PWD 'artifacts/phoenix'
$m5 = Join-Path $work 'platform-check/m5'
$env:NSH_HOME = Join-Path $work 'tool/nsh'
$env:NSH_CACHE = Join-Path $m5 'cache'
$cli = Join-Path $env:NSH_HOME 'bin/nsh.exe'
& ./phoenix/ext/prepare-windows.ps1
$env:CARGO_TARGET_DIR = Join-Path $m5 'target'
$env:APPDATA = Join-Path $m5 'profile/Roaming'
$env:LOCALAPPDATA = Join-Path $m5 'profile/Local'
$env:TEMP = Join-Path $m5 'tmp'
$env:TMP = $env:TEMP
Set-Location -LiteralPath "$m5/app"
$manifest = 'ext/phoenix-native/Cargo.toml'
cargo +stable-x86_64-pc-windows-gnu fmt --manifest-path $manifest --check
cargo test --locked --offline --manifest-path $manifest
& $cli check
& $cli test --jobs 2
& $cli test ./platform/tests/platform.test.ts --target windows --filter 'Windows encrypts'
node.exe "$m5/ota-current/verify-ota.mjs" "$m5/ota-current/ota-shell/PhoenixPlatform.exe"
```

最后一行仅使用已生成的专用测试包与本机 127.0.0.1 的 43882 端口，每轮创建独立 `runtime-*/`，结束时注销该测试 ID 的 Windows 通知注册。实验签名证书有效期为一天。过期后须用测试键重新签发并生成签名包与清单，不应复用正式发布签名。

### 在 macOS 图形会话复验

2026-12-15 项目所有者确认当前没有可用 Mac。保留实机验收项，独立记录已通过的交叉检查与平台分支测试。

在桌面仓库根目录运行 [macos.sh](../../../phoenix/verify/macos.sh)。需要 NSH 0.9.0、Rust、Xcode 命令行工具、Node.js 与 npm，保留本机回环端口 30287。脚本输出临时工程的绝对路径，在其中安装 ws 8.23.1，执行 Rust 单测、`nsh check`、`nsh test --target macos` 和 `nsh package --target macos`。打包前恢复原始应用 ID、站点资源地址和密钥库服务名。

```bash
bash phoenix/verify/macos.sh
PHOENIX_TEST_FONTS=/path/to/misans-v1 bash phoenix/verify/macos.sh
```

两行任选一行。第二行指定本地获授权的字体目录。未提供时，`ui.log` 明列 `SKIP MiSans`，回环资源更新、断线恢复、Keychain 和输入用例照常运行。可选的 `PHOENIX_TEST_EMOJI` 指向含 `1f319.svg` 的 Twemoji 目录。脚本不会将字体和表情复制进应用。

| 验收项 | 成功条件与产物 |
| --- | --- |
| 原生窗口与字体 | `macos.xml` 中四项用例全部运行。真实 App.tsx 在 1440×900 和 900×640 各保留 guest、feed、motion、dark、detail、compose、hot 截图，窄屏另有 widgets。提供字体时，`assets-served.json` 必须包含四个 MiSans WOFF2 路径，两种尺寸的“旅人”粗体片段均须解析到 MiSans、字重 630。该断言检查 NSH 样式，具体字形回退和画面仍要核对截图。 |
| 回环服务 | [原生夹具](../../../phoenix/verify/native-fixture.mjs) 仅向测试应用提供本地合成数据。`recovery.json` 两轮各经历首次 503、一次中断提交、一次回读和以最后确认的时间线页首 n80 为游标的重连。需显示客户端发帖前漏掉的 n81，按 n84、n83、n82、n81 的次序排列。两轮注销后经 WebSocket 推送静态资源变更，`hot-requests.json` 中的图标版本依次为 2 和 3，窗口须显示更新后的站名。签名 `.nshpkg` 安装、重启与回滚需独立验证。 |
| 系统凭据 | [平台探针](../../../phoenix/src/platform/tests/PlatformProbe.tsx) 的持久化分支在临时副本中启用，要求有本机目录、会话与草稿均可读写、作用域隔离、清理后为空、普通 Storage 为空。两个 App.tsx 场景均检查设置页没有临时登录提示。整轮还要求在测试服务名下找到钥匙串记录。 |
| 组合输入 | 独立 App.tsx 场景使用本地桩记录发帖请求。`app.compose` 标记 `yingdi` 时发送按钮须禁用，⌘+Enter 零提交。取消组合后 Enter 换行，再按 ⌘+Enter 仅提交一次中日文正文。该 API 由 NSH 0.9.0 的 `nsh-testing/src/module.rs` 提供，系统拼音和假名候选选词需另验。 |

NSH 0.9.0 的 `nsh-macos-host/src/lib.rs` 为测试应用接收独立 `--data-dir` 和缓存路径。临时工程中的 [system_vault.rs](../../../phoenix/ext/phoenix-native/src/system_vault.rs) 仅将 Keychain 服务名换成当次生成的 `cafe.stellasora.camp.phoenix.uitest.<UUID>`，目录摘要继续区分各个账户。脚本在写入前检查该服务名为空，正常退出、用例失败和 HUP、INT、TERM 退出均按当次服务名逐条清理，发现清理失败时输出提示并结束验收。清理使用 Apple [security 命令的通用密码查找与删除逻辑](https://github.com/apple-oss-distributions/Security/blob/main/SecurityTool/macOS/keychain_find.c)。强制终止或断电时可按临时目录的 `test-service.txt` 核对遗留测试项。

2026-12-15 的 Windows 侧检查通过 Bash 语法。在独立目录执行脚本内的 JS 生成器，生成包含 Keychain、MiSans、预编辑和更新的测试入口，通过 NSH 0.9.0 类型声明下的 TypeScript 检查。另以 macOS 平台分支在无界面宿主中跑通 1440×900、900×640 两项[阅读及发帖回归](../../../benchmarks/archive/2026-12-14/client/layout-final/headless-macos.xml)。三个系统共用 [native-results.mjs](../../../phoenix/verify/native-results.mjs) 检查双尺寸截图、写请求、重连游标、静态资源热更新及字体注册结果。用模拟的 security 命令覆盖正常退出、失败、三种中断处理、服务名冲突、查询失败和清理被拒绝。**本次未运行 macOS 图形会话、真实 Keychain 或 macOS 打包。** 仍需 Mac 实机检查授权弹窗、跨进程恢复和签名应用身份。

### 重跑 Linux 与 macOS 模块检查

以下命令在桌面仓库根目录执行，复用已忽略目录中的 `unix/test-core` 轻量测试工程和本机 Rust 镜像。它直接引用 `unix/native/src/entry.rs` 与 `system_vault.rs`，用容器临时目录替代 NSH 提供的数据目录。独立的 HOME、会话总线、密钥库和随机测试密码仅存在于一次性容器中。仅在隔离容器内运行 `check-vault.sh`，它会锁定并清除测试集合中的密钥。此检查范围限于原生账户模块，全应用 Linux 验收由主流程执行。

```powershell
$unix = Join-Path $PWD 'artifacts/phoenix/platform-check/m5/unix'
Copy-Item ./phoenix/ext/phoenix-native/src/entry.rs,./phoenix/ext/phoenix-native/src/system_vault.rs "$unix/native/src" -Force
$commands = @'
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends dbus-x11 gnome-keyring
cargo build --locked --manifest-path test-core/Cargo.toml
cargo test --locked --manifest-path test-core/Cargo.toml
timeout 40 bash check-vault.sh
rustup target add aarch64-apple-darwin --toolchain 1.100.0
cargo check --locked --manifest-path test-core/Cargo.toml --tests --target aarch64-apple-darwin
'@
docker.exe run --rm --cpus=1 --memory=1700m --pids-limit 256 --workdir /work `
  --mount "type=bind,src=$unix,dst=/work" -e CARGO_BUILD_JOBS=1 `
  -e CARGO_PROFILE_DEV_DEBUG=0 -e CARGO_PROFILE_TEST_DEBUG=0 -e CARGO_TARGET_DIR=/tmp/phoenix-vault-target `
  --entrypoint bash camp-phoenix-eval:rust-1.100 -euc ($commands.Replace("`r", ""))
```
