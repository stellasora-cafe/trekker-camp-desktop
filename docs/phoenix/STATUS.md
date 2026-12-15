# Phoenix 进度与接力

[实施计划](PLAN.md) · [工作流](WORKFLOW.md) · [ADR 0001](ADR-0001.md) · [互动页面](ADR-0002.md) · [逐页对照](PAGES.md) · [路由清单](ROUTES.md) · [接口归属](agents/integration.md) · [独立包验收](agents/acceptance.md) · [持续运行](agents/endurance.md) · [构建与复测](../../phoenix/BUILD.md)

开发分支 `旅人营地Phoenix`。NSH 0.9.0 自绘 TSX 和 Rust Native Modules 是唯一实施路线，Windows、Linux 和 macOS 复用组件、排版、数据窗口与动效实现。GPUI 和 Pure Rust 只保留[基准、源码与结论](../../benchmarks/archive/2026-12-14/report.md)。正式版工作树、构建与发布流程保持原样。

## 客户端交付范围

|阶段|实现与核验|
|---|---|
|M0 原生骨架|Windows 11 与 Linux GTK 各通过 1440×900 和 900×640 双窗口回归。原生输入、列表和自绘系统按钮共用主题。macOS 已完成平台分支和原生模块交叉检查，实机项单独列出。|
|M1 首次阅读|浏览器授权、访客阅读、设备会话恢复、撤销、注销、握手失败和重试。使用隔离的本机营地数据库及两个测试账号。|
|M2 阅读与回应|首页与本地时间线、动态高度、详情、投票、回应与撤回。原生滚轮连续浏览 10,000 条无跳号。正文、通知和小工具复用 [NoteCard 和 MFM](agents/mfm.md)，含注音、动效、表格、表情屏蔽与恢复。|
|M3 编辑与发布|[编辑器](agents/composer.md)支持预警、附件和投票。实站回读中文回复、图片上传和网盘复用。回执中断时在后台回读，确认后自动收起。普通帖子、频道、回复与引用草稿按目标隔离。已验证 [Windows 预编辑](agents/ime.md)和 [Linux 中日文选词](agents/ime-linux.md)。|
|M4 实时与通知|WebSocket 新帖、回应通知、显式已读与远端撤销。顶部自动插入，离开顶部时保持阅读位置并居中显示“新帖子”。回环夹具断开 HTTP 与 WebSocket 后补取新帖，核对已提交正文且写请求仅一次。|
|M5 系统集成|[平台](agents/platform.md)覆盖 Windows DPAPI、托盘、通知点击和跨账号隔离。图片、字体版本更新保持当前窗口，签名 TSX 与随包资源重启激活，原生层更新需要替换宿主。Linux 使用密钥环，macOS 使用 Keychain。|
|M6 独立体验包|Windows x64 Release 便携 ZIP 包含原生程序、运行时、[许可与对应源码](agents/licensing.md)。独立运行和签名回退见[解压程序验收](agents/acceptance.md)。|

## 独立程序

Windows x64 便携体验包位于 `artifacts/phoenix/windows-1797315198585/Phoenix-0.1.0-windows-x64.zip`。完整解压后运行 `旅人营地 Phoenix/旅人营地 Phoenix.exe`。本轮包括[逐页对照](PAGES.md)中的资料与注册表、详情页内回复、粘贴链接引用、分组通知、账户与分享、24 种小工具、主题安装和控制面板。互动页按[嵌入策略](ADR-0002.md)加载。新原生模块随宿主交付。解压后已通过隔离站点启动、访客阅读和正常退出。参见[包检查](../../benchmarks/archive/2026-12-14/client/pages/compact/package.json)、[访客请求记录](../../benchmarks/archive/2026-12-14/client/pages/compact/guest.json)和[独立程序验收](agents/acceptance.md)。

