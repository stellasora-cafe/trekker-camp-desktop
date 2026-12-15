# Phoenix 逐页对照

[逐条路由去向](ROUTES.md)列出 155 个 Web 路径模式。123 个在原生页面打开，其中 3 个按操作进入嵌入页。另有 9 个直接使用站点页面，23 个交给系统浏览器。下表记录各入口的操作与平台差异。

营地 Web 的入口为 `packages/frontend/src/router.definition.ts`，下表的 Web 路径相对于 `packages/frontend/src/`。桌面入口为 [App.tsx](../../phoenix/App.tsx)、[CampView](../../phoenix/src/features/CampView.tsx) 和 [Browse](../../phoenix/src/features/Browse.tsx)。[控制器](../../phoenix/src/app/controller.ts) 管理页面历史、窗口生命周期、会话和站内链接。设备切换清理订阅、草稿上下文与媒体队列。

| 营地页面与组件 | Phoenix 对应入口 | 核对的操作 |
| --- | --- | --- |
| `pages/welcome*`、`pages/client-auth.vue` | [首次打开](agents/welcome.md) | 访客阅读、系统浏览器确认、设备会话恢复和撤销 |
| `navbar.ts`、`ui/universal.vue`、`pages/settings/navbar.vue` | [侧栏](../../phoenix/src/features/Navigation.tsx)、[更多菜单](../../phoenix/src/features/NavMenu.tsx) | 宽窄侧栏、分隔线、拖动排序、隐藏后从更多菜单打开、账号单独保存 |
| `pages/timeline.vue`、`MkStreamingNotesTimeline.vue` | [时间线](agents/timeline.md) | 首页与关注、回复与媒体筛选、列表和天线直达、频道选择。顶部插入，离开顶部积累新帖。按钮以所在列表居中 |
| `MkNote.vue`、`MkNoteDetailed.vue`、`composables/use-note.ts` | [帖子](agents/note-detail.md)、[正文](agents/mfm.md) | 查看上下文、回应、引用、转帖、投票、便签与帖子菜单，日期分隔、文字屏蔽、表情和动效 |
| `MkPostForm.vue`、`MkPostFormDialog.vue` | [发帖与草稿](agents/composer.md) | 顶部发帖框与弹窗、详情页内回复、指定对象、投票、定时发送、粘贴站内链接引用与草稿。正常发送和回执恢复都随发帖框收起，不追加确认条 |
| `MkMedia*`、`utility/lightbox.ts` | [媒体](agents/media.md) | 敏感遮罩、图片缩放、附件切换、音视频播放及离开后的释放 |
| `pages/notifications.vue`、`MkNotifications.vue` | [通知](../../phoenix/src/features/Notifications.tsx)、[筛选](../../phoenix/src/features/NotificationFilter.tsx) | 全部、提到我的、心链、类型筛选、显式标记已读。[分组和关注请求](agents/inbox.md)在主列表、侧栏与 Deck 共用，通知小工具可独立筛选 |
| `pages/user/`、`explore*`、`search*`、`gallery/`、`pages.vue`、`flash/` | [发现](agents/discovery.md) | 个人资料、关系、搜索、标签、成就、相册、Pages 与 Play。个人菜单包含自己的二维码、授权范围内的管理与手动角色。发帖框关闭后刷新话题。脚本与复杂编辑器走原站 |
| `channels/`、`my-lists*`、`my-antennas*`、`clips*` | [集合](agents/collections.md) | 列表和成员管理、频道、天线、收藏和便签、实时更新 |
| `pages/drive*`、`pages/chat/` | [网盘与心链](agents/rooms.md) | 文件、文件夹、选择与上传，普通群聊消息及附件。加密会话和设备验证交给 Heartlink |
| `ui/deck.vue`、`ui/deck/`、`pages/settings/deck.vue` | [Deck](../../phoenix/src/features/Deck.tsx)、[列布局](../../phoenix/src/app/deck.ts) | 主列、时间线、通知、提及、心链、聊天、小工具、列表、天线、频道、便签、角色。添加、切换来源、调整宽度、移动、堆叠、折叠和配置切换 |
| `widgets/`、`ui/_common_/widgets*` | [小工具](agents/widgets.md) | 保留默认日历、通知和趋势，按 Web 的添加顺序展示 24 种工具。轮播、生日、用户列表、心链、发帖框、点击器和小蓝随可见性装卸，服务器和队列指标共享当前 WebSocket 连接并在重连后恢复图表 |
| `accounts.ts`、`pages/settings/accounts.vue` | [账户](agents/accounts.md) | 账号菜单、浏览器设备授权、单独的账户凭据槽、切换和删除本机账户，按站点和用户恢复草稿与设置 |
| `pages/share.vue`、`pages/lookup.vue` | [分享与查找](agents/share.md) | 站内链接、指定对象、引用、回复、附件、确认发送，分享框与已有草稿分离。账号或帖子解析完成后替换中转页 |
| `components/MkEmbedCodeGenDialog.vue`、`utility/get-embed-code.ts` | [嵌入代码](../../phoenix/src/features/PostActions.tsx) | 帖子、便签、话题和用户时间线。预览与输出各自应用高度限制，生成代码后卸载预览，保留 Web 的前后切换动画 |
| `pages/registry/` | [注册表](agents/registry.md) | 列出域、范围、键与详情，支持新建、JSON5 编辑、保存、删除和逐层返回 |
| `pages/settings/index.vue`、`MkSuperMenu.vue` | [设置目录](../../phoenix/src/features/Settings.tsx)、[账户与网盘设置](agents/settings.md) | 可用宽度达到 600 逻辑像素时并排显示目录和当前页，默认打开个人资料。窄屏使用图标网格。搜索支持上下移动和回车进入，输入法组词期间保留候选操作。包括头像挂件、隐私、通知、设备、容量、隐藏、连接服务、Webhook 和账户数据 |
| `pages/settings/preferences.vue`、`preferences/def.ts` | [偏好设置](../../phoenix/src/features/InterfaceSettings.tsx)、[状态栏](agents/statusbar.md) | 保存发帖可见性、时间线与媒体选项，按偏好启用确认，控制动效、模糊和无障碍选项。列表、RSS 与状态栏排列和滚动按账号保存 |
| `pages/settings/theme*`、`pages/theme-editor.vue`、`themes/` | [主题](agents/themes.md)、[外部安装](agents/extensions.md) | 系统明暗跟随、手动选择、预览、安装和管理。主题编辑器支持色板、代码、预览还原和另存。21 套内置主题对照 399 项颜色 |
| `MkEmojiPicker.vue`、`pages/settings/emoji-palette*` | [表情托盘](agents/emoji-palette.md) | 增删、重命名、拖动排序和跨托盘移动。正文和心链共用主托盘，回应使用独立默认项。保留原选区与连续输入光标 |
| `utility/sound.ts`、`pages/settings/sounds*`、`ui/deck/` | [提示音](agents/sounds.md) | 支持 51 项站点音效和网盘音频，预听、音量、静音、仅前台播放与列级设置。声音资源随站点加载 |
| `pages/settings/profiles.vue`、`preferences/` | [配置文件](agents/profiles.md) | 命名、系统文件导入与导出、手动开启自动备份、从备份恢复和删除。保留未映射的 Web 偏好 |
| `pages/about*`、`ads.vue`、`invite.vue`、`role.vue` | [实例](agents/instance.md) | 服务器资料、图表、自定义表情、邀请、角色和关于营地 |
| `pages/admin/`、`custom-emojis-manager.vue`、`avatar-decorations.vue` | [管理](agents/administration.md) | 32 个 `/admin` 路径模式和两个独立管理入口，按角色限制权限。概览含读写双柱图、活跃与留存热力图、监察员和新用户入口。管理写操作使用测试响应 |
| `pages/games.vue`、`pages/qr.show.vue`、`boot/main-boot.ts` | [游戏目录](../../phoenix/src/features/Games.tsx)、[个人二维码](../../phoenix/src/features/Qr.tsx)、[站点页面](ADR-0002.md) | 游戏标识按需加载，二维码通过 Rust 生成、原生 Canvas 绘制。站点执行游戏和脚本，返回后释放嵌入视图 |

