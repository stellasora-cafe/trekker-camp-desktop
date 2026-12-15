# 桌面与 Deck 小工具

`phoenix/src/features/Widgets.tsx` 的 `Widgets({ app, close?, deck? })` 负责桌面侧栏、窄窗抽屉和 Deck 小工具列。Deck 使用列宽，不显示桌面标题栏的拖动区。默认顺序沿用日历、通知、趋势。添加、移除、拖动、上下移动和单项设置通过现有 `app.setWidgets` 与 `app.setWidgetOptions` 持久化，保留清空后的空列表。

`src/platform/widgets.ts` 提供 `defaultWidgets`、`widgetNames`、`DesktopWidget`、`widgetOrder`、`WidgetOptions`、`widgetOptions`。偏好由 `platform/desktop.ts` 按站点、账号读取。当前按种类去重，多个 Deck 小工具列与普通侧栏共享该账号的种类、顺序和样式。没有加入额外的存储引擎。

## 数据与交互

添加菜单的 24 个候选项按营地 Web 的 `widgets/index.ts` 顺序排列，默认日历、通知、趋势三项独立保留。发现页的热门投稿照常使用。已有列表读取时只保留当前可用种类，不改变用户排列。其余交互参考 `components/MkWidgets.vue`、`widgets/Widget*.vue`、`components/MkAnalogClock.vue`、`components/MkDigitalClock.vue`、`store.ts` 和 `lib/pizzax.ts`。

| 功能 | 实现及边界 |
| --- | --- |
| 时钟、数字时钟、UNIX 时钟 | `WidgetsClock.tsx` 每列按秒校准一次。秒针跳动采用 Web 的 200 毫秒贝塞尔曲线，平滑采用 700 毫秒曲线。两位百分秒和冒号由原生通道播放。支持大小、刻度、指针、标签、24 小时、系统时区和固定 UTC 偏移。固定偏移不跟踪城市夏令时。 |
| 便签 | `WidgetsData.tsx` 通过 `app.widgetData()` 读取单个 `client/base` 下的 `memo`。后端 `i/registry/get-detail` 返回对象，`NO_SUCH_KEY` 显示空白。输入法组合结束后延迟 1 秒保存，也能主动保存。串行写入 `i/registry/set`，取消待触发的重复写入。内容不写入本地桌面偏好。 |
| 时间线 | `WidgetsFeed.tsx` 使用首页、本地、列表和天线。与主时间线同源时使用 `app.notes()` 及现有翻页动作。其他来源由 `DeckFeed` 提供虚拟列表、订阅、限量窗口、更新和清理。按账号 LTL 策略禁用本地来源。 |
| 服务器指标 | `WidgetsMetric.tsx` 按 Web 的 `widgets/server-metric/index.vue` 及其子组件实现五种视图。编辑时可设置显示标题与透明背景。标题栏切换图标将当前视图保存到 `widgetOptions.serverMetric.view`。 |
| 活动 | 复用 `charts/user/notes` 的 147 天数据。日历以普通帖、回复、转帖之和计算圆点，周末和工作日分色。折线图标出三条分类曲线和总量虚线。切换图表不重复请求，拖动结束后更新缩放和位置。 |
| 照片 | `drive/stream` 请求图片 9 张，`watchDriveFileCreated` 接收用户网盘图片，合并后最多展示 9 张。复用 FileTile 的敏感遮罩和预览。 |
| 个人资料、服务器信息、在线魔王数 | 复用登录用户、站点名称、图标和现有站点背景。个人资料进入站内主页，服务器卡片打开关于页。在线统计只在开启时每 15 秒读取一次 `get-online-users-count`。 |
| RSS 阅读器与滚动条 | `src/camp/widgets.ts` 仅向本站 `fetch-rss` 发起请求。合并同时在途的同源查询，过滤非 HTTP(S) 或含内嵌凭据的文章链接，点击通过系统浏览器访问。默认 60 秒刷新，最短 10 秒。默认 15 条，最多 100 条。滚动条支持随机顺序、方向和时长，减少动画时手动横向滚动。 |

`WidgetsSettings.tsx` 仅在支持的组件上提供显示标题、透明背景、高度及对应专属字段。面板按顺序和组件高度判定可见区域。隐藏、折叠和离开可见区域时停用新增组件的周期刷新与时钟。卸载清理订阅、定时器和动画。拖动排序保留原有测试 ID 和键盘上下移动入口。

## 通知小工具

`Widgets.tsx` 与 `WidgetsSettings.tsx` 对照 Web `widgets/WidgetNotifications.vue`、`components/MkNotificationSelectWindow.vue` 和 `packages/misskey-js/src/consts.ts`。标题右上角的齿轮打开「通知设置」，面板宽 400、高 450，窄窗时随窗口缩小。复用 `Panel` 的弹出动效、`Switch` 的开关动效和共用通知类型、中文标签。打开时默认勾选未排除的类型，支持「禁用全部」「启用全部」和逐项修改。关闭放弃此次修改，勾号确认后才保存。标题文字保留主通知页入口。