此前 `windows-1797299772561` 构建对应 Web 发帖窗口、时间线和操作反馈的专项对照。两种尺寸的 Windows 和 Linux 原生窗口均验证了发送回执中断、重连补取、36 条连续推送和两轮媒体资源刷新。实际截图及误差见[视觉对照](agents/visual.md#新帖按钮与操作反馈)。

## 资源、质量和边界

- [最近一批定向检查](../../benchmarks/archive/2026-12-14/client/pages/compact/)按文件与用例名去重后通过 116/116。另有[Windows 实窗回归](../../benchmarks/archive/2026-12-14/client/pages/compact/windows.xml)覆盖页内回复、关注请求、键盘筛选、角色颜色与粘贴引用。此前账户、资料、管理及其他路径的 84 项联调和本批次数分开记录。
- [页面首轮应用回归](../../benchmarks/archive/2026-12-14/client/pages/app.xml) 379/379 通过。Windows 真窗口与 Linux GTK 的设置页截图、键盘操作、媒体和互动页检查见[本轮记录](PAGES.md#实机证据)。
- [发帖与时间线反馈专项报告](../../benchmarks/archive/2026-12-14/client/web-feedback/app.xml)记录 NSH 测试 249/249。实际交互和系统画面分别见[实包验收](agents/acceptance.md)、[同内容对照](agents/visual.md)、[持续运行](agents/endurance.md)。系统窗口控件、字符栅格和动画采样相位仍有差异。
- [原始 129 → 147 MiB 的复查](RETENTION.md)和[媒体预算](agents/media.md)区分滚动均值、最后一张 GIF、业务对象、分配器保留及图形资源。Windows RichEdit 反复激活文本服务导致的事件句柄增长有独立[定位与 1,200 次切换复验](agents/input-resources.md)。
- [mfm-rs](https://github.com/HePudding/mfm-rs/tree/607cbe5084f607e73510e41dfc7fd2d605214c71) 锁定公开提交。与当前 Web 解析库的 [1,788,085 组 AST 及序列化对照](../../benchmarks/archive/2026-12-14/client/mfm-compat.txt)全部匹配。跨语言转换和实际提交的计时见 [MFM 记录](agents/mfm.md)。
- 独立客户端覆盖 M0–M6 的阅读、回应、通知和创作流程。[个人主页和搜索](agents/discovery.md)、[频道和收藏等集合](agents/collections.md)、[网盘和心链](agents/rooms.md)已接入站内导航。心链加密会话解锁、脚本页面和 Play 执行仍使用原站，原站授权、插件、验证码和部分管理操作的去向见[路由清单](ROUTES.md)。macOS 实机按项目所有者确认保留为待验项。已通过 Apple Silicon 原生模块交叉检查及[两项无界面回归](../../benchmarks/archive/2026-12-14/client/web-feedback/headless-macos.xml)。AppKit 实际绘制、输入法、Keychain 授权、签名打包与更新仍需 Mac，见 [macOS 复测入口](../../phoenix/verify/macos.sh)。
- 原始截图和原始运行目录以当前工作树 `artifacts/phoenix/` 为根，脱敏归档以 [client](../../benchmarks/archive/2026-12-14/client/) 为根。仅使用独立测试账号和实验签名密钥。授权凭据、私有素材、站点数据和运行时密钥均在分发目录外。

## 本轮交接

在 `phoenix/` 下使用 NSH 0.9.0。开发期检查为 `tsc --noEmit --pretty false`、`nsh check` 和受改动影响的 `nsh test -j 1` 用例，具体文件和范围按各页记录。便携包复现入口为 `./verify/package.ps1`，本次复用同一 Windows 项目的原生构建目录并按脚本汇集源码、许可和解压文件。解压版的隔离访客进程正常关闭，退出码 0。

本轮编译与验收进程已结束。Windows 单任务编译使用 `E:/tmp/trekker-camp-phoenix-1797291625314/target`。核对项目来源后通过 Cargo 清理 dev、runner、describe 三个构建配置，E 盘实际增加 29.71 GiB 可用空间。站点与账号资料、签名材料、测试记录、归档与便携包分开保留。