## 仍由原站处理的操作

- 账号密码、双因素认证、手机及邮箱验证、令牌生成、账号永久注销走原站流程。心链加密会话由原版 Heartlink 处理设备验证与解锁。
- 主题支持配色数据。自定义 CSS、插件和浏览器本地设置在原站生效。配置文件保留桌面暂未映射的值，支持再次导出。
- [管理](agents/administration.md)中的账户凭据、验证码、初始设置向导、beta 表情批量注册与心链审核证据沿用原站。角色策略、任务队列、系统配置和系统 Webhook 已接入原生界面。个人主页菜单的差异见[发现](agents/discovery.md)。
- 互动页保留站点自己的登录流程。没有系统嵌入引擎时使用系统浏览器，桌面登录凭据保留在客户端。

## 实机证据

[页面首轮应用集成](../../benchmarks/archive/2026-12-14/client/pages/app.xml) 379 项通过，涵盖控制器、Rust 模块、UI 操作和页面间状态。网络与写操作用本机数据验证。以下原生窗口的原图均位于工作树的 `artifacts/phoenix/`。

后续页面联调的 [84 项检查](../../benchmarks/archive/2026-12-14/client/pages/)含 83 个无界面用例和 1 次 Windows 窗口操作。最近一批[功能检查](../../benchmarks/archive/2026-12-14/client/pages/compact/)首先覆盖 103 项，[补充检查](../../benchmarks/archive/2026-12-14/client/pages/compact/aligned/)涉及 27 个不同的用例。按用例所属文件及名称去重，最近一批一共 116 项通过。各批次包含相同业务路径，分别记录。另在 Windows 原生窗口执行下表第一行的连续操作。

