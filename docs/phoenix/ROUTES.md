# Phoenix 路由对照

2026-12-15 使用旅人营地 Web 工作树 `bbc556f4e0` 的 `packages/frontend/src/router.definition.ts`。保留别名和重定向入口，合并子路由前缀，排除兜底路由和已由父路由覆盖的空子路径。每个路径使用一条同源示例。

| 首次打开方式 | 路由数 | 范围 |
| --- | ---: | --- |
| 原生 | 123 | 含 Pages 正文、Play 详情和个人二维码这 3 个按操作使用嵌入页的入口 |
| 嵌入 | 9 | 使用站点浏览器运行环境。系统引擎不可用时交给系统浏览器 |
| 浏览器 | 23 | 原站的认证、心链申诉、插件与开发工具等 |
| 合计 | 155 | 统计的是路由模式，未对所有页面逐帧比对 |

根据[主控制器](../../phoenix/src/app/controller.ts)的入口规则，已登录的同源链接先解析主页、时间线、帖子详情、通知和设置。其余路径在 NSH 中调用 [pageTitle](../../phoenix/src/features/Browse.tsx) 与 [webTitle](../../phoenix/src/app/web.ts) 确定去向。示例使用测试用户、测试 ID 和默认标签。浏览器列记录客户端交给浏览器的链接，站点随后仍按页面权限、登录和功能开关执行。完整交互和系统差异见[逐页记录](PAGES.md)与[嵌入策略](ADR-0002.md)。

## 时间线、帖子与心链

| Web 行 | 路径 | 首次打开 | 内容及后续操作 |
| ---: | --- | --- | --- |
| 32 | `/` | 原生 | 登录后进入时间线，访客进入欢迎页 |
| 35 | `/timeline` | 原生 | 时间线 |
| 38 | `/@:username/pages/:pageName(*)` | 原生 | 静态内容原生显示，脚本内容使用嵌入页 |
| 41 | `/@:acct/following` | 原生 | 关注中 |
| 44 | `/@:acct/followers` | 原生 | 关注者 |
| 48 | `/@:acct/:page?` | 原生 | 用户主页与子页 |
| 52 | `/notes/:noteId/:initialTab?` | 原生 | 帖子，可打开回复、转发或回应 |
| 56 | `/list/:listId` | 原生 | 列表 |
| 59 | `/clips/:clipId` | 原生 | 便签 |
| 62 | `/chat` | 原生 | 心链，加密解锁由原站处理 |
| 66 | `/chat/user/:userId` | 原生 | 个人会话，密文交给原站 |
| 70 | `/chat/room/:roomId` | 原生 | 群聊，加密会话交给原站 |
| 74 | `/chat/messages/:messageId` | 原生 | 心链 |
| 78 | `/chat/appeals` | 浏览器 | 心链申诉与加密证据 |
| 81 | `/chat/appeals/:appealId` | 浏览器 | 申诉详情、凭据与证据 |

## 设置和账户

| Web 行 | 路径 | 首次打开 | 内容及后续操作 |
| ---: | --- | --- | --- |
| 85 | `/settings` | 原生 | 设置 |
| 89 | `/settings/profile` | 原生 | 个人资料 |
| 93 | `/settings/avatar-decoration` | 原生 | 头像挂件 |
| 97 | `/settings/privacy` | 原生 | 隐私 |
| 101 | `/settings/emoji-palette` | 原生 | 表情符号选择器 |
| 105 | `/settings/drive` | 原生 | 网盘 |
| 109 | `/settings/drive/cleaner` | 原生 | 网盘整理 |
| 113 | `/settings/notifications` | 原生 | 通知 |
| 117 | `/settings/phone` | 浏览器 | 手机验证与身份复核 |
| 121 | `/settings/email` | 浏览器 | 邮箱设置和身份复核 |
| 125 | `/settings/devices` | 原生 | 登录设备 |
| 129 | `/settings/security` | 浏览器 | 密码、两步验证与心链密钥 |
| 133 | `/settings/preferences` | 原生 | 偏好设置 |
| 137 | `/settings/theme/install` | 原生 | 安装主题 |
| 141 | `/settings/theme/manage` | 原生 | 主题管理 |
| 145 | `/settings/theme` | 原生 | 主题 |
| 149 | `/settings/navbar` | 原生 | 导航栏 |
| 153 | `/settings/statusbar` | 原生 | 状态栏 |
| 157 | `/settings/sounds` | 原生 | 提示音 |
| 161 | `/settings/plugin/install` | 浏览器 | 安装浏览器插件 |
| 165 | `/settings/plugin` | 浏览器 | 浏览器插件与脚本配置 |
| 169 | `/settings/account-data` | 原生 | 账户数据 |
| 173 | `/settings/mute-block` | 原生 | 隐藏和屏蔽 |
| 177 | `/settings/connect` | 原生 | 连接服务 |
| 181 | `/settings/apps` | 原生 | 查看、撤销授权，创建令牌进入原站 |
| 185 | `/settings/webhook/edit/:webhookId` | 原生 | 编辑 webhook |
| 189 | `/settings/webhook/new` | 原生 | 创建 Webhook |
| 193 | `/settings/deck` | 原生 | Deck |
| 197 | `/settings/custom-css` | 浏览器 | 浏览器 CSS |
| 201 | `/settings/profiles` | 原生 | 管理配置文件 |
| 205 | `/settings/accounts` | 原生 | 账户 |
| 209 | `/settings/other` | 原生 | 账户与注册表，注销账户进入原站 |
| 217 | `/reset-password/:token?` | 浏览器 | 重设密码 |
| 220 | `/signup-complete/:code` | 浏览器 | 注册完成 |
| 223 | `/verify-email/:code` | 浏览器 | 验证邮件 |

