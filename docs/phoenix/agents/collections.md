# Phoenix 原生集合与动态页

## 接口与接线

[collections.ts](../../../phoenix/src/camp/collections.ts) 导出的 `createCollections(call)` 返回 `CollectionsApi`。传入 [camp/index.ts](../../../phoenix/src/camp/index.ts) 的设备会话请求函数，统一处理登录、请求取消与版本不兼容。所有操作复用当前站点和设备会话。读取收藏及对话静音状态使用 `noteState(noteId)`，更新使用 `setFavorite(noteId, on)`、`setThreadMuted(noteId, on)`、`setClipNote(clipId, noteId, on)`。已对照旅人营地 Web 工作树的 `packages/backend/src/server/api/endpoint-list.ts` 和 `packages/misskey-js/src/autogen/endpoint.ts`，这组 55 个端点在两处均已登记。

[Collections.tsx](../../../phoenix/src/features/Collections.tsx) 导出 `collectionsTitle(path)` 与 `Collections({ app, path })`。[Browse.tsx](../../../phoenix/src/features/Browse.tsx) 以整条路径为键挂载页面，[控制器](../../../phoenix/src/app/controller.ts) 维护导航历史、账户及请求上下文。站内链接和用户名经 `app.openPage` 分发，帖子使用共享 [NoteCard](../../../phoenix/src/features/NoteCard.tsx) 和详情。频道发帖调用 `app.showChannelComposer({ id, name })`，草稿、发送、权限及附件沿用发帖窗口。

| 原生入口 | 内容与交互 |
| --- | --- |
| `/channels` | 热门、收藏、关注、自己的频道和名称/说明搜索。创建入口要求 `policies.canCreateChannel`。 |
| `/channels/:id` | 默认进入 `channels/timeline`。支持概览与置顶、频道内热门与搜索、关注、收藏、静音时限、解除静音和发帖。敏感频道显示标记，归档频道隐藏发帖。 |
| `/my/lists`、`/timeline/list/:id` | 列表与 `notes/user-list-timeline`。管理页支持改名、公开性、本地用户查找、成员增减和是否显示回复。 |
| `/list/:id` | 公开列表。以 `forPublic: true` 请求列表，按服务端给出的成员 ID 顺序加载头像与资料。可喜欢、取消喜欢或命名导入自己的副本。 |
| `/my/antennas`、`/timeline/antenna/:id` | 天线与 `antennas/notes`。编辑来源、指定名单、排除名单、用户列表、关键词组合、排除关键词和过滤条件。同一行空格分隔的词需同时匹配，多行任选一组。 |
| `/my/clips`、`/clips/:id` | 自己的便签及收藏的便签，`clips/notes` 按便签读取与搜索。可收藏便签、打开作者主页、复制公开便签链接。自己的便签可编辑、直接移出帖子、确认删除便签。 |
| `/my/clips?noteId=:id`、`/my/clips/create?noteId=:id` | 帖子更多菜单打开选择器。手动选择现有便签或新建并加入，成功后回原页面。遇到 `ALREADY_CLIPPED` 展示明确的保留和移除选择。新建成功而添加失败时保留新便签 ID，重试只调用 `clips/add-note`。 |
| `/my/favorites` | `i/favorites` 保留收藏记录 ID 翻页。显示、详情与取消收藏使用帖子 ID。 |
| `/announcements`、`/announcements/:id` | 当前与历史公告、原生 MFM、配图、详情。手动标记已读，尊重 `silence`、`isRead` 和 `needConfirmationToRead`。 |
| `/my/follow-requests` | 锁定账号默认显示收到的请求，其他账号默认显示发出的请求。对本地账号接受、确认拒绝或确认撤回。收到的目标取 `follower.id`，发出的目标取 `followee.id`。 |

频道编辑路径为 `/channels/new` 和 `/channels/:id/edit`。列表、天线和便签使用各自 `/my/` 路径加 `/create` 或 `/:id`。表单仅在点击提交后调用创建或更新端点。服务端根据用户主动查看天线的 `antennas/notes` 请求更新天线的活跃状态。

频道内的帖子检索使用 `notes/search`。账号显式设置 `canSearchNotes=false` 时，搜索页显示权限说明并跳过请求，普通时间线、概览与热门继续使用。列表管理同样检查 `canSearchUsers=false`，保留已有成员与回复开关，隐藏搜索框并拦截 `users/search-by-username-and-host`。目录的 `channels/search` 和便签的 `clips/notes` 使用各自接口。

