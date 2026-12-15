# 个人主页、搜索、话题与发现

## 接口与页面生命周期

[Discovery.tsx](../../../phoenix/src/features/Discovery.tsx) 导出 `discoveryTitle(path)` 和 `Discovery({ app, path })`。前者识别原生路由，未命中返回 `undefined`。主工作区提供页头、返回和由路径控制的挂载，页面占用剩余中栏。站内跳转统一走 `app.openPage`，帖子操作沿用 [NoteCard](../../../phoenix/src/features/NoteCard.tsx)、[RichText](../../../phoenix/src/ui/RichText.tsx) 与详情页。结果和置顶操作的控件前缀分别是 `discovery-`、`pinned-`。

[discovery.ts](../../../phoenix/src/camp/discovery.ts) 的 `createDiscovery(call)` 使用已登录客户端的 `/api/client/` 请求和当前会话。页面通过 `app.discovery()` 取得 `profile`、`byId`、`changeFollow`、`page`。资料保留自我介绍、字段、头像、角色、关系和可见性等展示数据，剔除完整本人详情里的私有设置。页面未自行持久化账号、查询词或帖子。

| 原生路由 | 交互与服务端数据 |
| --- | --- |
| `/@用户名` | `users/show` 返回资料、置顶、角色和关系。横幅与头像在中栏可用宽度 500 以下改成上下居中。本人隐藏关注按钮，关注申请、关注、取关和撤销分别依据服务器状态展示。 |
| `/@用户名/notes` | 热门用 `users/featured-notes`。帖子、全部、附件用 `users/notes`。默认全部包含回复、转发与频道，附件筛选设 `withFiles`。 |
| `/@用户名/following`、`/@用户名/followers` | `users/following`、`users/followers`。依本人、管理权限、关注关系和列表公开范围检查入口及直接访问。 |
| `/search` | 回车或按钮提交。支持 Web 的 `q`、`type`、`username` 和 `userId`。可按作者、本人、起止日期或本地时分筛选。`notes/search` 传 `host: "."`，`users/search` 传 `origin: "local"`。以 @ 或 # 开头可选择直接打开相应页面。 |
| `/tags/话题` | `notes/search-by-tag` 接收解码后且无井号的标签。底部「发布至该话题」打开现有编辑器，合并并去重普通草稿的话题，不自动提交，不改写已有回复目标。 |
| `/explore`、`/explore/featured` | 热门帖子与投票分别取 `notes/featured` 和 `notes/polls/recommendation`，推荐投票排除频道。 |
| `/explore/users` | `pinned-users` 和本地 `users`，可切换置顶、热门、最近投稿和新加入。 |
| `/explore/roles` | `roles/list` 筛选手动分配角色后按展示顺序排列，选中后从 `roles/users` 加载成员。 |
| `/explore/topics` | `hashtags/trend` 展示话题和参与人数，点击进入对应话题。 |

关注只在用户点击后发送 `following/create`。取关、撤销待批准申请使用共享确认框，确认后调用 `following/delete` 或 `following/requests/cancel`。写入后根据用户 ID 重读 `users/show`。回读失败保留刷新入口，避免重复提交。以上操作全部经测试网络替身验证时不会改变真实站点的关注关系。

搜索遵循登录资料 `policies.canSearchNotes` 与 `policies.canSearchUsers`，对照 Web 的 `utility/check-permissions.ts`、`pages/search.vue` 及 `locales/zh-CN.yml`。任一权限显式为 false 时，空搜索默认进入允许的分类，并隐藏对应禁用入口。无搜帖权限时隐藏个人主页的搜帖按钮，无用户检索权限时隐藏作者挑选器。两项禁用时显示「帖子检索不可用」「魔王检索不可用」。包含关键词、作者或日期的站内链接保留原条件，禁用时不向另一分类重放请求。若用户明确选择另一类搜索，以空输入框开始。服务端返回 `UNAVAILABLE` 时也使用相应类别文案。

## 资源与交互边界

