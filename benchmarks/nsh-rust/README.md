# Phoenix · NSH Pure Rust 对照组

仅实现[统一阅读场景](../CONTRACT.md)。入口 [src/main.rs](src/main.rs) 直接挂载 Rust 组件，视图见 [src/lib.rs](src/lib.rs)，参数与夹具见 [src/data.rs](src/data.rs)，定时滚动与采样见 [src/measure.rs](src/measure.rs)。[独立分段样例](examples/segments.rs) 另行编译和运行。

## Windows x64 复现

在桌面仓库根目录用 PowerShell 执行。需要 Visual Studio C++ x64 工具、Rust MSVC 编译器及共享输入目录。用 `PHOENIX_INPUT` 指定含有 1000 条帖子、MiSans Regular 和 Bold、头像、表情、PNG 与 GIF 文件的目录。字体由宿主注册，不需要更改系统设置。

```powershell
& ./phoenix/ext/prepare-windows.ps1
$repo = $PWD.Path
$out = Join-Path $repo 'artifacts/phoenix/nsh-rust'
$env:CARGO_TARGET_DIR = Join-Path $out 'target'
$env:CARGO_BUILD_JOBS = '3'
$env:PHOENIX_INPUT = Join-Path $repo 'artifacts/phoenix/bench/input'
Set-Location (Join-Path $repo 'benchmarks/nsh-rust')
cargo build --release --locked --bins --examples
cargo test --release --locked --all-targets
$exe = Join-Path $env:CARGO_TARGET_DIR 'release/phoenix-nsh-rust.exe'
& $exe
```

未设置 `PHOENIX_RUN` 时应用保留交互窗口，可拖选正文、滚动时间线及编辑输入框。操作栏显示计数，未连接社区服务。要自动运行并退出，在同一个会话执行以下命令。

```powershell
$env:PHOENIX_RUN = (New-Item -ItemType Directory -Path (Join-Path $out ([guid]::NewGuid().ToString()))).FullName
$env:PHOENIX_WIDTH = '1440'
$env:PHOENIX_HEIGHT = '900'
$process = Start-Process -FilePath $exe -PassThru -WindowStyle Hidden
$process.WaitForExit()
Get-Content "$env:PHOENIX_RUN/ready.json", "$env:PHOENIX_RUN/done.json"
Remove-Item Env:PHOENIX_RUN
```

Windows 自动场景使用 `background = true` 和 `activate = false`，禁用上次位置恢复，保留系统框架。尺寸指逻辑客户区。每次运行需使用单独空目录。速度、单程距离、预热、滚动、结束静置遵循共享协议。设置 `PHOENIX_CLEAR=1` 可在静置前卸载时间线，用纯文本取代卡片区域。保留图片路径和帖子数据，由 NSH 管理内部解码和绘制资源。

## 采样口径

- 时间线使用 NSH `list`，按帖子 ID 建键，预估高度 200 px，按实际内容测量，重用挂载槽。原文可换行，行尾插入 22 × 22 表情，GIF 与静图显示为 320 × 180 逻辑像素。每个本地文件只生成一条共享 URI，图片通过可见行及预加载槽按需解码。
- 首批非空 `on_viewable_items_change` 和根布局到达后再等一次 `next_frame()` 写入 `ready.json`。这里记录布局完成、可见范围、缩放和已加载图片，未等待全部后台解码结束。
- 滚动时按 `next_frame()` 提供的单调时间换算目标偏移，经 `scroll_to_offset(offset, false)` 提交。正数 `PHOENIX_SPAN` 指定单程上限，默认 60000。CSV 记录回调及目标偏移。评估 GPU 呈现帧需要另采系统数据。
- `done.json` 中 `frames` 为全部回调数，`sample_frames` 为写入 CSV 的记录数。超过 120 秒的滚动只保留最后 8192 项，停止时按时间顺序一次写盘。`max_scroll_px` 与 `last_scroll_px` 取自实际 `on_scroll`，`max_visible_index` 是全程观察到的最大可见下标，从 0 开始。`slots` 为列表创建卡片槽的累计次数。
- `image_loads` 统计配图加载回调，`total_image_loads` 另计头像和表情，重复进入视口可能重复触发。`committed_chars` 为当前输入串字符数，`composition_changes` 统计输入法组合事件。

