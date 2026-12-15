# Phoenix 原生阅读区原型

独立 Cargo 工程。只读取本地对照数据，窗口中保留原生系统边框。帖子、时间线、文字选择、媒体和输入框运行在 Rust 进程内。标题切换和操作栏为静态文案，账号、联网、发帖、安装器和发布流程均在本次评估范围外。

## 运行

Windows x64 使用 PowerShell 7、Git、Rust stable MSVC、Visual Studio C++ x64 工具和带 `fxc.exe` 的 Windows SDK。先在已加载 MSVC 和 SDK 的 PowerShell 中操作。可用 `GPUI_FXC_PATH` 显式指定着色器编译器。以下命令从桌面仓库根目录执行，`$fixture` 为 Phoenix 对照组生成的输入目录。

```powershell
$env:CARGO_BUILD_JOBS = '3'
./prototype/build-windows.ps1 -Test
$env:PHOENIX_INPUT = (Resolve-Path -LiteralPath $fixture).Path
& ./artifacts/bin/phoenix-gpui.exe
```

输入目录须含 `notes.json`、`MiSans-Regular.ttf`、`MiSans-Bold.ttf` 和帖子记录引用的图片。正式对照使用 1,000 条帖子，334 条有自定义表情，334 条有媒体，其中 84 条为 320 × 180、每帧 100 ms 的 12 帧 GIF。应用按路径读取，仓库里仅保留源码、依赖锁和构建描述。

定时运行时指定空输出目录。测量脚本可在进程启动前设置下列变量，退出后读取结果。

| 变量 | 默认值 | 对应行为 |
| --- | ---: | --- |
| `PHOENIX_INPUT` | 必填 | 固定输入目录 |
| `PHOENIX_WIDTH` / `PHOENIX_HEIGHT` | 1440 / 900 | 逻辑客户区。窄窗用 900 / 640 |
| `PHOENIX_RUN` | 未设置 | 未设置时交互运行。设置时写入该目录并自动退出 |
| `PHOENIX_IDLE_MS` | 10000 | 首批帖子绘制后的静置时长 |
| `PHOENIX_SCROLL_MS` | 30000 | 依单调时钟滚动的时长 |
| `PHOENIX_SPEED` | 1200 | 每秒移动的逻辑像素 |
| `PHOENIX_SPAN` | 60000 | 单程逻辑像素，正数。到达后折返 |
| `PHOENIX_SETTLE_MS` | 12000 | 滚动后静置时长 |
| `PHOENIX_CLEAR` | 0 | 设为 1 时滚动结束后移走列表并清退图片，退出前确认纯文本页至少重绘两次 |

macOS 和 Linux 从 `prototype/` 执行 `cargo build --release --locked --bins --examples` 及 `cargo test --release --locked`，由当前平台提供图形、字体和窗口系统依赖。实际验收平台以对照报告为准。

## 依赖和 Windows 调度

[Cargo.toml](Cargo.toml) 固定 GPUI Fast 和 GPUI Fast Platform 0.1.23、GPUI Base 1.0.0。GPUI Base 关闭默认特性并选择 `gpui-fast`。完整解析结果见 [Cargo.lock](Cargo.lock)。Windows 运行时依赖树可用 `cargo tree --locked --manifest-path artifacts/gpui-native/app/Cargo.toml --edges normal --target x86_64-pc-windows-msvc` 查验。应用没有使用 QuickJS、WebView 或 JavaScript 扩展宿主。

Windows 构建使用 [build-windows.ps1](build-windows.ps1)。脚本从锁文件解析 `gpui-fast-windows 0.1.23`，复制到忽略目录 `artifacts/gpui-native/` 后应用 [windows-frame-request.patch](windows-frame-request.patch)。临时 Cargo 清单通过路径引用该副本。Cargo 全局源、正式版和其他平台源码保持原状。

