# Phoenix 独立应用验收

所有站点交互均使用本机合成数据或独立数据库 camp_phoenix 和 localhost 测试账号。下列目录以桌面工作树的 `artifacts/phoenix/` 为根，原始截图和账号资料留在本机。验证期间正式版目录、更新清单、生产账号与线上服务保持原样。

## 当前 Windows 便携版

- 解压 `windows-1797315198585/Phoenix-0.1.0-windows-x64.zip` 后运行 `旅人营地 Phoenix/旅人营地 Phoenix.exe`。ZIP 共 36,024,987 字节。保留同目录的 nsh、DXCompiler、源码和许可。构建校验和对应源码见[包清单](../../../benchmarks/archive/2026-12-14/client/pages/compact/package.json)和[分发说明](licensing.md)。
- 在独立的 APPDATA 和 LOCALAPPDATA 中从解压目录启动。使用本机回环服务模拟访客入口。[请求摘要](../../../benchmarks/archive/2026-12-14/client/pages/compact/guest.json)只记录资源路径与次数。检查真实窗口、页面内容和退出状态。截图为 `portable-ui-1797315551544/zip-guest.png`。
- 已登录场景使用独立的 Windows 开发宿主。以模拟资料验证[详情回复、关注请求、筛选、角色色板与链接引用](../../../benchmarks/archive/2026-12-14/client/pages/compact/windows.xml)，界面和交互记录见[逐页对照](../PAGES.md)。游戏对局、摄像头、私密会话解锁和线上管理写操作未在本次验收范围内。Linux 记录对应下述先前构建，macOS 实机保留待验。

## 发帖与时间线对照版 Windows 体验包

`windows-1797299772561/Phoenix-0.1.0-windows-x64.zip` 解压后运行 `旅人营地 Phoenix/旅人营地 Phoenix.exe`。保留同目录中的 nsh、DXCompiler、源码和许可证文件。该包使用独立的 Phoenix 应用标识和签名链。正式版未改动。

