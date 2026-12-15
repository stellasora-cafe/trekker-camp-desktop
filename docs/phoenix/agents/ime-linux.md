# Phoenix Linux 输入法验收

## 2026-12-15 发行包结果

[完整 GTK 归档](../../../phoenix/verify/linux-release.sh) `linux-client-1797275070018/build/旅人营地 Phoenix.tar.gz` 通过解压启动、1440×900 与 900×640 调整、尺寸恢复、关闭按钮和 Alt+F4 退出。该文件作为只读输入重新运行 6 组实际 IBus 键盘测试，均通过。每组发送前的最后一步都为 0 个请求，发送后恰有 1 个。下表链接保留候选及提交过程，站点为容器回环夹具。

|正文|[默认模式目录](../../../benchmarks/archive/2026-12-14/client/input/) `run-1797275440890-animated-default`|显式异步 `run-1797275517313-animated-async`|
|---|---|---|
|你好吗abc|[通过](../../../benchmarks/archive/2026-12-14/client/input/release-default-baseline.json)|[通过](../../../benchmarks/archive/2026-12-14/client/input/release-async-baseline.json)|
|a你好吗|[通过](../../../benchmarks/archive/2026-12-14/client/input/release-default-pinyin.json)|[通过](../../../benchmarks/archive/2026-12-14/client/input/release-async-pinyin.json)|
|a漢字|[通过](../../../benchmarks/archive/2026-12-14/client/input/release-default-mozc.json)|[通过](../../../benchmarks/archive/2026-12-14/client/input/release-async-mozc.json)|

## 初次输入法对照

在 `linux-client-1797265357239` 发行归档和带动画的时间线上，拼音续写、拼音选词、日文选词通过 6/6。实际服务报告 `IBus 1.5.29-rc2`。脚本在应用窗口显示后从本次进程只读取一项环境设置。每次均只有一个可见的 Phoenix 窗口，打开后自动获得焦点。点击「发帖」后直接打字，无需手动点击正文。

| 调用方设置 | 应用进程实测 `IBUS_ENABLE_SYNC_MODE` | 结果 | 本机 `artifacts/phoenix/platform-check/ime-linux/` 下的证据 |
| --- | --- | --- | --- |
| 未指定 | `0` | 3/3 | `run-1797265720951-animated-default/` |
| 指定异步 | `false` | 3/3 | `run-1797265824558-animated-async/` |

默认设置的 `pinyin/guarded.png` 与 `mozc/guarded.png` 可见 Ctrl+Enter 后的真实候选列表。中文首项是「你好」，第二项是「你好吗」。日文显示 38 项中的第二项「漢字」。两者均保留字母前缀，选词前后没有发帖，明确发送后只收到一次预期正文。

## 复跑

在桌面仓库根目录用 PowerShell 7.2 和 Docker Desktop 的 Linux 容器运行。使用现有 `camp-phoenix-native:0.9.0` 镜像以及已打包的 Linux x86_64 发行归档。

```powershell
$archive = "artifacts/phoenix/linux-client-1797265357239/build/旅人营地 Phoenix.tar.gz"
pwsh -NoProfile -File ./phoenix/verify/ime-linux.ps1 -Archive $archive
pwsh -NoProfile -File ./phoenix/verify/ime-linux.ps1 -Archive $archive -Mode async
```

默认 `-Scenario all` 顺序运行三组独立用例。可用 `-Scenario baseline`、`-Scenario pinyin`、`-Scenario mozc` 单独复跑。默认 `-Timeline animated` 使用 `verify/layout-posts.mjs` 中带 MFM 跳动动画的首帖，`-Timeline static` 只替换首帖正文。默认 `-Mode default` 在启动前移除容器内的 `IBUS_ENABLE_SYNC_MODE`，校验 IBus 1.5.29 下的应用进程值为 `0`。显式 `-Mode async` 在启动前设置为 `false`，脚本检查应用保留该值。

每组均使用全新的 Ubuntu 24.04 用户目录、GNOME Keyring、D-Bus 和 1600×1000 的 Xvfb 桌面。容器限额为 1 CPU、850 MiB。首次运行在独立容器中下载输入法依赖，缓存位于 `artifacts/phoenix/platform-check/ime-linux/debs/`。该步骤不挂载发行包。验收容器以 `--network none` 运行，使用只读挂载的归档和脚本，不编译宿主。临时存储选择 `http://localhost:3000`，合成授权页、时间线、WebSocket 和发帖接口均在容器回环地址。仅接受固定的合成授权 URL。