「编辑小工具」中的设置负责「显示标题」与「高度」。默认显示标题，高度 300 像素，含标题。沿用时间线编辑器的 140 到 1200 像素范围。`widgetOptions.notifications` 保存 `height`、`excludeTypes`，标题复用 `hiddenHeaders`。两处设置独立保存，同一账号的侧栏与 Deck 复用。筛选仅传给 `NotificationsPage` 的小工具实例，默认排除数组为空，不改主通知页筛选、账号推送设置或已读状态。

对照 `components/MkModalWindow.vue` 和 `components/MkButton.vue`，通知窗口启用共享 `Panel` 的 `showConfirmLabel`。标题左对齐，右侧小号圆角渐变按钮同时显示「完成」和右勾号，保留原测试 ID `widget-notifications-confirm` 与辅助标签。其他面板默认维持图标按钮。

主 Agent 汇总的 TypeScript 检查通过。Windows 本地合成验证见 `artifacts/phoenix/logs/complete-widget-filter.xml`，专项 1/1 通过。覆盖取消不保存、禁用和启用全部、排除回复、出现空态、调整高度为 408、隐藏标题、主收件箱仍显示回复且未标记已读。关联回归见 `complete-inbox.xml` 4/4、`complete-grouping.xml` 1/1、`complete-filter.xml` 1/1。

## 服务器指标

在小工具编辑器选择「服务器指标」，完成编辑后通过标题栏切换 CPU 与内存、收发流量、CPU、RAM 和磁盘。两个折线视图采用 Web 的 50 × 30 坐标，CPU 与内存使用青红渐变。内存取 `mem.active / mem.total`，网络收发各按不低于 64 KiB 的独立峰值缩放。详情使用直径 82 的圆环和 500 毫秒平滑过渡，减少动画时直接更新。磁盘容量来自本次 `server-info` 响应。

组件首次可见时读取 `server-info`，通过 `app.watchServerStats(receive, history)` 复用登录连接的 `serverStats` 频道。折线图请求最近 50 条 `statsLog`，按时间从早到晚显示。重连后收到的历史窗口替换旧窗口。CPU 和 RAM 详情只订阅实时 `stats`，磁盘视图不保持订阅。后台、滚出可见区及卸载时释放订阅。服务端 `daemons/ServerStatsService.ts` 每两秒采样一次，桌面不另做轮询。

站点关闭 `enableServerMachineStats` 时，后端 `endpoints/server-info.ts` 返回容量 0，守护服务停止发布采样。此时不请求历史或实时统计，缺少数值显示问号。图表和主机信息仅在组件内存中持有。

## 测试

主 Agent 在 Windows 统一运行 TypeScript 检查和 NSH 无界面测试。类型检查通过。原有 `App.test.tsx --filter widget` 3/3 通过，见 `artifacts/phoenix/logs/pages-widget-check.xml`。覆盖拖动与按钮移位、删除、窄窗恢复、趋势后台暂停和通知卡片交互。

`src/features/Widgets.test.ts` 覆盖偏好校验、时钟与日期、RSS 链接及请求合并、照片上限、时钟编辑持久化、活动图、敏感照片控件、主列表与订阅切换、RSS 和在线数后台暂停。便签使用 `get-detail` 对象响应测试一秒自动保存和主动保存。服务器指标用例涵盖可添加项目顺序、禁用和异常容量、历史窗口、独立网络峰值、五视图循环和标题背景设置。用例使用本地合成数据，未向真实用户写便签，未访问第三方 RSS 源。

## 网盘、社交与发帖

对照 Web 的 `widgets/index.ts`、`components/MkWidgets.vue` 和对应的五个 `Widget*.vue`。在普通侧栏、窄窗抽屉或 Deck 小工具列点击「编辑小工具」后添加。默认三项和已有排序保持原样。

| 功能 | 实现与本地检查 |
| --- | --- |
| 幻灯片展示 | 点击画面可选择网盘文件夹，支持子目录和翻页。确认后向 `drive/files` 读取该目录至多 100 张图片。默认高 300，按 Web 每 10 秒随机取图，淡入 1 秒。减少动画时直接切换。后台、离开可见区和卸载时停止轮播。 |
| 魔王列表 | `users/lists/list` 选择列表后，通过 `users/lists/show` 与 `users/show` 读取成员。标题显示列表名，头像 40，点击打开个人主页。可见期间每 60 秒刷新。 |
| 今天是他们的生日 | `users/get-following-users-by-birthday` 按本地日期提交今天、3 日、1 周或 1 个月范围，每页 18 人，支持手动刷新和午夜更新。点击礼花恢复当前账号草稿，在原文前加提及，由用户确认发送。 |
| 心链 | 复用 `rooms().history` 的个人会话、群聊和私信请求。最新消息按 ID 倒序并响应现有连接的心链事件，私信请求独立切换和翻页。点击进入站内会话。加密消息只显示状态。 |
| 发帖窗口 | 复用 `Composer fixed`，不自动抢焦点，与桌面编辑器共享当前账号草稿。普通发帖弹窗打开时收起侧栏输入框。 |