在本机，官方 0.1.23 窗口首次启动的三次独立测试均出现首屏后定时滚动未自行唤醒的情况。由窗口外部事件触发一次绘制后可继续。窗口可见后用定时器额外等待 80 ms 也复现了停滞。代码路径见上游 [platform.rs](https://github.com/longbridge/gpui-fast/blob/main/crates/gpui_platform_windows/src/platform.rs) 和 [frame_schedule.rs](https://github.com/longbridge/gpui-fast/blob/main/crates/gpui_platform_windows/src/fast/frame_schedule.rs)。源码核对以锁定的 crates.io 版本为准。

启动阶段窗口尚未满足呈现条件时，原逻辑先清理唤醒信号并跳过该窗，窗口的请求位仍可能为真。下一次请求会被当作已有请求合并。补丁把取走请求位移到可见性判断之前，保留原始绘制条件。没有额外的刷新循环。该修复只覆盖 Windows 帧调度。图集分配、上传、回收仍由上游处理。

## 测量边界

- [feed.rs](src/feed.rs) 加载共享数据并复用同名资源路径。[scene.rs](src/scene.rs) 载入两份 MiSans 并校验字体族，用 `ListState` 动态测量和复用可见区域，宽度变化时重新测量。首次列表布局和绘制后写 `ready.json`。图片异步解码，首屏标记允许媒体仍在加载。
- [card.rs](src/card.rs) 保留换行和自动折行，用最后一行字形位置放置独立的 22 px 自定义表情。表情与正文分离，选择结果保留正文。操作栏的零计数隐藏。读屏语义由文章标签和多行编辑框标签提供。
- [media.rs](src/media.rs) 维护按访问顺序清退的解码缓存，常规预算为 32 个资源、16 MiB 已统计的像素数据，保留当前最新的单个资源。统计值按已取得的各帧字节求和，不包含后台未领取解码结果、图集与驱动显存。清退时显式调用 `drop_image`。GIF 使用解码帧延迟和单调时间选帧，可见时在下一帧到点唤醒，失去焦点仍播放。共享样本使用相同帧延迟。
- [measure.rs](src/measure.rs) 在 `on_next_frame` 采样并调用 `ListState::scroll_by`。结尾将目标位移写入 `frames.csv`，将上一轮实际布局的首行及行内偏移写入 `visible.csv`。超过 120 秒的运行只保留末尾 8,192 个样本，`done.json` 另存全程总回调次数、到达的最大首行、构建过的不同行数、绘制次数和媒体统计。回调计数与 GPU 实际呈现帧数需分开分析。

## 交互探测

[experience.rs](examples/experience.rs) 是独立可执行文件。预先分好四段日文，保留两个注音词组。共用 `TextSelectionHandle` 记录正文顺序，单独放置注音，整组提供含读音的无障碍标签。外层位移动画包含独立的局部透明度动画。这里没有 MFM 解析器。

```powershell
$env:PHOENIX_PROBE = Join-Path $PWD 'artifacts/experience'
& ./artifacts/bin/experience.exe
```

未设置 `PHOENIX_PROBE` 时可手动操作。设置后在实际布局的首尾片段间向窗口派发按下、移动、抬起事件，读取选中文字，再通过 `EntityInputHandler` 对多行输入控件执行中日文预编辑与候选替换。写出 `experience.json`，约 10 秒后退出。该程序单独运行，不进入时间线性能样本。

Windows 实机探测得到正文「旅人と星を見に行こう。」。两个动画均执行，截图可见整行移动。输入框在月亮表情后产生中文预编辑区间 `2..7`，提交「旅人」并换行后产生日文预编辑区间 `5..7`，候选「星」将区间缩至 `5..6`，随后成功解除标记。区间单位为 UTF-16 码元。Windows UI Automation 可读取含注音的分组以及多行编辑框当前值，也可对基准页输入框设置中日文文本。

下一阶段体验验证需覆盖任意宽度下跨行注音与碰撞、旋转和缩放嵌套后的命中测试、越过虚拟列表卸载边界的拖选、各平台真实输入法候选窗定位及撤销、读屏器导航和无障碍动作。当前探测的覆盖范围为单行注音、两级动画、片段间选择、组件输入协议和 Windows UI Automation。