## 证据与判定

`verify/ime-linux/driver.py` 启动归档中的 `Phoenix`，检查 1440×900 的初始窗口。每次输入前校验 Xvfb、网络接口、可执行文件目录、窗口 PID 和当前活动窗口。通过 xdotool 在 X11 中实际输入按键。GTK 4.14.5 的 IBus 模块接收引擎预编辑和候选确认，应用的发帖框负责提交正文。中文引擎为 ibus-libpinyin 1.15.7，日文引擎为 ibus-mozc 2.28.4715.102。

| 用例 | 输入及确认 | 请求断言 |
| --- | --- | --- |
| `baseline` | 输入 `nihao`，按 2 选「你好吗」，切换英文后输入 `abc` | 确认与续写时零请求，最后按 Ctrl+Enter 恰好提交一次 `你好吗abc` |
| `pinyin` | 先输入 `a`，切换智能拼音，输入 `nihao`，候选依次显示「你好」「你好吗」。在候选框可见时按 Ctrl+Enter，再按 2 选第二项 | 候选期间与确认后均零请求，留在同一输入法再按 Ctrl+Enter 恰好提交一次 `a你好吗` |
| `mozc` | 先输入 `a`，切换 Mozc，按 `Zenkaku_Hankaku` 启用假名。输入 `kanji` 生成「かんじ」，两次空格从「感じ」移到「漢字」。候选时按 Ctrl+Enter，再按 Enter 确认 | 候选期间和普通 Enter 均零请求，留在同一输入法再按 Ctrl+Enter 恰好提交一次 `a漢字` |

检查点保存在 `artifacts/phoenix/platform-check/ime-linux/run-*/<用例>/`。每个 `report.json` 记录应用进程的 `clientSyncMode`、IBus 事件、按钮采样色、发帖请求数及已接收的正文。采样色以同一窗口空白时和输入首字母后的按钮为对照。请求计数以 `requests.jsonl` 中实际收到的 `notes/create` 和 `accepted` 为准。`keys.log` 记录驱动发出的按键和时间。拼音和日文用例的 `candidates.png`、`guarded.png`、`selected.png`、`sent.png` 覆盖私有显示器全屏，以便一并保留独立候选窗。Mozc 的候选列表由外部渲染进程显示，脚本以两次预编辑转换和最终的 `CommitText` 校验选择过程。

软件渲染且限为单核时，按钮样式可能晚于正文变化。脚本在关键步骤最多等待 4 秒采样按钮，期间不补按键。`waitMs` 是采样前的等待时间，包含 550 毫秒的固定等待和轮询开销。默认模式下本次智能拼音、日文确认后分别等待 1181、984 毫秒采到可用态。显式异步模式的日文场景输入首字母后等待了 2751 毫秒。该记录用于复现异步界面变化，不宜用作按键响应延迟基准。

## 回归定位

Ubuntu 镜像自带的软件源提供 IBus 1.5.29-2。默认同步处理曾在中文和日文确认后打印 `ibus_input_context_post_process_key_event: Type 'h' is not supported`，界面残留预编辑串。显式使用异步模式可以消除残留。含动画时间线在软件渲染持续重绘时，还会延迟 NSH 的组合结束通知，表现为选词后发送按钮仍禁用。两项修正均在 [Linux 宿主补丁](../../../phoenix/ext/nsh-linux-0.9.0.patch) 中，作用于构建时的私有源码副本。使用 IBus 1.5.29 且调用方没有指定同步模式时，宿主自重启一次设置进程变量。组合结束回调使用与文本变更相同的 `HIGH_IDLE` 优先级。

测试覆盖 Ubuntu 24.04、X11、GTK 4 和这两个 IBus 引擎。Wayland、Fcitx、物理键盘和 Windows 的微信输入法候选交互均在此项范围之外。

## 独立 GTK 包复测

本地 `linux-client-1797293996926` 的 Release 归档使用带动效的时间线，分别在默认模式 `run-1797294335231-animated-default` 和显式异步模式 `run-1797294411496-animated-async` 验证。两种模式各自通过普通输入、智能拼音、Mozc，共 6/6。[脱敏记录](../../../benchmarks/archive/2026-12-14/client/ime-linux/) 包含各轮预编辑、确认和发送计数。这组输入法结果对应上述 Linux 构建。导航与提示调整后的 [GTK 双尺寸回归](../../../benchmarks/archive/2026-12-14/client/navigation/linux.xml) 单独记录。
