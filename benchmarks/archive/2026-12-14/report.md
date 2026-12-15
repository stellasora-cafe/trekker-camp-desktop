# Phoenix 架构对照测试 · 2026-12-14

**建议保留 NSH TSX 作为体验基准，暂停全面迁移。** 如果必须去掉 JS 运行时，优先评审 NSH Pure Rust 的体验补齐成本。GPUI Fast 暂留独立试验。当前三组没有一组完成产品验收。所有测试都在实验目录内，未更改正式发布流程。

## Windows 业务负载

Windows 11 Pro 26300，7800X3D，32 GiB，RTX 5070 Ti 16 GiB，驱动 610.88。Release，150% 缩放，逻辑 1440×900，实测 2160×1350。67 条本地站点种子扩为 1,000 行，使用同一份 bench/input/notes.json、MiSans Regular/Bold、头像、334 个自定义表情、334 个媒体项，其中 84 个 GIF（12 帧，每帧 100 ms）。三组都呈现业务 NoteCard、动态高度虚拟列表和输入区。基准统一使用原文和单个自定义表情，未开启富文本解析。输入和复杂 MFM 另测。

每组 3 轮轮换顺序。空闲 4.5 秒，滚动 12.5 秒（1,200 逻辑像素/秒，共 15,000），停滚 3.5 秒。每 500 ms 采样。下表取各轮均值的中位数，内存单位 MiB。启动取进程创建至布局 ready，包含暖缓存，首轮有 Linux 编译收尾。没有测系统冷启动或首帧上屏。

|指标|NSH TSX|NSH Pure Rust|GPUI Fast + Base|
|---|---:|---:|---:|
|启动 ms|267|280|227|
|空闲 Private Bytes|112.27|117.45|118.46|
|滚动 Private Bytes|129.01|141.22|135.40|
|滚动私有驻留工作集|57.33|70.73|54.58|
|停滚后 Private Bytes|146.66|157.50|137.32|
|最忙 GPU 引擎 %|4.74|4.72|1.90|
|专用显存|61.87|60.92|81.29|
|滚动回调/秒|160.08|160.08|159.92|
|回调间隔 P95 ms|6.84|6.85|6.77|
|三轮累计间隔超过 16.67 ms 次数|1|0|0|
|图片错误|0|0|0|

Private Bytes 衡量私有提交，工作集衡量当时驻留物理内存，显存单列。GPUI 比 TSX 启动快 40 ms、滚动驻留少 2.75 MiB、停滚提交少 9.34 MiB，代价是滚动提交多 6.39 MiB、专用显存多 19.42 MiB。三者实际遍历约前 70 行，回调频率没有反映显示器实际呈现帧率。短测未覆盖整表、长期运行、后台恢复或缓存持续增长。

CPU 单核占比采样波动大，TSX 1.56–44.95%，NSH Rust 0.26–27.23%，GPUI 1.31–45.52%。另跑三轮轮换顺序，使用 QueryProcessCycleTime 取 12 秒滚动中间约 10.8 秒的进程周期，单位百万周期/秒。首轮有后台依赖安装。该指标随频率变化，不换算为 CPU 占用率或功耗。

|组别|第一轮|第二轮|第三轮|中位数|
|---|---:|---:|---:|---:|
|TSX|615.0|632.0|611.6|615.0|
|NSH Rust|626.1|597.6|668.5|626.1|
|GPUI|773.5|740.9|752.3|752.3|

GPUI 每轮均高于另两组，中位数比 TSX 高 22.3%。NSH Rust 和 TSX 的差距小于轮间波动。

## 稳定性和图集

GPUI Fast 0.1.23 + GPUI Base 1.0.0 原版在本机 Windows 首帧卡住 3/3。延迟 80 ms 和主动刷新未解决。成功的 Windows GPUI 数据均依赖 prototype/windows-frame-request.patch，调整可呈现性判断和帧请求消费的顺序。未将补丁应用到正式版。两个 Rust 原型均无 QuickJS、WebView、Node 运行时。