- 每批请求 10 条。帖子、话题、成员与关系列表按返回记录的最后一个 ID 翻页。用户搜索、用户目录、推荐投票按原始服务端条数推进偏移量。成员和关系记录的游标与成员账号 ID 分开处理。
- NSH `List` 动态测高，按业务 ID 去重，滚动下方自动请求或手动加载。结果窗口最多 120 行，淘汰较早批次后在窗口顶端提供「回到首批结果」。可见区前后各保留三行媒体，打开详情或发帖时暂停自动翻页。置顶帖取服务器资料中的独立列表。加载失败后保留已获得的内容和原游标。
- 切换筛选、路径或卸载后，旧请求返回时检查请求序号。网络请求本身沿用客户端超时与会话取消。页面订阅 `app.watchNotes` 更新结果和置顶帖里的主动回应和投票，卸载释放订阅。
- 参照同一营地 Web 仓库的 `packages/frontend/src/router.definition.ts`、`pages/user/{home,index.timeline,notes}.vue`、`components/MkFollowButton.vue`、`utility/isFfVisibleForMe.ts`、`pages/search.{note,user}.vue`、`pages/tag.vue`、`pages/explore.{featured,users,roles}.vue` 及 `packages/backend/src/server/api/endpoints/` 中对应的请求定义。本轮范围为已登录站内浏览。支持私有备注编辑和按权限显示的个人管理操作，范围限营地用户。

## 测试与证据

[Discovery.test.ts](../../../phoenix/src/features/Discovery.test.ts) 由主 Agent 在集成工作区运行。包含路由与隐私、两种翻页方式、失败重试与详情、确认取关、本人主页与附件、话题草稿、待批准申请撤销、作者和日期筛选。界面用例启动 `App.tsx` 并使用 [登录和网络夹具](../../../phoenix/tests/fixtures.ts)，请求目标和参数可逐项断言。平台参数走 NSH headless。系统窗口截图与真实账号网络结果分开记录。

2026-12-15，前一轮[应用回归](../../../benchmarks/archive/2026-12-14/client/navigation/app.xml) 记录本模块 16/16 通过，包括下列目录场景和三组搜索权限回归。覆盖帖子检索禁用及直接链接、仅可检索帖子、双禁用。在[本机站点](../../../benchmarks/archive/2026-12-14/client/navigation/site.json) 上，测试账号有用户搜索权限，帖子搜索已关闭。Windows 原生窗口检索第二位测试用户，进入其个人主页并核对刚发布的测试帖。

## 相册、页面与 Play

「更多」里的三个入口与个人主页的作品入口使用同一套目录和翻页逻辑。目录卡片只保留标题、摘要、作者、计数、封面等展示字段。服务端返回的脚本、子块和全量附件不在目录窗口中保留。作者目录按本地用户名查到 ID 后发起查询，喜欢列表用喜欢记录 ID 作为下一页游标。

| 目录和详情 | 对应服务端接口 |
| --- | --- |
| `/gallery`、`/gallery/:id` | 最新 `gallery/posts`、热门 `gallery/featured`、我的 `i/gallery/posts`、喜欢 `i/gallery/likes`。详情和喜欢操作用 `gallery/posts/show`、`gallery/posts/like`、`gallery/posts/unlike`，字段为 `postId`。 |
| `/pages`、`/@username/pages/:name` | `pages/featured` 返回一次性目录。`i/pages`、`i/page-likes` 分页。详情以 `username` 和 `name` 请求 `pages/show`，包含多段页面路径。点击喜欢或确认取消用 `pages/like`、`pages/unlike` 的 `pageId`。 |
| `/play`、`/play/:id` | `flash/featured` 采用 offset，其余目录 `flash/search`、`flash/my`、`flash/my-likes` 按 ID 翻页。查询字段分别为 `query` 和 `search`。详情与喜欢使用 `flash/show`、`flash/like`、`flash/unlike` 的 `flashId`。 |
| `/@username/gallery`、`/@username/pages`、`/@username/flashs` | 按 `userId` 请求 `users/gallery/posts`、`users/pages`、`users/flashs`。 |

