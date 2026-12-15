# Phoenix 的 GPUI 图集与显存回收验证

2026-12-14，Windows 11 26300 x64，Ryzen 7 7800X3D，主机配备 RTX 5070 Ti，驱动 32.0.16.1088。

**判断**　GPUI Fast 0.1.23 仍在 Windows 上逐个上传新字形，保留了 [GPUI #110](https://github.com/zed-industries/gpui/issues/110) 的风险路径。本机首次绘制 4,096 个 CJK 测试字符时未见上游报告中的私有内存剧增。针对 [Zed #56667](https://github.com/zed-industries/zed/issues/56667)，同版已能回收释放最后一个解码引用并切换画面后的图片图块。**图集页清零与显存减少之间有延迟**。在本次压力用例中，再提交 12 帧变化内容后，进程的 DXGI 本地内存用量下降了 72 MiB。

## 测试范围

- 独立工作树 `pudding/phoenix-gpui-prototype` 的 `prototype/Cargo.toml` 与 `Cargo.lock` 选用 `gpui-fast`、`gpui-fast-platform`、`gpui-fast-windows`、`gpui-fast-d3d11` 0.1.23 和 `gpui-base` 1.0.0。Base 关闭默认特性，启用 `gpui-fast`。对应 [Fast v0.1.23 发布记录](https://github.com/longbridge/gpui-fast/releases/tag/v0.1.23) 的修订为 `ed8ed0b`，同步到 [上游 b0c463b](https://github.com/longbridge/gpui-fast/pull/260)。已逐行对照 12 份发布源码和标签源码。9 份发布文件多一行版权说明，以下链接使用标签行号。
- 诊断使用相同的 `bench/input`、`glyph-256`、`glyph-1024`、`glyph-4096`、`images`、MiSans Regular、320×180 PNG 与 GIF。窗口请求 1440×900 逻辑像素，隐藏 Win32 窗口，使用实际 GPUI D3D11 渲染器，手动推进绘制和提交。首次画面为测试站前六帖的正文。字体测试每次绘制最多 8 行，每行 64 字。
- 在独立的 crate 副本增加只读观测方法和累加器，读取 `AtlasState` 键数、D3D11 各类纹理槽位、按纹理宽高及格式计算的字节数、`UpdateSubresource` 调用数。使用 `GetProcessMemoryInfo` 读私有提交量和工作集，用 [IDXGIAdapter3::QueryVideoMemoryInfo](https://learn.microsoft.com/windows/win32/api/dxgi1_4/nf-dxgi1_4-idxgiadapter3-queryvideomemoryinfo) 读同一设备的节点 0 进程用量。DXGI 计数包含交换链及其他 GPU 资源，纹理字节数反映图集内的分配。
- 该诊断使用 Rust 开发配置，专门分离资源生命周期，未加载原型的 `prototype/windows-frame-request.patch` 窗口唤醒补丁、列表、编辑器或 Base 控件。三路产品内存排名采用各自实际业务程序的同场景采样。下表的占用仅用于定位同一诊断进程中的变化。

## 字形图集

[GPUI #110](https://github.com/zed-industries/gpui/issues/110) 仍开放。最初报告来自 Windows ARM64 的 Adreno X1-85，后续附有其他平台反馈。[候选修复 #351](https://github.com/zed-industries/gpui/pull/351) 截至核查时仍在审查，拟为打包纹理页合并脏矩形，经暂存纹理分批上传。锁定版的 [Windows 后端](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui_platform_windows/src/graphics.rs#L1-L7) 使用 Direct3D 11。新字形走 [缓存与栅格化](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui/src/fast/glyphs.rs#L185-L222)，在 [AtlasState 未命中](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui/src/platform.rs#L1946-L1966) 时 [立即插入](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui_renderer_d3d11/src/directx_atlas.rs#L146-L168) 并调用 [UpdateSubresource](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui_renderer_d3d11/src/directx_atlas.rs#L362-L403)。锁定版没有该 PR 的批量上传逻辑。

三次独立启动，键、页和上传数三次完全一致，内存取中位数。各组在同一进程中依次加载，键数包含首屏和字形变体。最后两列为首次绘制与重画同一批内容后的进程 Private Bytes。

| 依次加入的内容 | 累计文字键 | 累计文字上传 | 二刷新增上传 | 文字图集 MiB | 首刷 MiB | 二刷 MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 六帖正文 | 177 | 177 | — | 8 | 95.50 | — |
| 256 字符集 | 425 | 425 | 0 | 8 | 92.12 | 92.13 |
| 1,024 字符集 | 1,186 | 1,186 | 0 | 8 | 94.33 | 94.34 |
| 4,096 字符集 | 4,239 | 4,239 | 0 | 12 | 103.27 | 102.75 |

重复内容完全复用。换字形仍扩大缓存。[缩放变化会清理旧倍率字形与 SVG](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui/src/window.rs#L4344-L4356)，图片的 64 MiB 预算不限制字形。上线评估需覆盖 Windows ARM64 Adreno、常见集显和混合 DPI，尤其要分开记录新增字符、反复滚动和切换字号。

## 图片图集与 GPU 资源

[Zed #56667](https://github.com/zed-industries/zed/issues/56667) 报告于 GPUI 0.2.2，后以过期、暂不处理关闭。独立合入的 [#58874](https://github.com/zed-industries/zed/pull/58874) 回收已删除的矩形空间，[#67659](https://github.com/zed-industries/zed/pull/67659) 增加弱引用跟踪、逐帧图片驻留预算和设备侧回收。锁定的 Fast 源码包含这些机制。

- [Image::remove_asset](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui/src/platform.rs#L3709-L3712) 经 [ImageSource](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui/src/elements/img.rs#L590-L599) 移除 [应用缓存项](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui/src/app.rs#L3400-L3420)。[帧末回收](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui/src/window.rs#L1342-L1465) 和 [应用事件清理](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui/src/app.rs#L2457-L2468) 在最后一份解码强引用释放、图块不再用于当前绘制时清理。
- [App::drop_image](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui/src/app.rs#L3507-L3526) 将显式释放转交给各窗口。正在绘制的帧 [推迟到退出使用后清理](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui/src/window.rs#L1318-L1340)。[D3D11 实现](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui_renderer_d3d11/src/directx_atlas.rs#L170-L234) 归还图块，最后一个图块移除后释放该纹理槽位。
- [每窗 64 MiB](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui/src/window.rs#L1256-L1316) 约束**非活跃图片**。完全闲置的纹理按整页计费，有活动图块的纹理按非活跃图块字节计费。活动纹理、字形、图层、解码帧和驱动占用需分别管理。[RetainAllImageCache](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui/src/elements/image_cache.rs#L215-L284) 需要主动清理。原型 `prototype/src/media.rs` 自行追踪 32 项和 16 MiB 解码预算并调用 `drop_image`。其淘汰循环至少保留一项，因此单个超大 GIF 仍可超过目标。

### 直接复现与控制组

每次启动依次经 `Image::from_bytes` 读取 5 批各 12 张独立 PNG，等到至少绘制一次，调用 `Image::remove_asset`，再切纯文字绘制两次。

| 操作 | 实测图片键 | 实测图片页 |
| --- | ---: | ---: |
| 绘制 12 张 PNG 后 | 12 | 1 |
| 调用移除，当前帧仍展示 | 12 | 1 |
| 纯文字替换后，无额外解码引用 | 0 | 0 |
| 第 2 批故意保留解码强引用，再切纯文字 | 12 | 1 |
| 释放上述引用并推进应用事件 | 0 | 0 |
| 同一 GIF 主动绘制全部 12 帧，再循环一次 | 12，二刷增加 0 次上传 | 1 |
| 显式清退 GIF，最后一帧仍展示 | 1 | 1 |
| 切换到纯文字绘制 | 0 | 0 |

### 压力测试与空闲回收

为触发框架预算，诊断刻意保留 384 张 PNG 的解码强引用，绕开业务层缓存限制。每轮 32 批，每批绘制 12 张。三次独立启动中，绘制到第 384 张均为 249 个图块、17 页、68 MiB。切到纯文字后为 234 块、16 页、64 MiB。释放强引用后均为 0 块、0 页。

| 时点 | 图片图集 MiB | DXGI 本地段 MiB | Private Bytes MiB |
| --- | ---: | ---: | ---: |
| 压力前，GIF 清退后 | 0 | 70.68 | 116.84 |
| 第 384 张已绘制 | 68 | 138.68 | 269.16 |
| 纯文字，仍持有解码引用 | 64 | 138.68 | 269.16 |
| 释放所有解码引用 | 0 | 138.68 | 209.53 |
| 再提交一次后空闲 6 秒 | 0 | 138.68 | 178.62 |

另起独立进程，同一批图片连续解码和清退 6 轮，每次释放后等待 300 ms，再主动提交 12 帧交替文字内容，帧间隔 40 ms。6 轮的图片图集均归零，进程 DXGI 本地段每轮都从 138.68 MiB 回落至 66.68 MiB。末轮继续空闲 6 秒，Private Bytes 回落到 103.14 MiB。测试观察到延后回收，6 轮未见累积增长。这里的 12 帧是对照组设定的观察窗口，最少需要多少帧尚未测定。建议继续测图片页关闭、最小化、长时间静置以及恢复后的首帧，避免用永久重绘换取回收。

### 其他平台的证据边界

macOS 的 [Metal 释放路径](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui_platform_apple/src/metal_atlas.rs#L163-L255) 按在途帧延迟回收共享页的图块。Linux 的 [wgpu 纹理清理](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui_renderer_wgpu/src/wgpu_atlas.rs#L359-L379) 会取消待上传图块，最后一项释放后 [调度设备轮询](https://github.com/longbridge/gpui-fast/blob/v0.1.23/crates/gpui_renderer_wgpu/src/wgpu_renderer.rs#L1241-L1244)。这两项经过锁定版本的源码核对，GPU 回收时序实测范围为 Windows D3D11。

## 复现

诊断工程位于桌面仓工作树 `artifacts/phoenix/atlas-check/`，同级 `bench/` 提供共享数据。运行前先完成 Windows 原型的依赖准备，使用相同的 Rust MSVC 工具链、Windows SDK 与 `fxc.exe`。诊断脚本把本地 crates.io 源码复制进实验目录后加观测点，不改注册表或 Cargo 全局缓存中的代码。

```powershell
Set-Location -LiteralPath ./artifacts/phoenix/atlas-check
& ./instrument.ps1
& ./build.ps1
& ./measure.ps1
```

三次启动的逐阶段计数在 `run-1.csv` 至 `run-3.csv`，多轮测量在 `repeat.csv`。原始字节量以 byte 记录。`median-mib.csv` 中 Private Bytes、工作集和 DXGI 两列换算为 MiB，图集的 `text_bytes` 和 `image_bytes` 保留 byte。`source-map.csv` 记录发布与标签源码的行偏移。