## 站点、发现与分享

| Web 行 | 路径 | 首次打开 | 内容及后续操作 |
| ---: | --- | --- | --- |
| 226 | `/announcements` | 原生 | 公告 |
| 229 | `/announcements/:announcementId` | 原生 | 公告 |
| 232 | `/about` | 原生 | 服务器信息 |
| 236 | `/contact` | 原生 | 联系我们 |
| 239 | `/about-misskey` | 原生 | 关于 Misskey |
| 242 | `/about-camp` | 原生 | 关于营地 |
| 245 | `/about-camp/misskey` | 原生 | 关于 Misskey |
| 248 | `/invite` | 原生 | 邀请 |
| 252 | `/ads` | 原生 | 广告 |
| 255 | `/theme-editor` | 原生 | 主题编辑器 |
| 259 | `/roles/:roleId` | 原生 | 角色 |
| 262 | `/user-tags/:tag` | 原生 | 用户标签 |
| 265 | `/explore` | 原生 | 发现 |
| 269 | `/search` | 原生 | 搜索 |
| 282 | `/authorize-follow` | 浏览器 | 站点授权 |
| 287 | `/authorize_interaction` | 浏览器 | 站点授权 |
| 291 | `/lookup` | 原生 | 查找本站用户或帖子 |
| 295 | `/share` | 原生 | 临时分享表单，独立于账户草稿 |
| 299 | `/api-console` | 浏览器 | API 控制台 |
| 303 | `/platform` | 浏览器 | 开发者平台 |
| 307 | `/scratchpad` | 嵌入 | AiScript 控制台 |
| 310 | `/preview` | 浏览器 | 原站控件预览 |
| 313 | `/auth/:token` | 浏览器 | 应用授权 |
| 316 | `/desktop-auth` | 浏览器 | 桌面授权 |
| 323 | `/client-auth/:requestId` | 浏览器 | 客户端登录确认 |
| 327 | `/miauth/:session` | 浏览器 | MiAuth 授权 |
| 336 | `/oauth/authorize` | 浏览器 | OAuth 授权 |
| 339 | `/tags/:tag` | 原生 | 话题时间线 |

## 内容、频道与扩展

| Web 行 | 路径 | 首次打开 | 内容及后续操作 |
| ---: | --- | --- | --- |
| 342 | `/pages/new` | 嵌入 | 新建页面 |
| 346 | `/pages/edit/:initPageId` | 嵌入 | 编辑页面 |
| 350 | `/pages` | 原生 | 页面 |
| 353 | `/play/:id/edit` | 嵌入 | 编辑 Play |
| 357 | `/play/new` | 嵌入 | 新建 Play |
| 361 | `/play/:id` | 原生 | 原生显示详情，执行交给嵌入页 |
| 364 | `/play` | 原生 | Play |
| 367 | `/gallery/:postId/edit` | 原生 | 编辑 |
| 371 | `/gallery/new` | 原生 | 发布相册 |
| 375 | `/gallery/:postId` | 原生 | 相册 |
| 378 | `/gallery` | 原生 | 相册 |
| 381 | `/channels/:channelId/edit` | 原生 | 编辑频道 |
| 385 | `/channels/new` | 原生 | 创建频道 |
| 389 | `/channels/:channelId` | 原生 | 频道 |
| 392 | `/channels` | 原生 | 频道 |
| 395 | `/custom-emojis-manager` | 原生 | 自定义表情符号 |
| 398 | `/avatar-decorations` | 原生 | 头像挂件 |
| 402 | `/registry/keys/:domain/:path(*)?` | 原生 | 注册表 |
| 405 | `/registry/value/:domain/:path(*)?` | 原生 | 注册表 |
| 408 | `/registry` | 原生 | 注册表 |
| 411 | `/install-extentions` | 原生 | 历史地址，按相同的安装入口处理 |
| 415 | `/install-extensions` | 原生 | 主题按原站校验安装，插件进入原站 |