## 窗口与回收

- 每页 20 条，按 [window.ts](../../../phoenix/src/app/window.ts) 的 `WINDOWS.timeline` 保留最多 200 条帖子，目录、公告、成员和关注请求使用 `WINDOWS.notifications` 的 120 条。天线编辑的列表选择器只保留一页。向下翻页使用尾部 `untilId`，向上翻页使用头部 `sinceId`。按记录 ID 去重，裁掉的边缘可往返读取。
- `channels/featured`、`channels/my-favorites`、`users/lists/list`、`antennas/list` 和 `clips/my-favorites` 根据服务端顺序在本地截取游标附近的记录。服务端每次会返回完整数组，窗口限制约束保留量，网络响应与解析瞬时占用仍由实际响应大小决定。
- 频道与帖子数据独立加载。切换分组、搜索或卸载后，旧请求凭序号失效。会话切换由公共网络层取消，单页切换时在途请求可正常完成，旧结果会被忽略。用户可在错误条中重试失败的方向。
- 原生 `List` 维护可见锚点。媒体按可见范围前后各 4 行预热，详情覆盖时继承外层 `MediaActive`，停止不可见列表的翻页和媒体租约。通过 `app.watchNotes` 传播帖子状态更新，卸载即解除订阅。页面自身没有常驻缓存与轮询。
- 频道时间线、列表和天线进入时通过 `app.watchFeed(kind, id, receive)` 加入 [stream.ts](../../../phoenix/src/camp/stream.ts) 的共享 WebSocket。频道概览、热门、搜索、便签与收藏均不订阅。退出时间线标签或卸载即解除订阅，迟到的回调会被忽略。帖子详情覆盖期间保留原页面的轻量计数，返回时阅读位置不变。
- 列表停在顶部且页面可见时，实时帖子直接入列。阅读中最多保留 `WINDOWS.pending` 个不重复 ID，当前为 80。重复事件和已显示的帖子不进入队列，翻页读到同一 ID 时从队列移除。超过上限后等待刷新。频道、列表与天线共用 [NewNotes](../../../phoenix/src/features/StreamingTimeline.tsx) 的“新帖子”按钮，点击按钮或回到顶部会清空队列，按服务端权限与排序重取首页。
- `MkChannelPreview.vue` 的未读标记读取关注和收藏的频道。按账号与站点在 NSH Storage 中保留最近 200 个频道的 ID 和进入时间。列表预览仅读取前 10 位成员的头像，离开媒体预热范围即释放。

## 集合管理

- [频道设置](../../../phoenix/src/features/CollectionsManage.tsx) 对照 `pages/channel-editor.vue`。作者和版主可编辑颜色、说明、敏感标记、转发权限与横幅。选择本机图片通过网盘上传接口完成，选择已有网盘文件复用单选 [DrivePicker](../../../phoenix/src/features/ComposerDialogs.tsx)，与发帖窗口的附件列表隔离。置顶接受帖子 ID 或链接，以 `notes/show` 确认帖子后加入列表。可拖动排序或用上下按钮调整。保存才提交 `pinnedNoteIds`，上限按后端 `MAX_CHANNEL_PINNED_NOTES` 的 50 条。归档需单独确认并更新 `isArchived`。
- 本次核对的 Web 后端 `packages/backend/src/server/api/endpoints/channels/update.ts` 在请求带 `bannerId: null` 时把变量置空，写入数据库的条件仅在找到新文件时成立。复现方式为在已有横幅的频道中点删除横幅、保存，再看更新响应中的 `bannerId`。桌面端以实际返回值校准预览。编辑他人的频道且未换横幅时省略该参数，避免提交不属于当前版主的文件。
- `pages/my-lists/list.vue`、`pages/clip.vue` 与 `components/MkAntennaEditor.vue` 中整个集合的删除都需确认。公开便签的作者可生成带主题、边框、标题和最大高度设置的嵌入代码。剩余容量使用账号的 `noteEachClipsLimit`。公开列表使用 `users/lists/favorite`、`unfavorite` 和 `create-from-public`。
- 天线编辑器提供 Web 正在展示的所有帖子、指定魔王及排除魔王来源。历史来源为列表或关注时可继续维护。按行拆分关键词组及排除词组。时间线提供天线切换与新建入口。菜单“从此天线中删除”确认后仅调用 `antennas/remove-note`，保留原始帖子。