- [GPUI #110](https://github.com/zed-industries/gpui/issues/110) 的 D3D11 逐字形 UpdateSubresource 路径仍存在。独立 MiSans 诊断依次绘制 256、1,024、4,096 个 CJK 字符，累计键和上传各 425、1,186、4,239，第二遍无新增。私有提交 92.12、94.33、103.27 MiB。本机未重现大幅暴涨，其他驱动仍需覆盖。
- [Zed #56667](https://github.com/zed-industries/zed/issues/56667) 因长期无活动关闭。该版本包含[相关回收机制](https://github.com/zed-industries/zed/pull/67659)。12 张 PNG 从资产缓存删除后还需重绘并释放最后的 Arc，GIF 最后残留的一帧也能释放。384 个强引用占用 68 MiB 图集页，其中 64 MiB 闲置，释放后页占用归零。DXGI 本地用量静置 6 秒仍为 138.68 MiB，继续提交 12 帧后降到 66.68 MiB，6 轮结果一致。未复现无界增长。原型使用 32 项、16 MiB 解码缓存上限和 drop_image。图集诊断与业务基准分开统计。

## 体验与平台

Windows 宽窄窗口均有截图。TSX 为当前参考。NSH Rust 行内表情约低 4 px。GPUI 标题下划线与输入区白底有差异。Linux Ubuntu 24.04 Docker/Xvfb 软件渲染下三组 1440×900、900×640 均跑通。GPUI 分别记录 74、76 次 GIF 换帧。macOS 缺实机。三端视觉一致性、真实日语候选窗定位、读屏和长稳验收仍开放。

|项目|实测边界和剩余难度|
|---|---|
|ruby 和选择|NSH Rust segments 示例完成注音原子换行、选择。GPUI experience 示例可跨四段选择原文并排除读音。长注音断行、双向选择与虚拟列表跨行复制难度高。|
|嵌套动画|NSH 跑通弹跳、脉冲、暂停，GPUI 跑通嵌套位移与透明度。变换后命中、裁切、选择位置同步难度高。|
|IME|三组有中日文录入验证。NSH Win32 后端 13 项测试，GPUI 覆盖 UTF-16 标记文本、表情与多行。真实候选窗、组合撤销与多平台回归难度中高。|
|无障碍|NSH 子元素有标签，父文本仍见 U+FFFC。GPUI 有 Windows UIA 试验。读屏顺序、虚拟行焦点与跨平台语义树难度高。|

保留临时解析器。未来在解析输出与渲染之间，将独立 mfm-rs 的节点映射到带原文范围的行内段，保留注音、动画子树和媒体标识。此为接口建议，未开发新解析器。

## 原有成果与依赖

- protocol 提供认证、WebSocket、上传、发帖、反应、撤销、断线补偿和 clientResourcesUpdated。16/16 测试通过，另有两项 Windows 本地站点联调通过。UI 依赖协议状态，25 个文件的登录后视图在隔离环境类型检查通过。
- platform 负责凭据与更新。DPAPI 的 TS seal/unseal 和 Rust load/save/clear 接口分歧仍在。仅在快照副本应用 baseline-check/phoenix-dpapi.patch 后 nsh check 通过，测试 26/28，首页请求实测 5 次预期 1 次，无窗口凭据测试缺数据目录。原始源码未套用该补丁。
- 并行开发已停，未提交文件保留。handoffs 下有三份交接记录。snapshots/Phoenix-NSH-20261214-2003.zip 保存 65 个文件并逐字节核对，另有 Phoenix-NSH-lab-20261214-2003.zip 保存 142 个实验文件。

## 更新与工作量

[NSH OTA](https://nsh.dev/docs/ota-updates/) 的 TSX 签名包与清单已隔离验证，真实回滚未验。纯 Rust 可保留资源版本事件和重连轮询，下载签名清单和不可变资源包，校验后原子切换，失效时回退。图片、表情和主题需释放旧引用并重绘，字体需重新注册或下次启动生效。Rust 布局逻辑、交互和协议更新走签名原生二进制、重启切换及失败回滚。以上为方案，未改发布流程。

按一位熟悉仓库的工程师估算，从现有状态达到本次时间线、输入、更新和三平台回归范围，TSX 约 3–6 人周，NSH Rust 约 7–12 人周，GPUI 约 10–18 人周。Rust 主要增量来自 UI 状态与协议接线、富文本交互、资源生命周期及更新。GPUI 另需解决首帧、图集和控件差异。未含全站页面、外部 mfm-rs、上游等待和正式发版。估算用于排序，非实测工期。

## 路径

- D:/projects/codex-worktrees/phoenix/trekker-camp-desktop/ 下 phoenix/ 为 NSH 施工现场，benchmarks/nsh-tsx/App.tsx、benchmarks/nsh-rust/ 为对照实现，benchmarks/CONTRACT.md、benchmarks/windows/、benchmarks/linux/ 为测试约定与脚本，benchmarks/research/atlas.md 为专项报告。
- D:/projects/codex-worktrees/phoenix-gpui/trekker-camp-desktop/prototype/ 为独立 GPUI 原型，含 src/、examples/experience.rs 及 Windows 补丁。
- 当前报告目录下 bench/runs/quick-* 为九次原始记录，bench/cycles*.csv 为 CPU 复测，atlas-check/ 为诊断。宽屏截图在 evidence/win-tsx-1440.png、nsh-rust/final-wide-1.png、evidence/win-gpui-1440.png。
