# Phoenix 图片与媒体生命周期

2026-12-14，NSH 0.9.0 自绘客户端。已接入原生图片缓存限额、页面资源回收、敏感媒体保护及统计，Windows 宿主和无头用例通过。原生接口在 [media.rs](../../../phoenix/ext/phoenix-native/src/media.rs)，TSX 入口在 [media.ts](../../../phoenix/src/ui/media.ts)、[ManagedImage.tsx](../../../phoenix/src/ui/ManagedImage.tsx)、[Avatar.tsx](../../../phoenix/src/ui/Avatar.tsx) 和 [Media.tsx](../../../phoenix/src/features/Media.tsx)。

## 接线契约

- [控制器](../../../phoenix/src/app/controller.ts) 按 [NSH 生命周期](https://nsh.dev/modules/nsh/) 调用 `setMediaBackground(lifecycle() === "background" || trayHidden())`。首次前台显式传入 false。失焦仍可见时保留图片和动画。切换站点、账号时先设为后台，再清空旧页面、执行 `clearMedia()`、恢复真实前后台状态。卸载时保持后台状态。
- `ManagedImage` 接受原生 ImageProps。URL 继续经 `asset(url)` 处理静态资源版本和站点校验，加载统一遵循 NSH 网络权限，图片请求不加设备凭据。保留可选占位图、复制文本、无障碍标签、淡入和错误回退。
- 保留挂载以维持滚动位置的时间线放在 `MediaActive.Provider` 下，传入可见状态访问器。切离时解绑原图和占位图源，保留布局和阅读位置。重新显示后再绑定。敏感图片揭示前不挂载缩略图。切页、隐藏、复用相同 ID 的不同文件或卸载时清除旧预览。MFM `$[img N]` 和相册共用 `FileTile({ app, file, height })`，由 `MediaViewer` 统一提供预览、缩放、Esc 关闭和外部打开。
- 资源变更使用 `prefetchMedia(url)`。[资源管理器](../../../phoenix/src/app/resources.ts) 与预取队列共享 `STATIC_IMAGE_WINDOW`。同一版本 URL 同时只验证一次，最多两项并发，最多等待 128 项，满队列时最老的待处理请求失效，资源管理器保留其已验证版本。隐藏时不启动新任务。清理时拒绝未完成的旧验证，下一站点独立验证。NSH 的 Image.prefetch 缺少中断句柄，已经交给原生的请求可以结束，旧结果会被忽略。
- `mediaStats()` 提供扁平只读快照。decodedBytes 为 NSH 计费字节，含部分 GPU 副本，decodedLimit 和 encodedLimit 为两层预算。decoderThreads 为可用解码线程上限。mounted、active 分别统计托管组件和当前绑定非空图源的组件，包含列表预渲染行。loads、errors 为累计完成和失败事件，hidden 表示后台，prefetchQueued、prefetchRunning 为预取队列与在途数。无账号、路径、令牌、源 URL 或像素数据。

## 预算与依据

[NSH 0.9.0 图片设计](https://github.com/longbridge/nsh/blob/v0.9.0/docs/dev/images.md) 和锁定版本的 `nsh-core`、`nsh-platform-windows` 源码为依据。业务组件直接使用原生 Image 的共享池、取消票据、解码尺寸分桶和按键去重，QuickJS 不缓存图片字节。

| 层 | 预算与回收策略 |
| --- | --- |
| HTTP 下载 | 原生共 6 路、每主机 4 路，最多 512 项等待。每项上限 64 MiB 和 60 秒，无人等待时移出队列或在读取下一块数据时中止。资源预取单独限制为 2 路。 |
| 解码并发 | 原生 `loader::decoders()` 为可用并行度减 1，限制 1–4，本机为 4。 |
| 大动图 | Windows 和 Linux 的 `animation.rs` 对单张解码帧超过 48 MiB 的图片支持流式播放，流式工作内存估计上限 128 MiB，最多 4 条流，独立于主解码池。 |
| L3 编码内存 | 由默认 32 MiB 调至 4 MiB，隐藏时 0。单项超过预算的 1/4 时跳过该层缓存。引擎只暴露上限，缺少当前总量读数。 |
| L4 解码内存 | 由桌面默认物理内存的 1/16、最高 256 MiB 调至 24 MiB，隐藏时 0。进程内 LRU 先驱逐未租用条目，活跃租约优先保留，允许短时超过上限。 |
| 磁盘 | NSH 按独立应用 ID 挂载默认 256 MiB 私有 HTTP 图片目录，遵循 no-store 和重新验证策略。clearMedia 只清内存。 |

Windows WIC / GIF 解码图像按显示尺寸入缓存，Direct2D 对首次绘制的帧另计位图成本。移出虚拟窗口会释放视图租约，未超预算的条目保留供回滚。Windows 的 `Budget::clear` 释放闲置缓存，分配器归还页面时机由系统控制。NSH Windows 在图片未继续绘制时暂停逐帧定时器，隐藏页另主动解除源和租约。

## 归档基准的时间口径

[归档原始数据](../../../benchmarks/archive/2026-12-14/bench/runs) 中 `quick-{1,2,3}-tsx` 使用滚动阶段均值与停滚后均值。按 ready_ms 加空闲和滚动时长定位每轮停止点，截取相邻的 500 ms 采样。

| 私有提交 MiB | 第一轮 | 第二轮 | 第三轮 |
| --- | ---: | ---: | ---: |
| 停前最后样本 | 142.84 | 144.02 | 143.52 |
| 停后首个样本 | 145.99 | 147.17 | 146.67 |
| 停后约 3.2 秒 | 145.99 | 147.17 | 146.63 |

[原始报告](../../../benchmarks/archive/2026-12-14/report.md) 中的 129.01 和 146.66 MiB 分别为 12.5 秒滚动阶段和 3.5 秒停滚阶段各轮均值的中位数。进程在滚动过程中已经积累了大部分图像缓存。临界点相邻样本中位差约 3.15 MiB，停稳后基本持平。同一对样本的私有驻留工作集分别增加 2.883、2.852、2.926 MiB，专用显存增加 0.254、0.250、0.250 MiB。三轮共享显存、进程句柄和 GDI 数均没有增加。停后专用显存、共享显存保持稳定。不同计数器可能覆盖同一分配，数值分开解读。

## Windows 图片归因复测

在 Windows 11 开发宿主重放 [已归档的业务窗口](../../../benchmarks/nsh-tsx/App.tsx)。按 1440×900、MiSans、1,000 行、头像、自定义表情、图片、12 帧 GIF、输入框和动态高度虚拟列表复现，先空闲 4.5 秒，以 1,200 逻辑像素/秒滚动 12.5 秒。保留归档原文模式和表情，隔离 MFM 变化。接入相同的 `ManagedImage`，在图像加载和阶段边界记录 `mediaStats()`，每约 100 ms 另外取进程私有提交和工作集。前两组的外部采样覆盖停止点附近与后续阶段。

| 条件 | 停止时解码计费 B | 停止时私有提交 MiB | 停后 3 秒私有提交 MiB | 回调间隔 P95 ms | 图像错误 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 默认 256 + 32 MiB，orig1 | 39,843,744 | 150.45 | 150.45 | 7.14 | 0 |
| 24 + 4 MiB，bounded1 | 22,333,344 | 136.91 | 136.66 | 6.66 | 0 |
| 默认预算，GIF 替换为同尺寸 PNG，static1 | 11,504,544 | 119.65 | 119.65 | 9.38 | 0 |
| 24 + 4 MiB，退出和恢复，final-reset | 22,333,344 | 135.43 | 134.18 | 6.56 | 0 |

各条件均滚动 15,000 逻辑像素、可见末行索引达到 69。P95 按相邻 requestAnimationFrame 时间戳计算，显示器实际呈现帧率未采集。各条件各一次，开发宿主和发布宿主的绝对私有提交应分开比较。

- **停滚临界点。** 默认预算下，12,411 ms 计费 36,848,544 B，12,445 ms 虚拟列表加载第 72 行的 `media/024.gif` 后为 39,843,744 B，增量 2,995,200 B，恰好是 320 × 180 × 4 × (12 + 1)。Windows 的 `nsh-platform-windows/src/image.rs` 在 `Picture::cost` 计入已解码像素，在首次生成 Direct2D 位图时再计入对应副本。停后 1 秒、3 秒读数相同。静态对照的对应图片仅增加 460,800 B。预算调低后在同一位置发生驱逐，计费从 24,867,744 B 降至 22,333,344 B。
- **业务对象和原生缓存。** 直接卸载列表时，托管图像计数已是 0，L4 仍为 39,843,744 B。直接清理可令其降至 4,362,144 B。先解绑来源再卸载可将这笔计费释放。账号切换在同一事件立即恢复前台时，平台稍后才完成部分租约回收，因此 `clearMedia()` 在后台仍存在计费时加一次 1 秒后的清理。final-reset 实测清空后 0.7 秒为 4,362,144 B、1.4 秒为 0，随后恢复首页为 6,666,144 B，后台为 0，再次前台为 6,666,144 B。后台保留 19 个托管组件及布局，活动图源为 0。
- **统计边界。** L4 计入像素以及渲染器登记的 GPU 副本，无法拆出实际显存或堆内碎片。Windows 的 `nsh-core/src/image/memory.rs` 没有主动归还堆页的实现。复测清空后私有提交仍约 120.15 MiB，包含宿主、窗口、数据、分配器等。此次数据定位了相邻样本增量中的主要图片分配。更长时间的内存趋势、未释放业务对象和实际显存应按整机长测单列。媒体诊断未执行完整 MFM 渲染、三平台和 8 小时验收。

## 2026-12-15 页面边界复核与网盘窗口

[页面窗口](../../../phoenix/src/app/window.ts) 分别保留时间线 200 条、待显示 80 条、回复和通知各 120 条、导航 32 项。[主视图](../../../phoenix/src/features/CampView.tsx) 在详情、设置或通知页仍保留时间线布局，暂停其图源和动画。发帖遮罩需要背景图，保留图源并暂停背景 MFM 动效。最小化或隐藏到托盘时全局解绑，恢复后重新绑定并刷新资源、补拉时间线和通知。链接预览随最后一个订阅释放，元数据上限 64 项。MFM 树在最后一个挂载读者卸载时释放，所以隐藏期间仍可有活跃树。

网盘原来每点一次“加载更多”就向普通滚动视图追加一页缩略图，持续持有图像租约直到关闭。附件上限 16 只约束选择。现有 [DrivePicker](../../../phoenix/src/features/ComposerDialogs.tsx) 使用五列 NSH List，按 ID 保持锚点，每页 25 张，复用 `mergePage` 保留至多 100 条浏览记录。向下翻页时从头部按整行移除，末页不足一行仍保持列位置。通过 `browseDrive({ limit, untilId })` 和 `browseDrive({ limit, sinceId })` 双向找回窗口外文件，沿用客户端的 `newestFirst` 排序。已选文件单独保存，敏感文件仅显示遮挡图标。隐藏时停止发起请求，关闭后丢弃旧响应。

在 `phoenix/` 下运行 `tsc --noEmit -p tsconfig.json` 通过。在 NSH 0.9.0 独立无头副本运行 `nsh test src/features/DrivePicker.test.ts -j 1`，[专项用例](../../../phoenix/src/features/DrivePicker.test.ts) 通过 4/4。[测试窗口](../../../phoenix/src/features/DrivePickerProbe.tsx) 使用真实选择器、可滚动列表和托管图片，模拟按游标分页的 307 条文件记录，复用同一张内置图标。仅在隔离副本中用空对象替代未读取的原生统计字段。表中是分页及关闭时的 JS 组件采样，物理缓存字节、操作系统内存和实机帧率另测。

| 逻辑窗口 | 向下 / 向上覆盖 ID | 反向请求 | 挂载采样峰值 | 有图源采样峰值 | 关闭后挂载 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 900 × 640 | 307 / 307 | 9 | 75 | 35 | 0 |
| 1440 × 900 | 307 / 307 | 9 | 100 | 48 | 0 |

用例每 120 逻辑像素记录与视口相交的文件，还检查末页列位置、跨页增删、键盘选择、已附图片禁重选、15→16 上限、取消保留草稿、敏感图不挂载、空结果、首屏及翻页重试和关闭后的迟到响应。另在临时副本每次拖动 420 像素，按 `onViewableItemsChange` 可见比例 0.25 逐次核对。两个窗口往返分别收到 126/125、121/119 次回调，四段均覆盖 307 个 ID，相邻可见范围缺口为零。无头驱动在一次拖动中分多帧前进，长拖动的端点采样会漏掉中间行。

900 × 640 下另测完整键盘遍历，连续按 Tab 307 次、Enter 选中末图，再按 Shift+Tab 306 次、Enter 选中首图。613 次焦点回调逐项匹配 f1 至 f307 再回到 f1，确认后草稿顺序为 `f307,f1`。隔离证据在本机 `artifacts/phoenix/drive-picker-1797268203248/{check.xml,warm.log,view-900.log,view-1440.log,tab-back-warm.log}`。

[整机报告](../../../phoenix/verify/report.mjs) 的 Windows `private_mb` 统计私有提交，`private_working_mb` 统计私有驻留，Linux 分别报告 RSS 和私有驻留。进程指标按时间加权，分钟表中的解码计费和树数量取该分钟末次应用样本。稳态从恢复五分钟后开始，并按可见、后台和混合分钟分组。活跃图像租约可暂时超过 24 MiB，`overBudgetSamples` 记录发生次数。核验恢复时应同时看图源、解码计费和加载事件增长。此处复核应用与统计路径，八小时进程数据由主验收单列。

## Windows 网盘缩略图原生计费

2026-12-15 · Windows 11 x64 10.0.26300 · 150% 缩放 · NSH 0.9.0 · phoenix-native 0.1.0。[脱敏汇总](../../../benchmarks/archive/2026-12-14/client/drive/summary.json)与 [536 个样本](../../../benchmarks/archive/2026-12-14/client/drive/trace.csv)使用同一历史开发宿主，文件时间为北京时间 00:33:58，大小 91,326,976 字节。该宿主来自 Cargo registry 的 Windows 版本，早于 Phoenix 的 TSF 输入法补丁。构建副本按公共流程应用补丁，宿主直接复用已有二进制。本表单列此版本，最终候选包另验。

**结论**　NSH 列表会保留视口外的组件。让所有已挂载的缩略图持续绑定图源时，1440 窗口仅显示 35 张，100 张同时持有租约。停留四秒后清空闲置缓存仍占 41.31 MiB。现在通过 `MediaActive` 只给可见区域及上下各一行绑定图源，保留其他单元的布局与键盘焦点。首屏按高度先提供图源，后续以同一帧最后一次可见回调的首尾文件 ID 更新，换页时保持原有文件的图源。相同场景持有 20.65 MiB。

| 内容区 | 策略 | 中段可见 / 绑定 | 停留 4 秒 B | 清空闲置后 B | 全程峰值 B | 超过 24 MiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 900 × 640 | 全部挂载单元 | 25 / 75 | 35,767,048 | 35,767,048 | 38,392,272 | 122 / 134 |
| 900 × 640 | 视口及上下各一行 | 25 / 35 | 24,873,020 | 16,406,564 | 25,135,108 | 0 / 134 |
| 1440 × 900 | 全部挂载单元 | 35 / 100 | 43,314,024 | 43,314,024 | 50,861,000 | 124 / 134 |
| 1440 × 900 | 视口及上下各一行 | 35 / 45 | 24,873,020 | 21,657,012 | 25,135,108 | 0 / 134 |

每组双向覆盖 307 / 307 个文件，服务端收到 307 个独立 GET，图片错误为零。优化后两个窗口在滚动期间分别记录到 577 和 547 次图片进入可见范围，下一次动画帧回调时均已收到加载事件。按图片组件实例跟踪绑定和加载，避免复用同一 URL 的旧单元注销新单元的记录。每步结束时可见文件缺少图源或加载回调的样本均为零。旧策略的档案留空这两项。这里测的是回调时序，实际显示器呈现帧率及公网下载延迟另测。

关闭后约 0.35 秒及 2.35 秒，优化后的两个窗口均为零挂载、零活动图源，仍保留 25,004,064 B 可复用缓存。测试调用 `PhoenixMedia.clear()` 后 0.6 秒，四组计费全部归零。NSH 的 `Budget::clear` 只释放无租约条目。产品关闭网盘时保留全局缓存，避免重复加载其他页面的图片。表中为原生 L4 计费，含平台登记的位图副本。不同缩放、长宽比、动图与其他页面共用缓存时，实际用量会变化。

### 复现

准备好 Windows 开发宿主 `debug/nsh-app-phoenix-native-windows-host.exe` 和对应的 Cargo 缓存，使用 PowerShell 7.2 以上和 Node.js 26.13.1，从 `phoenix/` 执行以下命令。

```powershell
& ./verify/drive.ps1 -TargetDir ../artifacts/phoenix/baseline-check/target
```

[入口](../../../phoenix/verify/drive.ps1) 以单个 Cargo 任务在新建副本运行 `nsh build`，仅生成原生描述和 TSX 包，复制现有宿主独立执行。[回环服务](../../../phoenix/verify/drive.mjs) 生成 231 张 288 × 512 竖图和 76 张 512 × 512 方图，使用独立 PNG 调色板与路径。测试副本全部设为普通图，敏感遮挡由无头专项覆盖。每种尺寸都写入副本清单并断言实际内容区，隔离应用数据目录。[驱动](../../../phoenix/verify/drive.ts) 以 `scrollToIndex` 每步一行，等待 110 ms 再采样，露出 25% 计入可见。中段和关闭后分别清理一次闲置缓存，核对真实 `PhoenixMedia.stats()`。

每次结果写入 `artifacts/phoenix/drive-<时间戳>/<内容区>/{summary.json,measurements.json}`。归档中的 `mounted` 取自本机 `drive-1797274672557/{corrected-900x640,1440x900}`，`viewport` 取自 `drive-1797274965736/{900x640,1440x900}`。归档仅保留数值、阶段与测试条件。

### 使用完整 Windows 补丁的复验

`drive-1797276228881` 使用 `native-1797275818983` 所建的 NSH 0.9.0 开发宿主。编译依赖记录指向该副本的 `.nsh/win/nsh-platform-windows-0.9.0`。[900 × 640](../../../benchmarks/archive/2026-12-14/client/drive/patched-900.json)和 [1440 × 900](../../../benchmarks/archive/2026-12-14/client/drive/patched-1440.json)各自取到 307 个独立 URL，双向覆盖完整，134 个样本中超预算均为零。计费峰值均为 25,135,108 B，低于 25,165,824 B。两组 577、547 次进入视口均未等待图源，关闭后活动数和挂载数归零，清理闲置缓存后解码字节归零。

## 验证与证据

- [媒体集成用例](../../../phoenix/src/ui/media.test.tsx) 使用 [真实组件测试窗口](../../../phoenix/src/ui/mediaProbe.tsx)。在隔离项目运行 `nsh check`、`nsh test src/ui/media.test.tsx -j 1`、`nsh test src/ui/media.test.tsx --target windows`。类型检查通过，无头和 Windows 各 1/1。检查同 ID 换图、手动重新遮挡、Esc 退出、布局保持、切页、前后台预算、预取去重、129 项排队保留最近 128 项、站点清理和卸载。
- Windows 回环 HTTP 验证另 1/1。服务端记录 7 个验证请求合成 6 次 GET，峰值并发 2。揭示前无缩略图请求，揭示后仅取缩略图。卸载时同时发起持续 2.6 秒的标记请求，约 15 ms 后服务端观察到缩略图下载中止，标记请求正常完成。所有请求无 Cookie 和 Authorization。隔离测试项目只允许回环测试端口与测试目录，应用权限保持原样。
- 原始结果位于 `artifacts/phoenix/media-check/results/`，独立归档 `artifacts/phoenix/media-check/Phoenix-media-diagnostics.zip` 含计数、进程和回调采样、JUnit、HTTP 记录与复现脚本。用 PowerShell 7 从本分支仓库根目录运行解压目录中的 `replay.ps1 -Case final-reset -Nsh <nsh.exe>`，可选 orig1、bounded1、static1、final-reset 或 network。需要准备好的 `artifacts/phoenix/bench/input`，静态对照另需 [retention.ps1](../../../benchmarks/windows/retention.ps1) 的 static 数据。复现数据写入独立目录。归档不含字体、媒体、私有素材、账号或签名密钥。

## 时间线预载宽度

[时间线](../../../phoenix/src/features/Reading.tsx)对可见比例达到四分之一的卡片，向上和向下各保留四条邻帖的媒体。范围由两端帖子 ID 锚定，跨页裁剪、变高重排或视口暂不可用时恢复正常绘制。NSH 继续决定布局和挂载行数。每行独立记忆是否活跃，仍然可见的行不会因相邻行进出而关闭图片预览。后台和离开页面的回收规则优先。

Windows 11，1440 × 900，150% 缩放。使用同一份 Release 宿主、四款 MiSans WOFF2 和相同的回环 HTTP/WS 业务内容。每臂 32 次页面切换，420 个不同 ID，连续性均通过。向该客户端窗口发送高精度滚轮消息，每秒约 2,300 逻辑点，附件响应延迟 80 ms。首次覆盖卡片四分之一后，下一帧采集绑定、onLoad 与 175 ms 淡入余量。该指标按原生加载事件和淡入时长计算，不能精确测量显示器呈现。逐帧图像提交另见 [MFM 原生帧计时](mfm.md)。

|每侧保留|活跃图源均值|私有工作集均值 MiB|单核 CPU %|GPU %|间隔 P95 ms|完整淡入数 / 可见附件|onLoad 最小提前量 ms|
|---|---:|---:|---:|---:|---:|---:|---:|
|[所有挂载行](../../../benchmarks/archive/2026-12-14/client/timeline-fast-all/analysis.json)|43.58|108.13|27.07|6.71|7.7|133 / 133|204|
|[一行](../../../benchmarks/archive/2026-12-14/client/timeline-fast-one/analysis.json)|14.42|105.78|33.80|7.01|7.7|1 / 133|6|
|[两行](../../../benchmarks/archive/2026-12-14/client/timeline-fast-two/analysis.json)|19.33|104.36|30.30|6.57|7.6|26 / 133|86|
|[三行](../../../benchmarks/archive/2026-12-14/client/timeline-fast-three/analysis.json)|24.50|104.54|32.21|6.59|7.8|133 / 133|192|
|[四行](../../../benchmarks/archive/2026-12-14/client/timeline-fast-four/analysis.json)|26.25|105.54|25.60|6.72|7.7|133 / 133|206|

五组数据来自同一台共享主机上依次运行的单轮记录，CPU 和 GPU 小幅差异会受调度影响。每组 140 条带附件的帖子中有 7 条超过 9 行，正文默认折叠，序号 16、49、82、148、247、346、412。这七次未绑定在原始 pictures 中计入 missing。其余 133 次均收到 onLoad；一到两行时大部分图片刚开始淡入。四行保留了较大的初始余量，接近全挂载基线，故选用四行。下一轮的[采样器](../../../phoenix/verify/image-readiness.ts)单列 folded，在未折叠附件缺失或未完成淡入时判定快速场景失败。

四行组在第 384 条时解码计费为 25,443,048 字节，比缓存目标多 277,224 字节。相邻两个 5 秒采样点为 22,924,848 和 24,307,248 字节。原全挂载组同时点为 54,506,216 字节，四个采样点超过目标。此处统计所有在租图像及可回收缓存，不能按进程私有工作集加总。保留正在展示的资源，释放租约后由原生预算管理回收。常速对照的[全挂载](../../../benchmarks/archive/2026-12-14/client/timeline-all/analysis.json)与[一行预载](../../../benchmarks/archive/2026-12-14/client/timeline-near/analysis.json)各浏览 620 条。

在具备[构建环境](../../../phoenix/BUILD.md)的 Windows PowerShell 7 中，使用 `./verify/endurance.ps1 -FastMedia -Rows 420 -Switches 32 -Seconds 0 -Driver wheel -Fonts $env:PHOENIX_TEST_FONTS` 复测当前策略。测试参数仅影响隔离副本。

新版 [Release 快速场景](../../../benchmarks/archive/2026-12-14/client/timeline-fast-client/analysis.json)使用相同 Windows 原生模块、资源和宿主，重新构建业务包并启用 FastMedia。420 条连续、32 次切换。140 次附件曝光中，折叠 7，完成淡入 133，未绑定 0，加载中 0，淡入中 0，最短提前量 193 ms。9,548 次动画帧回调中有一次间隔为 27.43 ms，P95 为 7.7 ms。采样私有工作集均值 104.56 MiB。直接测得的解码计费峰值 25,459,432 字节。NSH 0.9.0 的 nsh-core/src/image/memory.rs 中，Budget::enforce 从各缓存选择最旧的可驱逐项，全部在租时结束。Cache::release 在最后一个使用方释放图像时再次执行 enforce。在可见内容优先的策略下，24 MiB 是闲置缓存驱逐目标。窗口隐藏时图源与解码计费均归零。

## 2026-12-15 混合媒体与时间线帖子

[Media](../../../phoenix/src/features/Media.tsx) 参照 Web 的 MkMediaList、MkMediaImage、MkMediaVideo、MkMediaAudio、MkMediaBanner 和 utility/lightbox.ts。可预览媒体依据 FILE_TYPE_BROWSERSAFE 及 SVG 特例分类，带参数的 MIME 去除参数后判定。普通文件单独列在上方，点击将 URL 交给系统浏览器。敏感文件初始只显示 Web 的“点击以显示”遮罩，尚未揭示的音频与视频不创建播放器。自绘声波是附件的装饰和播放进度，未采集音频振幅。

[MediaViewer](../../../phoenix/src/features/MediaViewer.tsx) 共用相册索引、方向键、隐藏和重新揭示。只有当前可见项目挂载 [MediaPlayer](../../../phoenix/src/features/MediaPlayer.tsx)。NSH 的 AudioPlayer 和 Video 播放远端源，使用现有 network 白名单与 audio 权限。默认音量 0.25，原生滑块支持跳转、静音、循环、暂停、重播，播放速度 0.5 至 2 倍。播放失败只在用户选择后打开浏览器。切换项目、隐藏、离开或关闭时卸载视频并显式 dispose 音频，关闭动画无需等待媒体。Windows 的 nsh-platform-windows 0.9.0 在 audio.rs 与 native/video.rs 的 close 调用 Pause 和 Shutdown。24 MiB 图像缓存预算不计入媒体解码器和视频纹理。

[NoteCard](../../../phoenix/src/features/NoteCard.tsx) 依照 MkNote、MkNoteSimple、MkSubNoteContent、use-note 和 get-note-summary 处理转贴折叠、原转贴链接与操作权限。取消转发请求原转贴 ID，单独查看原帖和转帖。引用和回复可独立展开内容预警、附件和投票。频道色条、帖子详情可见性和 [回应](../../../phoenix/src/features/Reactions.tsx) 同步 Web。时间线显示 16 种回应且保留自己的回应，更多链接进入详情，纯点赞在爱心旁显示计数。

主流程执行的 NSH 无头结果为 [播放器](../../../phoenix/src/features/MediaPlayer.test.ts) 3/3、[图片](../../../phoenix/src/ui/media.test.tsx) 5/5、[帖子](../../../phoenix/src/features/NoteCard.test.ts) 5/5、[详情](../../../phoenix/src/features/NoteDetail.test.ts) 5/5、[帖子操作](../../../phoenix/src/features/PostActions.test.ts) 6/6 和 App.test.tsx 21/21。MFM 行内图片测试与简体中文文案同步后通过。

Windows 完整 App 开发宿主实机 1/1，用时 6.220 秒。隔离记录 `artifacts/phoenix/av-preview-1797305769123/` 包含 av.xml、served.jsonl、wav.png、h264.png。测试帐号和时间线使用本地模拟响应。回环 HTTP 读取静音 WAV 88,278 字节、H.264 MP4 2,128 字节，均一次 GET。两者进度均抵达 00:01 / 00:02。切换到敏感视频后先检查遮罩和播放器不存在，再揭示并播放，最终视频截图出现色块和 00:02 / 00:02 重播按钮。关闭后返回时间线。音频播放、暂停、变速和 close 调度另由无头 app.audio() 记录。静音样本未测实际扬声器出声，卸载检查范围包括组件、原生调用路径和界面，未测系统解码器释放全部显存的具体时刻。Linux 与 macOS 真机音视频待验。

在 phoenix 目录的 Windows PowerShell 7 执行以下命令复测。需要 Node、含 libx264 的 ffmpeg 和 Windows NSH 编译环境。使用 [测试入口](../../../phoenix/tests/MediaNative.ts) 和 [回环夹具](../../../phoenix/verify/MediaNative.mjs)，仅在独立副本中指定随机端口及禁用窗口激活。夹具脚本的语法检查通过，实机记录对应归档前的同一组交互步骤。

```powershell
& ./ext/prepare-windows.ps1
. ./verify/common.ps1
$test = New-PhoenixTestCopy 'av-preview'
Push-Location -LiteralPath $test
try {
    node ./verify/MediaNative.mjs
    if ($LASTEXITCODE) { throw "Media test failed" }
} finally { Pop-Location }
```