相册的作品和单个附件任一标记为敏感时，目录遮住封面。详情通过 [Media](../../../phoenix/src/features/Media.tsx) 先显示遮罩，由用户主动显示后打开现有 [图片预览](../../../phoenix/src/features/MediaViewer.tsx)。喜欢操作等服务端成功响应后再更新计数，取消需要确认。

阅读器先检查整页，再挂载任何正文。只支持 `text`、`section`、`image`、`note`，与 Web 的 `components/page/page.block.vue` 对应。图片按 `attachedFiles` 引用解析，帖子由 `notes/show` 加载并复用 NoteCard。章节上限对齐后端 `const.ts` 的 6 层、1,024 块。检测到非空脚本、变量、未知或交互块、未解析图片时，整个正文转为原站阅读入口，避免先请求部分嵌入帖子。Play 原生展示摘要与喜欢。用户选择运行、动态阅读或编辑脚本后，`app.openWeb` 打开受限站内 WebView，宿主没有可用引擎时走系统浏览器。路径包括 `/play/:id`、`/play/new`、`/play/:id/edit`、`/@username/pages/:name`、`/pages/new`、`/pages/edit/:id`。

目录测试覆盖列表白名单、喜欢记录游标、投稿接口、图库敏感遮罩和原生预览、确认取消、作者路由、嵌套静态页、含脚本与动态内容的整体回退、Play 搜索和运行入口。端点据本地 Web 的 `pages/gallery/{index,post}.vue`、`pages/{pages,page}.vue`、`pages/flash/{flash-index,flash}.vue` 和后端对应的实体打包服务核对。

## 2026-12-15 · 对齐 Web 操作反馈

对照营地 Web 的 `packages/frontend/src` 与 `locales/zh-CN.yml`，本轮改动集中在 [Discovery.tsx](../../../phoenix/src/features/Discovery.tsx) 和 [Discovery.test.ts](../../../phoenix/src/features/Discovery.test.ts)。

- `components/MkFollowButton.vue` 以昵称或用户名显示取消关注、撤销申请的确认问题。主动关注直接提交。请求后按回读结果更新按钮，回读失败显示实际错误，点击重试只读状态。去掉额外的「已提交」文案。
- `pages/search.note.vue`、`pages/search.user.vue` 在提交单个 @账号 或 #话题时确认跳转，取消后继续原查询。去掉输入时额外出现的直达按钮。选中作者直接显示账号。日期字段仍需校验，错误沿用 `invalidValue`。
- `components/MkPagination.vue`、`components/MkNotesTimeline.vue`、`components/MkUserList.vue` 和 `components/global/MkResult.vue` 决定空态、加载与翻页文案。空列表按内容显示「没有帖子」「无魔王」或「无」，加载仅显示动画，底部操作使用「查看更多」。
- `pages/gallery/post.vue`、`pages/page.vue`、`pages/flash/flash.vue` 都在取消喜欢前确认，喜欢和取消均调用 `os.apiWithDialog`，对应 Phoenix 的 `app.withDialog`。Play 和需原站阅读的页面保留一处「Play」或「查看页面」按钮，移除额外说明框及重复跳转入口。脚本仍由原站运行。
- 本轮新增搜索确认和取消回归，扩充昵称、空态、原站单入口断言。主流程[合并回归](../../../benchmarks/archive/2026-12-14/client/web-feedback/app.xml)中 17/17 通过。

## 2026-12-15 · 个人页、活动、成就和相册编辑

依据本机 Web 的 `router.definition.ts`、`pages/user/`、`pages/explore*.vue`、`pages/search.{note,user}.vue`、`components/MkAchievements.vue`、`utility/{achievements,get-user-menu}.ts` 和 `pages/gallery/{index,edit.root,post}.vue`。桌面端通过 `app.discovery()` 读取、写入，所有接口使用现有登录客户端。