## 依赖边界

NSH 固定 0.9.0。Windows 平台包默认功能包含 `js` 和 `webview`。本项目关闭所有 NSH 直接依赖的默认功能，Win32 平台仅启用 `svg`、`net`，资源来源限于本地文件。Windows 原生后端通过 DirectWrite、Direct2D、Direct3D 11 及系统图像编解码器工作。Cargo 依赖树包含原生 `nsh-engine`，正常依赖和构建依赖均未引入 QuickJS、WebView2、V8 或 Node.js。可在上述 PowerShell 会话复核。

```powershell
cargo tree --locked -e normal > "$out/tree-normal.log"
cargo tree --locked -e normal,build > "$out/tree-build.log"
dumpbin.exe /imports $exe > "$out/imports.log"
Select-String -Path "$out/tree-normal.log","$out/tree-build.log","$out/imports.log" -Pattern 'nsh-js|quickjs|webview|javascript|node\.dll|v8\.dll'
```

## Windows 实机功能验证

以下是功能检查。性能对照沿用统一采集器的进程数据。证据位于本机 `artifacts/phoenix/nsh-rust/`，截图与基准资源留在本地。

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 1440 × 900，150% 缩放 | 客户区 2160 × 1350 物理像素。12 个卡片槽，实际滚动 4440 px，可见范围从 0–3 移到 18–22，图片错误 0 | `qa-3dbd8635/` |
| 900 × 640，150% 缩放 | 客户区 1350 × 960 物理像素。9 个卡片槽，实际滚动 3720 px，到达 15–18，卸载后保留输入内容 | `qa-8549ca72/`、`final-narrow.png`、`final-cleared.png` |
| GIF 连续播放 | 4 次静置窗口捕获，相邻帧分别有 8060、8060、8051 个不同像素，变化限于首图内部 | `final-wide-1.png` 至 `final-wide-4.png`、`final-wide-changed-pixels.json` |
| 自定义折返位置 | 单程 2100 px，1200 px/s，3500 ms 时回到 0。实际最大偏移 2096.86 px，最远下标 12 | `qa-a4f8a2f0/` |
| 文字与输入 | 拖选正文，向指定窗口发送已提交字符和换行，UI Automation 回读「你好，旅人！」及次行「星がきれいですね。」共 16 字符 | `final-selection.png`、`final-input.png`、`final-input-ui-automation.json` |
| 本地回归 | 5 项通过，包括 344000 px 往返及长时记录的容量、总数和顺序 | `tests.log` |

窗口截图可能包含系统标题栏与边界，尺寸以 `ready.json` 的布局尺寸和 `scale` 为准。输入测试的组合事件计数为 0。另在本机隔离的 NSH 0.9.0 Windows 后端源码上执行 13 项测试，涵盖 RichEdit 选区、TSF、组合事件、缩放后的插入点定位以及绘制表面恢复，全部通过，见 `ime-platform-tests.log`。系统只安装了简体中文输入配置。实际中日文候选窗操作、屏幕阅读器连续朗读仍待人工验收。

## 注音、嵌套动画与选择

```powershell
cargo run --release --locked --example segments
```

样例直接接收预分段文本，独立于计时程序。注音和原字按行内整体排布，使用 `align_text_bottom` 对齐基线，复制时指定原字。窄行宽度 200 px，换行时原字与读音保持在一起。Windows 可跨片段拖选。动画样例将脉冲嵌入跳动节点，尊重系统减少动态效果配置，支持手动暂停及恢复。播放时两次截图相差 3833 个像素，暂停后两次截图逐像素相同。见 `segments-1.png`、`segment-selection.png`、`segments-changed-pixels.json` 及 `segments-paused-changed-pixels.json`。

UI Automation 可读取「星空（ほしぞら）」等子节点及操作暂停按钮。父文本仍有 U+FFFC 对象占位，见 `segments-ui-automation.txt`。接入外部分段数据时需要继续核对跨片段复制、读屏顺序和动画对象离开视口后的行为。
