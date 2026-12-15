# Phoenix 集成交接

## 接口归属

|职责|接口和依赖|验证|
|---|---|---|
|主 Agent|App.tsx → createApplication → CampView；src/app 管理会话边界、分页、读写、资源和更新；整合 src/camp，维护验证脚本、ADR 与 ZIP|Windows、Linux、macOS 分栏记录，逐轮原始日志在 artifacts/phoenix/logs|
|协议|createCampClient 提供握手、登录、账号、读写、订阅和撤销。UI 只读 Account，令牌留在会话层。需要平台 vault、浏览器和网络能力|恢复前协议 16/16，本地两账号联调覆盖上传、回应、撤销、资源事件、断线补取|
|共享 UI|AppModel 驱动页面，NoteCard 共用 RichText、Avatar、Media、Reactions。列表 key 为帖子 ID。原 UI 交接由主 Agent 接管|恢复前类型检查通过。原先错误的 loadMoreThreshold=360 导致首屏把五页一起拉完。改为 0.75 个视口后 App.test.tsx 5/5|
|平台|[平台记录](platform.md)，PhoenixVault.load/save/clear；凭据与草稿、站点账号偏好、通知和托盘|Windows 原生宿主读写、作用域隔离和清理通过。headless 环境无数据目录，单独检查拒写|
|MFM|[解析与渲染](mfm.md)，PhoenixMfm.parse 与 stats；正文 files，昵称 plain，动画需跟随页面状态|独立库固定提交，NSH 生成的原生描述已通过编译|
|媒体|[预算与生命周期](media.md)，PhoenixMedia + ManagedImage；后台、页面切换与账号切换均要释放相应租约|原生描述已通过编译。停滚原因由冻结的 TSX 对照及原生计数交叉验证|

## 本轮交接

- 平台组交付[编辑器](composer.md)与[Windows IME 原生探针](ime.md)。真实组合文本可阻止 Enter 和 Ctrl+Enter 误发，明确完成后仅提交一次。后台输入法未提供候选窗。自定义工具栏的附件、投票、内容警告、标签、提及、插图、表格和表情与同一份可持久化草稿同步。
- MFM 组交付[原生接口与帧测量](mfm.md)和[逐次数据](mfm-windows.csv)。主应用复用 notePresentation 已有的 AST 遍历，按去锚点的 URL 去重，静默链接和未展开的警告不取预览。每个会话通过 watchPreview 持有至多 64 条元数据并限制并发为 2。离开页面解除订阅，切换账户清空。相同页面复用请求，点击仍定位原锚点。
- 媒体组交付[许可收集](licensing.md)、[内存分解](memory.md)与[列表连续性诊断](continuity.md)。主应用保留 24 MiB 解码、4 MiB 编码及按 ID 锚定。高精度滚轮只发给独立 Release 验证进程。
- 主 Agent 完成[原生窗口与 Web 同内容对照](visual.md)。[185 项集成测试](../../../benchmarks/archive/2026-12-14/client/app-delivery.xml)通过。真实服务、解压包、签名包、撤销和持续运行分别见[客户端验收](acceptance.md)与[进度表](../STATUS.md)。

## 联合回归

- 共享 UI 与主应用实现 [小工具](../../../phoenix/src/features/Widgets.tsx)的拖动、键盘排序、移除、添加及跨窗口持久化。趋势组件仅在挂载并处于非后台时调用 `AppModel.loadTrends`。开启后立即取数，60 秒刷新一次，旧响应在卸载、后台和账号切换后丢弃。按 Web 从右往左读取最新优先的源数据，以最新点为图表右端，更新排名按 1 秒 ease 移动。减少动画时直接到位。自定义表情屏蔽确认、按站点和账号保存及设置页恢复使用同一份 `emojiMute`。
- 媒体组对 [DrivePicker](../../../phoenix/src/features/ComposerDialogs.tsx) 的双向 `untilId` 和 `sinceId` 分页、分离的草稿选择、活跃图片与预热范围负责。窗口上限 100 个网盘条目，保留可见行前后各一行的图源。实测覆盖 307 个不同文件和 613 次键盘焦点移动。详见[原生统计](media.md)。
- MFM 组完成[系统拖选与复制](mfm.md)。纯注音单元格由格子提供完整可读名称，交互子项保留各自语义。表格复制使用制表符、换行与原文。平台组完成 [Windows 预编辑与候选转换](ime.md)、[Linux 系统输入](ime-linux.md)及 [macOS 验收工具](../../../phoenix/verify/macos.sh)。Windows 输入资源释放和 GTK 遮罩动画降载由主 Agent 验证。
- 平台切换、隐藏、恢复及持续运行由[同一套应用采样](endurance.md)判定。原生候选窗口、系统可访问树和语音读屏分项记录。实际窗口的验收与无界面测试分别存放。

## 归档