| 页面与组件 | 已接行为 |
| --- | --- |
| [Discovery.tsx](../../../phoenix/src/features/Discovery.tsx) | 支持 `/explore#featured`、`#users`、`#roles`。本地搜索保留魔王筛选与时间范围，魔王搜索确认标签后转 `/user-tags/:tag`，由 `hashtags/users` 按关注者数取 30 人。 |
| [DiscoveryProfile.tsx](../../../phoenix/src/features/DiscoveryProfile.tsx) | `/@name` 与 `/home` 共用概览。按 Web 顺序显示帖子、文件、活动、成就、回应、便签、列表、页面、Play、相册、Raw。关注者和关注中各取 20 条，使用关系 ID。文件按 15 篇帖子分页，敏感内容先遮挡，点击缩略图进入帖子。回应使用 `users/reactions` 的记录游标并检查可见性。便签和公开列表进入 `/clips/:id`、`/list/:id`。Raw 输出经筛选的公开字段，并提供 ID 复制。 |
| 主页操作菜单 | 复制魔王昵称、链接、RSS，作者搜索、资料编辑、备注、列表切换、用户天线、回复与通知设置、指定对象发帖、心链、定时隐藏、隐藏转帖、屏蔽、移除关注者和举报。指定对象用 `app.showSpecified(user)` 打开发帖框。屏蔽和移除关注者确认后回读资料及当前账号。自己可打开个人二维码。用户时间线和话题菜单支持嵌入代码。管理及角色入口由当前账户权限决定，角色只列手动类型，提交前可选期限或取消。插件菜单及联系验证弹窗使用原站流程。 |
| [DiscoveryStats.tsx](../../../phoenix/src/features/DiscoveryStats.tsx) | `/@name/activity` 有 Heatmap、Notes、Following、PV 四个可折叠图。首两图共享按宽度选取 70、175 或 350 天的 `charts/user/notes`，分类图取最近 50 天，另两图各 30 天。原生绘制并支持指针和键盘查看每日值。 |
| [achievements.ts](../../../phoenix/src/features/achievements.ts) | 按站点顺序、简中标题和徽章数据列出 78 项。图标从当前站的 `/fluent-emoji/` 取。个人页成就仅列已得项，其他账号的解锁条件隐藏。`/my/achievements` 另列未解锁项，可触发隐藏卡片，自己的成就页连续可见三分钟走 `i/claim-achievement`。后台和离页清除计时，金色和铂金光效按可见性、遮挡和减少动画停用。 |
| [DiscoveryGallery.tsx](../../../phoenix/src/features/DiscoveryGallery.tsx) | `/gallery` 显示独立的最新发布与热门投稿。支持 `/gallery/new`、`/gallery/:id/edit`，本地图片上传、网盘文件夹翻页和多选、移除附件、敏感标记、保存、删除确认。编辑回读原始附件敏感标记，防止作品标记覆盖附件状态。创建及更新后进入对应作品，删除后回到相册。 |

验证入口为 [Discovery.test.ts](../../../phoenix/src/features/Discovery.test.ts)。主流程使用真实 NSH 应用和隔离的接口响应，覆盖 Web 参数、隐私过滤、指定发帖、活动图折叠、敏感缩略图、相册创建与修改、取消及确认删除。登录站点的真实写操作和三分钟解锁未执行。

2026-12-15 主流程定向运行 `src/features/Discovery.test.ts`，24 项全部通过，耗时 47.1 秒。工作区日志为 `artifacts/phoenix/logs/pages-discovery3.log` 和同名 XML。宿主报告有 WebView 时，两条动态内容用例确认出现 `web-page`，外部浏览器打开记录保持不变。

## 个人主页与话题

个人菜单按本人、其他账号及管理权限显示二维码、备注、手动角色和管理操作。话题页在发帖框关闭后更新，保留原搜索入口。使用隔离账号核对[个人资料](../../../benchmarks/archive/2026-12-14/client/pages/profile.xml)、[手动角色](../../../benchmarks/archive/2026-12-14/client/pages/role-assignment.xml)与[话题](../../../benchmarks/archive/2026-12-14/client/pages/tag.xml)。[Windows 窗口记录](../../../benchmarks/archive/2026-12-14/client/pages/profile-windows.xml)覆盖资料菜单、嵌入代码预览和注册表，预览按[嵌入策略](../ADR-0002.md)随弹窗移除。