|对象|结果与可复查的证据|
|---|---|
|交付源码|[应用回归](../../../benchmarks/archive/2026-12-14/client/web-feedback/app.xml) 249/249，TypeScript 无报错。包含发送回执丢失、切换草稿、提示点击穿透、顶部跟随与下滑阅读、窗口缩放和操作对话框。|
|Windows 与 Linux 原生窗口|[Windows](../../../benchmarks/archive/2026-12-14/client/web-feedback/windows.xml) 和 [Linux](../../../benchmarks/archive/2026-12-14/client/web-feedback/linux.xml) 两个窗口尺寸各通过一次。两平台各有 38 张共用截图，Windows 另有 3 张输入截图。Windows 文件夹 `native-1797299943273`，Linux 文件夹 `linux-client-1797299779462`。|
|断线与热更新|每种尺寸均实测一次服务端已接收但响应中断的提交，后台只读一次，未重复写入。重连从 n80 开始，补取后直接回到最新帖，向下阅读再连续到达 36 条。详见 [Windows](../../../benchmarks/archive/2026-12-14/client/web-feedback/windows-recovery.json) 与 [Linux](../../../benchmarks/archive/2026-12-14/client/web-feedback/linux-recovery.json)。两轮图标与 MiSans 字体请求均通过，见 [Windows 字体](../../../benchmarks/archive/2026-12-14/client/web-feedback/windows-hot-fonts.json)、[Linux 字体](../../../benchmarks/archive/2026-12-14/client/web-feedback/linux-hot-fonts.json)和[视觉测量](visual.md#新帖按钮与操作反馈)。|
|本机营地联调|[Windows 原生宿主](../../../benchmarks/archive/2026-12-14/client/web-feedback/site.xml)经浏览器授权、系统文件选择器及两个测试账号完成[14 项核验](../../../benchmarks/archive/2026-12-14/client/web-feedback/site.json)。搜索、主页、投票、回应和撤回、回复、上传、网盘复用和多选、通知及首页与频道推送均通过。截图目录 `site-client-1797300141323`。|
|解压版 EXE|在 `portable-1797300138355` 使用独立数据目录和本地签名源[六次启动](../../../benchmarks/archive/2026-12-14/client/web-feedback/portable-results.json)。篡改清单不会请求应用包，篡改应用包不会生成候选。正常签名的 build 13 通过试运行。build 14 在试运行时被中断，下次仍使用 build 13。另外使用 `portable-ui-1797300242021` 两次启动，通过真实签名源检查窗口中的“刷新并更新”，截图 zip-status.png。没有上传或发布任何版本。|
|macOS|[平台无界面分支](../../../benchmarks/archive/2026-12-14/client/web-feedback/headless-macos.xml) 2/2，Apple Silicon 原生模块已交叉检查。AppKit 绘制、输入法、Keychain、打包和实际更新待 Mac 验收。|

本轮按体验优先的要求复测交互、回执与解压运行。下文记录不同构建的历史结果。长测数据按各自构建见[持续运行](endurance.md)。

## 前一版本的 Windows 原生窗口与站点

- `site-client-1797287755831/` 的[原生测试](../../../benchmarks/archive/2026-12-14/client/layout-final/site.xml)和[服务器回读](../../../benchmarks/archive/2026-12-14/client/layout-final/site.json)记录 2026-12-15 的完整联调。入口 [site.ps1](../../../phoenix/verify/site.ps1) → [site.mjs](../../../phoenix/verify/site.mjs) → [site.ts](../../../phoenix/verify/site.ts)。Windows NSH 原生窗口 1440×900，单场景耗时 28.950 秒，包含等待系统对话框选图的时间。
- 站点浏览器用独立 Playwright 上下文，只允许当前窗口的同源授权请求。另一账号预置含 MFM、注音、Emoji 和投票的帖子。浏览器批准后客户端取得账号，点击投票并确认，添加爱心回应并撤销，在详情发中文回复。Windows 原生文件选择器实际选取公开 PNG，另一次发帖选择网盘内同一张图片。另一账号发新帖并回应，客户端收到新帖与通知、标为已读并退出。
- 独立 Web API 读取父帖、用户帖子和通知。八个核验字段 authorization、vote、reaction、undo、reply、upload、drive、notification 均为 true。核对项包含第 2 个选项 1 票、回复父 ID、原始正文、公开可见、单张 PNG 与网盘文件 ID 相同。关键截图为 live-feed、live-vote、live-compose、live-drive、live-notifications。
- 新帖出现在共享时钟的两次更新之间时用当前时间计算相对时间，避免首帧出现未来时间。主应用手动时钟回归已通过。[完整 NSH 回归](../../../benchmarks/archive/2026-12-14/client/app-delivery.xml) 185/185。

## 先前版本的 Windows 交付包全程联调

对象为 `windows-1797292163058/Phoenix-0.1.0-windows-x64.zip`，31,382,634 字节。程序从 ZIP 解压目录启动，用独立新目录保存数据，只预置站点。通过系统可访问性界面操作未插桩的发行程序，授权、设备、投票、帖子和通知由[实包验收脚本](../../../phoenix/verify/portable-client.mjs)调用本机营地服务端独立核对。[去标识后的核验值](../../../benchmarks/archive/2026-12-14/client/delivery/zip-client.json)保留各阶段设备数、加密文件数与明文检查结果。

1. 账号 B 发出带注音、嵌套格式、表情和投票的帖子。账号 A 在桌面端点击登录，经浏览器同意后投第 2 项，回读为 1 票。添加爱心回应再撤销，服务端确认两个状态。打开详情回复一次，按父帖、作者和正文查得一条。
2. 在原生文件对话框选取随包许可范围内的 PNG，发送带月亮表情的中文正文，返回一篇公开帖和一张 PNG。B 再发一帖并向图片帖送出回应。A 点击新帖提示，确认新帖在顶部。通知页出现 B 的回应，点“全部标为已读”后服务端未读状态清零。
3. 关闭本机测试服务。A 断线后在编辑器输入中日文和 ruby 标记，退出程序。重新启动站点和解压程序，设备数保持 1，编辑器逐字恢复。单独的离线空目录启动数据见下节。
4. 后台检查从本机测试源取得签名清单、签名与 build 7（2,126,802 字节），关闭发帖框后看到“更新已就绪”。按“重启并应用”，原进程正常结束，新进程通过健康检查。当前包与签名输入逐字节相同。已登录账号和草稿保持原样。
5. 在编辑器打开期间从服务端撤销这台设备，客户端收到失效提示并退回登录页。有效测试设备从 1 降至 0，DPAPI 存储从两项变为一项，保留草稿。测试正文、授权头和两位测试用户的 Web 凭据均未出现在普通存储与密文的明文检查中。

本机 `portable-ui-1797293354475/` 保留 zip-guest、zip-feed、zip-voted、zip-image、zip-notifications、zip-offline、zip-restored、zip-update、zip-updated、zip-revoked 截图，原始操作记录在同目录的 operations.json。签名输入在 `signed-1797292580054/`。

## Windows 跨账号隔离复验

测试对象为 `windows-1797258983926/unpacked/旅人营地 Phoenix/旅人营地 Phoenix.exe`。首个候选包为 31,138,523 字节。程序从自身目录加载 NSH、三张品牌图、QuickJS 字节码及内置的 Rust 模块。测试进程的新用户目录只预设站点为 localhost，未预填凭据和草稿。

1. 在系统界面按“登录”，同一测试站上的浏览器授权返回 HTTP 204。账户 A 输入中日文、ruby 和月亮表情，关闭窗口，确认进程以 0 退出。再启动时已恢复时间线，打开编辑器看到完整原文。
2. 在设置中手动检查更新、下载、重启。使用独立测试密钥签署的前端 build 4 来自 `signed-1797259471815/`。原进程退出，重启后 10 秒通过健康检查。current.nshpkg 与测试包逐字节相同。账户 A 保持登录，草稿仍为原文。两项受保护存储均为单独的加密记录。普通存储只有站点、窗口位置。
3. 在服务器撤销本次启用的设备。客户端实时离开编辑器，显示设备登录已失效。服务器记录 1 → 0，加密文件 2 → 1。重新登录账户 B 后编辑器为空，B 发布两项单选投票后退出，站点核对 B 的新增设备数归零。账户 A 再次登录，投第 2 项，服务端回读总计 1 票、第 2 项已投，打开编辑器看到 A 的原草稿。A 正常退出登录后，新增设备数也归零。
4. 检查记录在 `portable-ui-1797259334890/` 的 account-after-update、account-revoke、account-revoked、account-second、account-second-out、account-vote 和 account-logged-out 七份 JSON。对应截图为 zip-compose、zip-restored-home、zip-draft-restored、zip-update-ready、zip-revoked、zip-poll 与 zip-voted。

## 新数据目录与空闲

`windows-1797292163058/Phoenix-0.1.0-windows-x64.zip` 构建后由 [package.ps1](../../../phoenix/verify/package.ps1) 解压。下列测量使用该解压目录中的同一个程序，版本 0.1.0，内置 build 1。解压文件与对应源码检查见[许可记录](licensing.md)。

[启动脚本](../../../phoenix/verify/startup.ps1)逐次分配新数据目录和本机站点地址，移除 NSH、Cargo 和测试环境变量。计时从启动进程前开始。以主窗口句柄可响应、原生 UIA 登录按钮可用并可见、联网后的帖子数标签可访问为三个终点。10 ms 轮询，后两项受 UIA 查询耗时影响。每次都使用 Windows 11 原生窗口 2160×1350 物理像素，144 DPI，对应 1440×900 逻辑点。保留操作系统文件缓存。窗口就绪后等 5 秒，再采集 60 秒访客首页进程计数。另有耐久进程在运行，启动数字反映本机共享负载下的表现。

|轮次|窗口可响应 ms|可登录 ms|站点统计 ms|私有提交 MiB|私有工作集 MiB|CPU 单核 %|
|---|---:|---:|---:|---:|---:|---:|
|[1](../../../benchmarks/archive/2026-12-14/client/delivery/run-1.csv)|363.38|427.15|432.53|150.18|69.32|0.128|
|[2](../../../benchmarks/archive/2026-12-14/client/delivery/run-2.csv)|339.07|361.77|363.28|152.48|69.93|0.051|
|[3](../../../benchmarks/archive/2026-12-14/client/delivery/run-3.csv)|308.80|332.53|333.71|144.81|64.46|0.000|
|中位数|339.07|361.77|363.28|150.18|69.32|0.051|

[原始摘要](../../../benchmarks/archive/2026-12-14/client/delivery/startup.json)来自 `startup-1797292598515`。空闲总工作集中位数 153.75 MiB，专用显存中位数 71.17 MiB，共享显存中位数 2.84 MiB，GPU 引擎计数在此采样精度下为 0。实际登录后浏览见[独立持续运行记录](endurance.md)。

使用相同程序和独立空目录，停止测试站点后进行[离线启动](../../../benchmarks/archive/2026-12-14/client/delivery/offline.json)。窗口可响应 271.94 ms，登录按钮 2,089.32 ms，重试按钮 2,090.49 ms。`startup-1797293899579` 的 60 次[空闲采样](../../../benchmarks/archive/2026-12-14/client/delivery/offline.csv)平均私有提交 79.16 MiB，私有工作集 22.185 MiB，单核 CPU 在采样精度下为 0%，退出码为 0。

## 热更新边界

- [资源控制器](../../../phoenix/src/app/resources.ts) 处理同源静态路径，保留请求参数。更新时预取最近 128 条资源内的相关路径。重叠通知合并未完成路径，失败保留上一可用版本，后续检查重试。切换站点时忽略旧请求。同版本 MiSans 的注册任务跨登录和注销共享，仅补载失败的字重。
- [原生夹具](../../../phoenix/verify/native-fixture.mjs) 通过真实 HTTP、WebSocket 发出两次 clientResourcesUpdated。回环服务收到带新版本号的图标请求后更新站点标题。测试等待新标题和四个 MiSans 字重的原生注册完成，记录 1 → 2、2 → 3 两次变更后截图。[Windows](../../../benchmarks/archive/2026-12-14/client/layout-final/windows-fonts.json) 和 [Linux](../../../benchmarks/archive/2026-12-14/client/layout-final/linux-fonts.json) 各收到八次带新版本号的字体请求。两轮复用同一套字体文件，换用不同内容的图标。原生窗口内[图标像素变化](visual.md#双尺寸复验与静态资源更新)超过 91%。客户端在同一窗口中更新。原始目录为 `native-1797283255083`、`linux-client-1797286880711`。
- [解压程序验证脚本](../../../phoenix/verify/portable.mjs) 只加载回环签名源。从 `windows-1797292163058` 的 ZIP 解压后[连续启动六次](../../../benchmarks/archive/2026-12-14/client/delivery/portable-results.json)。清单被改后无包请求，包损坏时无候选，正常下载后试运行并接受 build 7，打断 build 8 试运行，下次启动继续使用 build 7。原始目录 `portable-1797293262654`。
- 以上测试使用 Phoenix 实验密钥，未发布远端清单。签名 TSX 应用包切换需重启，静态资源版本更新保持当前窗口，原生宿主变更另行构建。

## 页面首轮 Windows 独立程序

- 构建 `windows-1797308970024` 的 `Phoenix-0.1.0-windows-x64.zip` 为 33,042,303 字节，解压后启动 `旅人营地 Phoenix/旅人营地 Phoenix.exe`。完成[源码与依赖清单校验](../../../benchmarks/archive/2026-12-14/client/pages/pack-check.json)并在单独的用户数据目录启动，窗口进程正常退出，退出码为 0。
- 启动验收使用 `http://localhost:3000` 回环站点和 [layout-posts.mjs](../../../phoenix/verify/layout-posts.mjs) 的访客数据。实际发起[前端握手、站点资料、统计、时间线、推荐帖子、活动图表、WebSocket 与资源请求](../../../benchmarks/archive/2026-12-14/client/pages/guest-requests.json)。检查了窗口可访问性树和 `artifacts/phoenix/portable-ui-1797310104132/zip-guest.png`。四个字重的 MiSans、品牌图和月亮表情来自回环站点。合成站点未提供网址预览与提及用户的头像服务，展示对应回退。未使用任何个人账号或线上写入。
- 登录后的页面使用 Windows 开发宿主与隔离账号。设置目录、主题、游戏入口、WebView2 载入和返回、二维码、Deck、输入法光标、文字与表情的验证见[逐页对照](../PAGES.md)和[交互记录](../../../benchmarks/archive/2026-12-14/client/pages/windows.xml)。配置文件导出用保存替身检查建议文件名和 JSON。系统另存为对话框未现场写盘。线上对局、摄像头扫码、管理员真实写操作和 macOS 设备测试仍需另行验收。
- 先前的签名回滚、设备会话与长期运行记录按其原构建保留。本轮范围为页面交互和新包启动。