列表、心链和发帖窗口按实际高度参与可见区及拖动计算。新增定向用例在 Phoenix 目录执行 `nsh test src/features/Widgets.test.ts -j 1`，使用合成数据覆盖跨年、选目录、选择列表、补提及保留原稿、切换私信请求、密文隔离和侧栏发帖。原生布局和动效未做全平台逐像素验收。

主 Agent 的 Windows 无界面报告 `artifacts/phoenix/logs/last-widgets.xml` 记录 16/16 通过，耗时 25.1 秒。`artifacts/phoenix/logs/last-stats.xml` 记录流测试 7/7 通过，包括共享服务器指标频道、重连时按需取历史和最后一个读者离开时退订。未连接生产站点采样。重复选择同一文件夹刷新、站点禁用心链后的卸载分支未单独覆盖。

## 作业队列、点击器与小蓝

Web `widgets/index.ts` 共注册 29 种，`components/MkWidgets.vue` 在联邦关闭时剔除 `federation`、`instanceCloud`。其余 27 种中，`WidgetButton.vue`、`WidgetAiscript.vue` 和 `WidgetAiscriptApp.vue` 需要浏览器内的 AiScript 解释器和小工具上下文。当前 Web 路由没有三者各自的独立页面，`/scratchpad` 是独立控制台。三者保留在原站，桌面不执行用户脚本。

### 作业队列

`WidgetsQueue.tsx` 对照 `WidgetJobQueue.vue` 和 `filters/kmg.ts`。按 Web 显示 Inbox queue 与 Deliver queue 的 Process、Active、Delayed、Waiting。数字按千进制缩写并保留原值悬浮提示，上升用主题警告色，下降用成功色。有积压时显示警示图标，原生通道按一秒周期闪烁，减少动画时保持静止。设置支持背景透明与播放音效，声音默认关闭。仅启用且出现积压时通过站点资源地址加载 `/client-assets/sounds/syuilo/queue-jammed.mp3`，遵循应用静音和总音量，同时只播一份。

后端 `server/api/stream/channels/queue-stats.ts` 公开聚合统计，`daemons/QueueStatsService.ts` 每 10 秒生成一次快照。通过 `app.watchQueueStats(receive)` 复用现有连接的 `queueStats` 频道，接收 `stats` 和长度为 1 的 `statsLog`，仅保留前后两次计数。离开可见区、后台、编辑小工具或被弹窗覆盖时释放订阅与播放器。未调用服务器管理、任务执行或联邦操作接口。

### 点击器

`WidgetsClicker.tsx`、`camp/widgets.ts` 参照 `WidgetClicker.vue`、`MkClickerGame.vue`、`utility/clicker-game.ts`、`directives/click-anime.ts` 和 `MkPlusOneEffect.vue`。默认隐藏 Clicker 标题。使用 `app.asset("/client-assets/cookie.png")`，资源随站点修订更新。按下后使用 700 毫秒原生缩放关键帧，指针位置上浮的加一标记在 1000 毫秒内移动 50 像素并淡出。减少动画时直接更新数字。

存档使用 Web 的 `i/registry/get`、`i/registry/set`，作用域 `["clickerGame"]`，键 `saveData`。只有服务器明确返回 `NO_SUCH_KEY` 才初始化版本 2。用户每次按下更新 `cookies`、`totalCookies`、`totalHandmadeCookies` 和 `clicked`，保留其他字段。计数首次达到 1 时提交 `i/claim-achievement` 的 `cookieClicked`。同一账号的多列共享加载和写入，每秒计算 cps，每 5 秒串行写回变化，在组件卸载或隐藏时提交未写入的变化并停止计时器。未测试两个独立设备同时修改同一份存档时的冲突。

### 小蓝

`WidgetAichan.vue` 使用独立的外部 Live2D 网页。用户主动添加后，桌面按 Web 的 350 像素高度和透明背景设置，在可见时挂载临时 WebView。地址固定为 `https://misskey-dev.github.io/mascot-web/?scale=1.5&y=1.1&eyeY=100`，使用单一 `allowOrigin`，没有站点凭据、注入脚本或消息桥接。后台、编辑、覆盖与滚出可见区时移除 WebView。缺少引擎时保留重试入口，不会自动打开系统浏览器。

Web 通过窗口级鼠标事件和 iframe 消息转发指针位置，桌面没有启用跨来源的全窗口指针跟踪。Live2D 动作及网页背景由外部页面控制。无界面合成测试不加载该第三方页面，真机流畅度、外部页面联网可用性及平台背景透明效果待实窗检查。没有把角色模型、饼干图片和音频复制到应用包。

### 本机回归

Windows NSH 无界面测试 `artifacts/phoenix/logs/complete-widgets.xml` 记录 19/19 通过。补充覆盖候选顺序、默认标题与透明度、队列最新快照和异常值、声音开关、双列共享存档、加载与写入去重、真实按压、首次成就、后台保存和停表。`artifacts/phoenix/logs/complete-stream.xml` 记录 8/8 通过，含作业和服务器统计分开订阅、重连仅取一个作业快照。两组均使用合成数据，未对真实账号发起读写。
