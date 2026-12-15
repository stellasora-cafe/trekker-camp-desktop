# 输入框、遮罩动画与平台资源

Windows 测量的是 Windows 11 x64 的 Phoenix Release 进程，GTK 测量在 Ubuntu 24.04 的 Xvfb 软件绘制会话中进行。这里只比较同平台相同负载。业务客户端的时间线、页面往返和长时间运行另见[耐久记录](endurance.md)。

## Windows 文本服务

在 8 小时诊断过程中，隐藏与重现、打开详情、通知和设置没有造成稳定的句柄增长。每隔四次往返打开一次发帖框，关闭后总数约增加 6。取该测试进程的 Windows PSS 快照后，增量集中在未命名 Event。随后用相同版本的 Windows Release 运行器分别挂载普通面板、背景模糊、过渡动画和各类原生输入框。测试窗口不激活，不向系统桌面发送按键。

[输入探针](../../../benchmarks/windows/input-panels.tsx)每组挂载并销毁 10 次，挂载 170 ms，卸载 120 ms。每组后等待 600 ms 取样。[计数器](../../../benchmarks/windows/input-events.cpp)先验证进程来自指定的隔离测试副本，仅输出未命名 Event 的数量。数据以实际进程返回值为准，系统服务启动、线程池和定时器仍有少量波动。

|组末|[NSH 原版](../../../benchmarks/archive/2026-12-14/client/input/baseline.csv)|[按需激活 TSF](../../../benchmarks/archive/2026-12-14/client/input/tsf.csv)|
|---|---:|---:|
|初始普通面板|161|163|
|首次单行输入 × 10|228|197|
|多行输入 × 10|289|199|
|自动聚焦 × 10|349|199|
|再次自动聚焦 × 10|408|198|
|再次单行输入 × 10|468|199|
|首次单行后到最后一次输入的变化|+240|+2|

- 额外的隔离实验只保留 NSH 的 RichEdit 编辑器、一个不显示的 Win32 窗口和同样的消息。每 10 次采样，启用 `SES_USECTF` 的进程总句柄为 297、357、417、477、537、597。等待 1.2 秒后仍为 597。移除 DirectWrite 或在控件销毁前重置编辑标志时增长保持。关闭这项文本服务的诊断组每次均为 139。
- 保留系统文本服务，在 UI 线程持有一份激活引用，同样的六次采样均为 292。每次 `EnumDocumentMgrs` 返回零个文档。退出激活并等待后为 243。证据定位到本机反复激活与停用 TSF 的生命周期，未对输入法厂商或 Windows 内部的分配点归责。
- [补丁](../../../phoenix/ext/nsh-windows-0.9.0.patch)在首次创建输入框时由 NSH 的 `Surface` 保留线程管理器。每个 RichEdit 和其选区、撤销栈、预编辑文本仍各自销毁。界面停止时先释放焦点，再在同一 UI 线程配对调用 [Activate](https://learn.microsoft.com/en-us/windows/win32/api/msctf/nf-msctf-itfthreadmgr-activate) 和 [Deactivate](https://learn.microsoft.com/en-us/windows/win32/api/msctf/nf-msctf-itfthreadmgr-deactivate)。创建服务失败时仍走 NSH 的输入路径。启动时直接激活的对照初始私有提交为 63.55 MiB，按需激活的初始值为 56.90 MiB。此处是定位输入资源的专用测试，首屏和空闲内存以完整产品为准。
- [构建脚本](../../../phoenix/ext/stage-windows.ps1)只对隔离目录中的 0.9.0 应用补丁。打包时通过 Cargo 元数据核对实际链接路径，将补丁和依赖声明放入对应源码。变更 Windows 原生层需要更新宿主。仅下发 TSX 包无法改变原有进程中的文本服务。

按 [构建说明](../../../phoenix/BUILD.md) 指定 NSH 后，在仓库根目录执行 `pwsh -NoProfile -File ./benchmarks/windows/input-lifetime.ps1`。也可用 `-ReleaseDirectory` 指向以前一次耐久构建的 `out/Phoenix Endurance` 目录。脚本只改新副本里的应用标识和场景包。20 个采样点缺失、进程异常或预热后每次输入仍累积至少一个事件时测试会失败。输入法的候选与发送验证见[输入法验收](ime.md)。

### Windows 实际客户端

[Release 切页回归](../../../benchmarks/archive/2026-12-14/client/switch-1200/analysis.json)连续打开详情、通知、设置与发帖框并返回。1,200 次切换包含 150 次编辑器打开与关闭。此后滚轮连续浏览 250 条，隐藏和恢复均通过。取每个指定导航事件后首个[进程样本](../../../benchmarks/archive/2026-12-14/client/switch-1200/process.csv)，初次打开前 696 个句柄，包含了框架及文本服务预热的差异。预热以后 201 至 1,200 次，句柄总数减少 14 个，原有每次重新打开都累积的约 6 个事件消失。

|已切换|句柄|GDI|USER|私有提交 MiB|
|---:|---:|---:|---:|---:|
|201|801|35|50|184.28|
|401|795|35|50|199.48|
|601|795|35|50|192.36|
|801|788|35|50|192.93|
|1001|788|35|51|194.16|
|1200|787|35|51|194.80|

## GTK 遮罩与输入

同一份 Linux 发行运行器与动画时间线，切换四个分别编译的 TSX 包。均使用 IBus 中文拼音，选中第二候选后正文为 `a你好吗`，显式发送前零请求，发送后一个请求。按 composer 至 selected 两个检查点之间的进程 CPU tick 增量除以墙钟时长，100 ticks/s，一个核心为 100%。按钮检查含固定 550 ms 等待和图像取样。不同运行的调度和磁盘缓存有波动。

|输入期间的背景|进程 CPU|首次输入后按钮检查|选词后按钮检查|
|---|---:|---:|---:|
|[动画和全层模糊](../../../benchmarks/archive/2026-12-14/client/input/gtk-original.json)|79.77%|844 ms|805 ms|
|[动画，去掉模糊](../../../benchmarks/archive/2026-12-14/client/input/gtk-no-blur.json)|10.08%|597 ms|601 ms|
|[临时卸载动效，保留模糊](../../../benchmarks/archive/2026-12-14/client/input/gtk-static.json)|6.88%|588 ms|594 ms|
|[保留相位，保留模糊](../../../benchmarks/archive/2026-12-14/client/input/gtk-covered.json)|6.91%|590 ms|587 ms|

[应用工作区](../../../phoenix/src/features/CampView.tsx)只覆盖发帖框下方的时间线。[MFM 动效](../../../phoenix/src/ui/MfmMotion.tsx)暂停被覆盖的原生时钟，保留当前相位和剩余延迟。关闭编辑器后续播，编辑器自己的实时预览继续运行。手动时钟回归连续三次验证活动通道 11 → 0 → 11，正文解析次数保持不变。窗口隐藏时继续执行完整的媒体降级策略。按钮采样耗时包含脚本等待，独立的按键到显示延迟需要另一种计时方式。