## 验证

[Collections.test.ts](../../../phoenix/src/features/Collections.test.ts) 通过 `nsh/test` 打开 [App.tsx](../../../phoenix/App.tsx)，复用 [fixtures.ts](../../../phoenix/tests/fixtures.ts) 的本地设备授权与 API 响应，覆盖 900 和 1440 窗口、导航、帖子详情与返回、端点参数、失败重试、显式确认、发帖、静音、敏感内容、归档状态、剪藏重试和重复剪藏确认。在准备好 NSH 0.9.0 宿主的 `phoenix/` 下执行 `nsh test src/features/Collections.test.ts -j 1`。测试流量由本地网络夹具接收，线上账号与实际站点不发生写入。

前一轮 Windows [应用回归](../../../benchmarks/archive/2026-12-14/client/navigation/app.xml) 中 Collections 16/16 通过，包括搜索双禁用、三类订阅去重、上限、回包碰撞、释放和迟到事件。[本机站点](../../../benchmarks/archive/2026-12-14/client/navigation/site.json) 复验了两个测试账号之间的频道订阅。收到新帖时，当前阅读位置保持不变。点击新帖后，查看频道动态，再切到概览。首页与频道提示相对列表的水平偏差均为 0，距离各自列表顶部 10 逻辑像素。

原生实窗复验可在测试站打开频道、列表或天线，按服务端收到的 `connect` 消息选取对应 `body.id`。先滚离列表顶部，再向该订阅连续发送相同新帖两次，频道帖须携带匹配的 `channelId`。预期只出现一个 `collection-new-notes`，文案为“新帖子”，水平中心与 `collection-rows` 对齐，距顶部 10 逻辑像素。当前帖保持原位。让首屏接口包含新帖后点击提示，检查首屏刷新和按钮收起。切至频道概览或返回目录时应收到对应的 `disconnect`。

## Web 交互对齐

以旅人营地 Web 的 `packages/frontend/src` 与 `locales/zh-CN.yml` 为依据。当前集合页面采用以下行为。

- `utility/get-note-menu.ts` 的 `toggleFavorite` 与 `unclip` 在帖子菜单中直接执行。收藏页通过 `NoteCard.onUnfavorite` 移除本地行，便签通过 `NoteCard.unclip` 发送一次移除请求。重复剪藏触发 `ALREADY_CLIPPED` 时按 Web 弹窗询问是否移除。新建、添加、移除成功后不额外展示操作文字。
- `pages/channel.vue`、`pages/clip.vue` 取消收藏整个频道或便签时保留确认。频道预览和概览沿用 `components/MkChannelPreview.vue` 与频道页的敏感标记，直接显示介绍和置顶帖子。帖子内敏感附件继续由共享媒体组件管理。
- `pages/my-lists/list.vue` 的成员删除使用 × 展开删除菜单。按照 `pages/follow-requests.vue` 直接允许关注，拒绝与取消申请需要确认。`pages/announcements.vue` 和 `pages/announcement.vue` 仅在 `needConfirmationToRead` 时确认，已读后隐藏“好”按钮。
- Web 的 `os.apiWithDialog` 和 `os.promiseDialog` 对应 `app.withDialog`。频道关注、公告已读、成员删除和回复开关直接请求。复制链接按 `utility/copy-to-clipboard.ts` 保留“已复制到剪贴板”，失败继续显示错误。

本轮 [Collections.test.ts](../../../phoenix/src/features/Collections.test.ts) 更新为 17 例，包含帖子菜单直接取消收藏与移除、频道取消收藏的取消与确认、成员删除菜单和公告已读。主流程[合并回归](../../../benchmarks/archive/2026-12-14/client/web-feedback/app.xml)中 17/17 通过。

管理功能扩展后，主流程 NSH 应用回归 21/21 通过。新增四例覆盖频道选择网盘横幅、置顶顺序调整及归档确认，公开列表喜欢并导入副本，切换天线后只移除当前匹配帖子，删除列表的取消与确认。测试使用模拟端点，未在站点执行真实归档或删除。公开便签嵌入预览、未读标记和头像预加载需要后续实窗验收。