| 环境 | 复核结果与本地目录 |
| --- | --- |
| [Windows 11 连续操作](../../benchmarks/archive/2026-12-14/client/pages/compact/windows.xml) | `web-aligned-1797314524441/` 的 `reply-final.png`、`inbox-final.png`、`role-final.png`、`attached-final.png`。1440 × 900 逻辑像素，缩放 150%。详情中输入回复，切到通知页允许一条关注请求，侧栏同步收起按钮。筛选菜单按上、下、回车。创建角色时核对色相和输入框位置，Esc 关闭。另开普通发帖框确认无回复文字，粘贴站内链接并选择引用。未创建角色或发布帖子。 |
| [Windows 11 个人主页和注册表](../../benchmarks/archive/2026-12-14/client/pages/profile-windows.xml) | `pages-extra-1797311486744/profile-preview.png` 与 `registry.png`。进入个人主页菜单的嵌入代码预览，核对预览和生成，进入原生注册表编辑器。 |
| [Windows 11](../../benchmarks/archive/2026-12-14/client/pages/windows.xml) | `pages-1797308895744/` 含 `settings-theme.png`、`games.png`、`qr.png`、`deck.png`、`emoji-palette.png`。1440 × 900 逻辑像素、系统缩放 150%。设置搜索输入“栏”，按两次向下和回车进入状态栏。发帖框光标位于“星野”之间，选择两个表情得到“星👍🍮野”，Esc 关闭再退格得到“星👍野”。该次测试的表情文字使用系统回退。 |
| [Linux GTK](../../benchmarks/archive/2026-12-14/client/pages/linux-settings.xml) | `linux-settings-1797309264430/settings-theme.png`。Ubuntu 24.04 的 Xvfb 桌面，1440 × 900 窗口、96 DPI。设置双栏和方向键搜索通过，点时间线返回。 |
| [Linux 容器中的游戏入口](../../benchmarks/archive/2026-12-14/client/pages/linux.xml) | `linux-pages-1797310071085/` 保存设置、游戏、二维码、Deck 和选择器截图。装有 WebKitGTK 2.52.6 的隔离容器拒绝 Bubblewrap 创建命名空间。程序选择原有系统浏览器流程，测试捕获对应地址、确认目录仍可交互并继续后续操作。表情图使用本机只读 Twemoji 资源。 |
| 互动页与二维码 | Windows WebView2 访问本机随机端口的 `/reversi?zen=`，未发送 Authorization、会话标识或其他查询参数。返回目录后 WebView 已卸载。ZXing 从 `pages-1797306739079/qr.png` 整窗截图解码的地址匹配测试账号的同源 `/users/camper`。 |
| [原生音视频](../../benchmarks/archive/2026-12-14/client/pages/av.xml) | `av-preview-1797305769123/` 包含 Windows WAV 与 H.264 本机文件响应和原生播放记录。 |

回环页验证导航、控件边界与网络请求。线上对局、摄像头扫码、加密会话解锁和真实管理员写入未在此次测试中执行。macOS 实机保留待验。各页面涉及的 Web 专有能力与差异由上表中的模块记录跟踪。
