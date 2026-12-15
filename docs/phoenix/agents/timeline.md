# 时间线筛选与顶部发帖框

Web 依据为 `packages/frontend/src/pages/timeline.vue`、`components/MkStreamingNotesTimeline.vue`、`composables/use-note.ts`、`components/MkPostForm.vue`。服务端的 `endpoints/notes/local-timeline.ts` 拒绝同时传入 `withReplies: true` 和 `withFiles: true`。

## 请求与生命周期

- [Reading.tsx](../../../phoenix/src/features/Reading.tsx) 和 [TimelineFilter.tsx](../../../phoenix/src/features/TimelineFilter.tsx) 保留 Web 顶栏的首页、关注、列表、天线、收藏频道、刷新与选项。首页调用 `notes/local-timeline`，关注调用 `notes/timeline`。按站点和账号保存上次打开的时间线、筛选条件和顶部发帖框开关。未获首页权限的账号启动后进入关注。
- [camp/stream.ts](../../../phoenix/src/camp/stream.ts) 导出的 `timelineParams` 统一生成 [HTTP](../../../phoenix/src/camp/index.ts) 首屏、向前与向后翻页、重连追赶以及 WebSocket 主订阅的请求参数。首页可选显示对他人的回复或仅限媒体。关注单独允许仅限媒体，返回首页时保留先前的回复选择。控制器重建会话订阅时保留列表、天线、频道、角色和小组件独立订阅。
- [app/reading.ts](../../../phoenix/src/app/reading.ts) 在过滤条件变化后撤销旧分页结果，清空主列表和待插入窗口，按新条件拉取。敏感媒体显示由 [NoteCard.tsx](../../../phoenix/src/features/NoteCard.tsx) 局部处理。关闭后先显示作者与敏感文件说明，展开单条帖子仍保留图片遮罩。
- 选择菜单调用 `users/lists/list`、`antennas/list` 或 `channels/my-favorites`，从整个目录提取 ID、名称和未读标记，使用虚拟列表。选中后进入 `/timeline/list/:id`、`/timeline/antenna/:id` 或 `/channels/:id`。关闭即卸载，已发请求完成后丢弃失效结果。新建分别进入 `/my/lists`、`/my/antennas` 和 `/channels/new`。频道未读判断与 [Collections](../../../phoenix/src/features/Collections.tsx) 共用本机阅读时间。
- 顶部发帖框与普通弹窗共用 [Composer](../../../phoenix/src/features/Composer.tsx)，挂载于主列表头部，进入弹窗时卸载。它沿用 [草稿](../../../phoenix/src/app/composer.ts) 的账号、频道、回复、引用和指定对象分区。发送后保留主页面与工具栏，自动重设正文和允许的默认可见性。固定模式不抢焦点，编辑器内的发送快捷键及子面板 Escape 独立生效。

## 验收

[TimelineFilter.test.ts](../../../phoenix/src/features/TimelineFilter.test.ts) 由 NSH 使用完整 App、模拟账号和本地请求夹具验证。`artifacts/phoenix/logs/pages-tl-layout.log` 记录 4/4 通过，覆盖从首页切换到关注时的参数、敏感帖展开、列表直达、回复与普通草稿往返、固定框发送及两条时间线各自的媒体筛选。发帖逻辑 10/10、编辑器交互 14/14 通过。测试在 headless 宿主执行，真实站点推送与远程草稿持久化需在线账号验证。

[工作区](../../../phoenix/src/features/CampView.tsx) 明确按列排列标题与正文。900 像素宽用例检查从列表弹出菜单直达时间线后管理按钮的顶边在标题栏下方，并实际点击进入编辑页。`pages-collection-layout.log` 中新建列表与成员回复设置通过，`pages-rename-layout.log` 中 1440 至 900 宽度切换后点击转帖提示下方卡片通过。