本地 artifacts/phoenix/snapshots/Phoenix-NSH-20261214-2003.zip（原始 65 个文件）、Phoenix-NSH-lab-20261214-2003.zip（实验 142 个文件）及 handoffs 下的 UI、platform、protocol 交接未覆盖。签名私钥、测试用户、原站素材和用户目录不进入仓库或分发包。三端框架对照和 GPUI 实现见 [ADR 0001](../ADR-0001.md)。

## 当前接口与并行复验

|归属|接口与结果|
|---|---|
|主应用|[时间线](../../../phoenix/src/app/reading.ts)对回应、投票、转发和回复按字段合并，账号与请求代次控制过期响应。详情和刷新保留请求期间已提交的互动，服务器隐藏或删除内容时清空回复。通知以 updateRelated 同步引用的原帖。断线补取以服务器确认的头部为准，实时消息与写入结果去重。[时间线和通知测试](../../../benchmarks/archive/2026-12-14/client/layout-gallery/interactions.xml) 13/13。|
|共享 UI|MediaViewer 管理当前图集与单独授权显示的文件，FileTile 提供来源矩形，页面和媒体活动状态负责释放。双尺寸实测见[图片与预览](visual.md#图片与预览)。|
|平台|[草稿保存](composer.md)由账号与站点隔离，注销使用 beforeLogout，退出和更新重启使用 beforeQuit。真实账号授权与客户端取消流程由平台组维护。|
|MFM|[段落读屏名称](mfm.md)与选择复制共用解析结果，嵌套文字保留注音读法，原生控件提供交互语义。|
|媒体|[分阶段计数](memory.md)按可见性、时间窗口与页面操作分别统计。URL 去重及预热宽度使用独立的本地对照副本。|

## 欢迎页与访客协议

- [平台组](welcome.md)和主应用共用站点元信息。统计开关控制计数及 30 天活跃图。本地时间线开关与 ltlAvailable 控制首屏请求、恢复补取、WebSocket 订阅和组件挂载。空订阅只收资源变化，仍可在同一个客户端切换策略。关停时清理旧窗口并使旧响应失效，重新开启时拉取最新 10 条。访客虚拟列表每次 10 条、最多 50 条，超过后仍可双向分页。精选帖单独读取公开内容。
- [媒体测试](media.md#时间线预载宽度)用相同的滚轮、延迟和 420 条记录对照五种预载宽度。采用每端四条，保留 175 ms 淡入、敏感遮挡和图片预览。订阅键为帖子 ID，清理与动效降级仍由 MediaActive 和生命周期控制。
- [MFM 组](mfm.md)整链路的 66 次呈现均只解析一次，33 次含媒体的路径均测到位图提交。首次混合正文 7.354 ms，媒体齐备 25.829 ms。末十次完整提交 P50 6.338 ms、P95 9.600 ms。

## 交付窗口与站点复验

主应用和平台组采用[同一台回环营地](../../../phoenix/verify/local-camp.mjs)核对两位测试账号。[原生测试宿主](../../../phoenix/verify/site.mjs)验证浏览器、互动和网盘，[解压程序](../../../phoenix/verify/portable-client.mjs)另用独立账号目录与服务端读数验证交互、更新和撤销。源代码里没有测试账号的凭据。站点数据不进入交付包。

- [Windows](../../../benchmarks/archive/2026-12-14/client/layout-final/windows.xml) 和 [Linux](../../../benchmarks/archive/2026-12-14/client/layout-final/linux.xml) 的两档原生窗口均通过，包含首次 HTTP 503 后重试、单次提交、断线补取、MiSans 四字重再注册与图片热更新。[布局差异](visual.md#双尺寸复验与静态资源更新)包含 13 张精选帖、动效和图表。Windows [输入法](ime.md#表情前缀与组合文字复测)同时验证系统字体和 MiSans。
- [macOS](platform.md#在-macos-图形会话复验)的两项无界面测试通过，测试程序生成及类型检查通过。实机验证与交叉检查分别记录。
- 本机站点的[服务器回读](../../../benchmarks/archive/2026-12-14/client/layout-final/site.json)八项通过。Windows 原生选图使用包内对应的公开 PNG。

## 站内导航与窗口反馈

主应用的 [openPage 与历史栈](../../../phoenix/src/app/controller.ts) 负责路径切换及返回。交互入口统一复用 [Browse](../../../phoenix/src/features/Browse.tsx)、共享 NoteCard 和编辑器。Ctrl+K 打开搜索，Alt+左返回。详情和编辑器保留来源列表，离开原路径时释放订阅。

|归属|已接入的接口及验证|
|---|---|
|[发现与个人主页](discovery.md)|按站点权限搜索帖子或用户，选择作者、话题与日期，查看主页和作品，进入相册、静态页面与 Play 目录。17 项通过。|
|[集合与动态](collections.md)|收藏、便签、对话静音、频道、列表、天线、公告和关注请求。17 项通过。频道发帖保留目标和原有草稿。|
|[网盘与心链](rooms.md)|目录和文件管理、批量选择、私信请求与群聊、加密内容隔离。页面 16 项、共享订阅 6 项通过。|
|主应用|[窗口提示](../../../phoenix/src/features/CampView.tsx)、[新帖按钮和跟随逻辑](../../../phoenix/src/features/StreamingTimeline.tsx)、[后台更新](../../../phoenix/src/app/updates.ts)与[发送回执](../../../phoenix/src/app/composer.ts)按用户操作分开处理。发送和回复成功后仅在收起动画中显示按钮勾。回执中断后台回读，单次提交不追加成功文字。首页与访客时间线共用顶部跟随，频道、天线、列表共用新帖按钮。真实窗口在 150% 缩放下首页与频道均距列表顶端 10 逻辑像素，水平偏差 0.33。|

[整组 249 项](../../../benchmarks/archive/2026-12-14/client/web-feedback/app.xml) 通过。[本机联调](../../../benchmarks/archive/2026-12-14/client/web-feedback/site.json) 由两个隔离账号使用浏览器授权与真实 Windows 文件选择器进行。14 项涵盖浏览、投票、回应及撤回、中文回复、图片上传、网盘复用和多选、通知、首页与频道收帖。所有写入仅针对本机营地。实机与界面替身分项记录，功能边界见[进度表](../STATUS.md)。

## 逐页移植与设置

[页面对照表](../PAGES.md)连接营地 Web 的页面及组件和各模块的实现记录。主窗口布局、原生导航、[站内 WebView](../ADR-0002.md)、二维码、设置目录和全局偏好由集成层管理。设置面板使用 `ColumnWidth` 传递实际内容宽度，关联页面使用与普通导航相同的历史记录。账户切换保留各自的页面偏好。发送成功沿用发帖框的收起反馈，新帖入口继续以时间线居中。

| 负责模块 | 交接接口与验证 |
| --- | --- |
| [界面及主题](themes.md) | `app.ui()` 传入共享颜色和动效。明暗、预览及已安装主题走同一套颜色求值，已核对 21 套主题。 |
| [表情托盘](emoji-palette.md) | 发帖、帖子回应与心链共用选择器和站点表情权限。Windows 原生输入检查包含光标位于两个汉字之间时连续插入表情、关闭选择器再按退格。 |
| [提示音](sounds.md)与 [Deck](../../../phoenix/src/features/Deck.tsx) | 主流、心链与列级偏好复用播放控制，按事件和来源选择音效。离开页面时取消列级监听。 |
| [状态栏](statusbar.md) | 工作区按配置订阅读取，覆盖、后台或卸载时暂停。设置中的列表和 RSS 选项独立保存。 |
| [配置文件](profiles.md) | 原生 `PhoenixProfiles.save` 只接受建议名及文件内容，导入由系统文件选择器提供。备份会话由控制器挂载和释放。网络验证采用测试账号的站点响应，文件内容测试替换保存模块。 |

[交互回归](../../../phoenix/src/features/InterfaceSettings.test.ts)覆盖窄屏目录返回、方向键搜索、导航排序、主题和 Deck 切换。按 Web 初始值，点击敏感图片直接揭开，发送普通回应直接提交。用户主动打开确认选项时，取消揭开保留遮罩，取消回应不发送请求。

## 逐页联调

| 归属 | 交接契约 |
| --- | --- |
| [账户](accounts.md)与[发帖](composer.md) | 当前账号的列表来自 `app.accounts()`。发帖人由 `app.postAccount()` 和 `app.setPostAccount(id)` 切换，控制器的 `openAuthor` 校验临时会话。引用检查、预览和实际发送使用同一目标账号。 |
| [帖子详情](note-detail.md)与[分享](share.md) | `app.inlineReply(note)` 释放时回收当前帖子的编辑状态，在途发送先等待回执。普通发帖、回复弹窗和详情页回复分别保存草稿。[分享页](share.md)使用 `app.instantComposer` 独立处理传入文字、附件和收件人。 |
| [通知](inbox.md)与[小工具](widgets.md) | 主列表、侧栏和 Deck 共享账号的分组选择，独立筛选不会标记已读。关注请求通过 `app.collections().respond` 提交，通知行同步移除操作按钮。 |
| [小工具](widgets.md)与[队列](job-queue.md) | `app.watchServerStats` 与 `app.watchQueueStats` 共享当前连接，取消订阅的函数交给挂载页面。重连时恢复相应的订阅和快照。 |
| [管理](administration.md)、[角色](role-editor.md)、[Webhook](admin-webhooks.md) | 管理权限结合当前账号和请求端点，按页丢弃过期响应。服务器设置保存后通过 `app.refreshSite()` 更新站点资料。 |
| [主题安装](extensions.md)与[注册表](registry.md) | `app.extensionInstaller().fetch(url, hash)` 通过站点读取数据。主题代码按原站摘要校验。注册表编辑器使用 NSH 原生代码编辑组件，保留 JSON5 输入与逐层返回。 |

当前页面入口、交由站点的功能和联调结果以[逐页对照](../PAGES.md)及[路由清单](../ROUTES.md)为准。