## 管理工具

| Web 行 | 路径 | 首次打开 | 内容及后续操作 |
| ---: | --- | --- | --- |
| 419 | `/admin/user/:userId` | 原生 | 魔王资料，凭据与不可逆账户操作进入原站 |
| 422 | `/admin/file/:fileId` | 原生 | 文件详情，关联会话进入原站 |
| 425 | `/admin` | 原生 | 控制面板 |
| 428 | `/admin/overview` | 原生 | 管理面板 |
| 432 | `/admin/users` | 原生 | 魔王 |
| 436 | `/admin/emojis` | 原生 | 自定义表情符号 |
| 440 | `/admin/emojis2` | 原生 | 自定义表情，批量注册进入原站 |
| 444 | `/admin/avatar-decorations` | 原生 | 头像挂件 |
| 448 | `/admin/job-queue` | 原生 | 本地作业队列与图表 |
| 452 | `/admin/files` | 原生 | 文件 |
| 456 | `/admin/announcements` | 原生 | 公告 |
| 460 | `/admin/ads` | 原生 | 广告 |
| 464 | `/admin/roles/:id/edit` | 原生 | 编辑角色 |
| 468 | `/admin/roles/new` | 原生 | 创建角色 |
| 472 | `/admin/roles/:id` | 原生 | 角色 |
| 476 | `/admin/roles` | 原生 | 角色 |
| 480 | `/admin/database` | 原生 | 数据库 |
| 484 | `/admin/abuses` | 原生 | 举报与通知配置，心链审核证据进入原站 |
| 488 | `/admin/modlog` | 原生 | 管理日志 |
| 492 | `/admin/settings` | 原生 | 常规设置，原站完成服务器初始向导 |
| 496 | `/admin/branding` | 原生 | 品牌 |
| 500 | `/admin/moderation` | 原生 | 管理 |
| 504 | `/admin/verification-settings` | 原生 | 短信验证码 |
| 508 | `/admin/email-settings` | 原生 | 邮件服务器 |
| 512 | `/admin/object-storage` | 原生 | 对象存储 |
| 516 | `/admin/devices` | 原生 | 登录设备 |
| 520 | `/admin/security` | 原生 | 检测服务、邮箱验证、封禁域名和日志，验证码控件进入原站 |
| 524 | `/admin/external-services` | 原生 | 外部服务 |
| 528 | `/admin/performance` | 原生 | 性能 |
| 532 | `/admin/invites` | 原生 | 邀请 |
| 536 | `/admin/abuse-report-notification-recipient` | 原生 | 通知设置 |
| 540 | `/admin/system-webhook` | 原生 | SystemWebhook |

## 个人内容和订阅

| Web 行 | 路径 | 首次打开 | 内容及后续操作 |
| ---: | --- | --- | --- |
| 548 | `/my/notifications` | 原生 | 通知 |
| 552 | `/my/favorites` | 原生 | 收藏 |
| 556 | `/my/achievements` | 原生 | 成就 |
| 560 | `/my/drive/folder/:folder` | 原生 | 网盘 |
| 564 | `/my/drive` | 原生 | 网盘 |
| 568 | `/my/drive/file/:fileId` | 原生 | 文件信息 |
| 572 | `/my/follow-requests` | 原生 | 关注请求 |
| 576 | `/my/lists/:listId` | 原生 | 管理列表 |
| 580 | `/my/lists` | 原生 | 列表 |
| 584 | `/my/clips` | 原生 | 便签 |
| 588 | `/my/antennas/create` | 原生 | 创建天线 |
| 592 | `/my/antennas/:antennaId` | 原生 | 管理天线 |
| 596 | `/my/antennas` | 原生 | 天线 |
| 600 | `/timeline/list/:listId` | 原生 | 列表 |
| 604 | `/timeline/antenna/:antennaId` | 原生 | 天线 |

## 互动页面与工具

| Web 行 | 路径 | 首次打开 | 内容及后续操作 |
| ---: | --- | --- | --- |
| 608 | `/clicker` | 嵌入 | 点击器 |
| 612 | `/games` | 原生 | Misskey Games |
| 616 | `/bubble-game` | 嵌入 | 泡泡游戏 |
| 620 | `/reversi` | 嵌入 | Reversi |
| 624 | `/reversi/g/:gameId` | 嵌入 | Reversi 对局 |
| 628 | `/qr` | 原生 | 原生绘码，扫描时使用嵌入页 |
| 632 | `/debug` | 浏览器 | 调试页 |
| 637 | `/redirect-test` | 浏览器 | 重定向测试 |
