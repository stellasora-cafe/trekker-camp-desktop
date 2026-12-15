# Phoenix 网盘与心链

[页面](../../../phoenix/src/features/Rooms.tsx) 由 Browse 按路径挂载。[协议](../../../phoenix/src/camp/rooms.ts) 通过已登录的 CampClient 访问 `/api/client/`，沿用站点、桌面会话、网络超时和撤销处理。正式版与 Web 仓库不参与构建。

## 网盘

- `nav-drive` 进入 `/my/drive`。参照 Web 的 `components/MkDrive.vue`，根目录传 `folderId: null`，子目录传实际文件夹 ID。面包屑、上一级和网盘根目录均可返回。文件夹和文件独立调用 `drive/folders` 与 `drive/files`，每页显示 30 项，多读一项判断下一页。仅保留当前页及历史游标，切目录立即丢弃旧页，迟到的响应不覆盖新目录。
- 文件网格按实际内容宽度换列。`FileTile` 沿用时间线的缩略图、敏感遮罩、图片预览与键盘关闭。非图片交给系统浏览器。多选时敏感文件保持遮罩。当前目录可跨页选择或全选本页，退出多选或切目录后清空。按 `drive/files/move-bulk` 约束最多选择 100 个文件，单选时可重命名。文件名按服务端 `DriveFileEntityService.validateFileName` 校验。
- 菜单可新建文件夹、重命名或移动当前文件夹。移动时通过独立的目录选择器逐级定位，禁选源文件夹及其子目录，选定原位置时禁用确认。点击“OK”提交移动，取消保留原选择。目标目录归属和循环嵌套由站点再次校验。
- 原生选择器按角色 `maxFileSizeMb` 限制单个文件，缺省采用 `RoleService` 默认 30 MiB。单批最多 8 个，按 512 MiB 总读取预算收紧批量上限。每个文件提交前再次核对站点、账号、页面和目录，串行发送 `drive/files/create` multipart，在文件前传非根目录的 `folderId`。超限或不支持的文件会跳过，其他错误停止队列并提示。取消选择不请求上传，上传成功后刷新当前目录。
- 目录、预览和翻页分别使用 `drive-folder-{id}`、`drive-media-{id}`、`drive-up`、`drive-root`、`drive-files-next` 与 `drive-folders-next`。编辑入口有 `drive-select`、`drive-mark-{id}`、`drive-page-all`、`drive-move`、`drive-rename`、`drive-menu` 和 `drive-upload`。对话框使用 `drive-target-{id}`、`drive-name`、`drive-ok` 和 `drive-cancel`。

## 心链

- `nav-chat` 进入 `/chat`。按 Web 的 `components/MkChatHistories.vue` 区分私信、群聊和私信请求。私信与群聊首页各 10 条，合并后按末条消息 ID 倒序显示。请求每页 20 条。服务端 `core/ChatService.ts` 的 `roomHistory` 逐条查询且忽略 `untilId`，主列表遵循 Web 只取最近 10 个群聊。私信、请求与会话历史均有游标翻页。
- 现有会话入口为 `/chat/user/{id}`、`/chat/room/{id}`。各自请求用户或房间资料与 `chat/messages/user-timeline` 或 `room-timeline`。每页 20 条，从旧到新呈现。先记原始游标，再隐藏加密控制帧和撤回记录，整页都隐藏时仍能向前翻。账号变更、退出或切站后丢弃原页面和迟到的结果。
- 主连接的 `newChatMessage`、`chatHistoryChanged`、重连和唤回经 `app.roomsRevision()` 合并刷新。阅读旧页或向上滚动时保留位置，显示“查看最新消息”。没有常驻轮询。仅经过房间专用流的删除、表情变化依赖刷新或下一次补取。
- 气泡参照 `pages/chat/XMessage.vue` 和 `components/MkFukidashi.vue`。明文使用共享 MFM 渲染器，自己发出的消息靠右，宽度不超过 450 时隐藏己方头像。消息入场沿用 `room.vue` 的 200 毫秒、向上 80 像素和 `cubic-bezier(0,.5,.5,1)`，采用系统减少动态效果设置。
- 发消息仅限可写账号进入协议明确为 0 的群聊。Enter 换行，可点击“发送”或在输入框聚焦时按 Ctrl+Enter，macOS 使用 ⌘+Enter。输入法组合中、离线或超长时禁用。按 `core/heartlink/room-at-rest.ts` 的 4096 字符存储限制，扣除前缀、编码开销、12 字节 IV 与 16 字节标签后，正文最多 3036 个 UTF-8 字节。超长时保留可编辑内容并显示提示。
- 发送前再次读取 `chat/rooms/show` 并确认页面和账号仍有效，才提交 `chat/messages/create-to-room` 的 `toRoomId` 与 `text`。服务端同时检查房间协议及入群资格。服务端确认成功才清空，请求失败则保留文字并显示对应错误。未发送文字仅在当前会话页面内存中保留，发帖浮层可覆盖后返回，离开会话即释放。
- 关键定位点为 `chat-room-{id}`、`chat-user-{id}`、`chat-requests`、`chat-message-{id}`、`chat-next`、`chat-latest`、`chat-input`、`chat-send` 与 `chat-unlock`。

## 心链加密边界

Web 的 `pages/chat/room.form.vue` 仅在 `protocolVersion === 0` 时允许普通群消息。服务端 `chat/messages/create-to-user` 需要加密帧和纪元哈希，`heartlink/dm/request` 还要求设备 ID、客户端消息 ID 与签名。Phoenix 仅展示明确标为 `encryptionVersion === 0` 的历史正文和附件。已撤回、未知协议或密文不进入预览和附件加载。私信及加密群聊提供当前站点对应路径的浏览器入口，用户在 Web 验证设备并解锁。链接不携带桌面凭据和未发文字。

Web 已有独立的 `@trekker-camp/heartlink-crypto`、`@trekker-camp/heartlink-vault` 与互操作测试，适合作为后续协议实现的复用起点。`utility/heartlink/runtime.ts` 依赖模块 Worker 和会话广播，`workers/heartlink.worker.ts` 通过消息端口处理签名、同步和会话，`idb-store.ts` 依赖 IndexedDB、不可导出的 WebCrypto 密钥及注销清理。`chat.ts` 还协调设备发送序号、收据恢复和并发互斥。原生接入需要验证密码库运行时，提供按站点与账号隔离的安全事务存储及设备操作实现，并与 Web 做双向互通、换设备和吊销测试。当前版本没有注册心链设备、导出浏览器密钥或发送加密消息。

## 频道、列表与天线实时订阅

[CampClient](../../../phoenix/src/camp/index.ts) 提供 `watchFeed(kind, id, receive): () => void`，其中 `receive` 仅接收当前视图的 `Note`。页面在清理时调用返回的退订函数。此接口需登录，与主时间线复用同一条 `/client-streaming` 连接，等待握手时注册的视图在连接建立后一并加入。

| kind | WebSocket channel | 参数 |
| --- | --- | --- |
| `channel` | `channel` | `channelId` |
| `list` | `userList` | `listId` |
| `antenna` | `antenna` | `antennaId` |

映射对应 Web 的 `components/MkStreamingNotesTimeline.vue` 以及服务端 `server/api/stream/channels`。列表使用服务端默认的含转发、非仅文件模式。[连接层](../../../phoenix/src/camp/stream.ts) 为每个活动视图分配独立 ID。同一类型与目标复用订阅，最后一个观察者离开时发 `disconnect`。退订后到达的帧丢弃，重新打开会分配新 ID。主时间线切换或重连时重放尚在使用的视图，按通道 ID 和帖子 ID 去重，注销、会话撤销与销毁时释放注册。断线期间的 HTTP 历史补取由页面处理。

## 复验

在 `phoenix/` 执行 `nsh test src/features/Rooms.test.ts -j 1`。[测试](../../../phoenix/src/features/Rooms.test.ts) 使用真实 App.tsx、合成账号、回环网络桩和模拟文件选择器。覆盖路由、目录与重命名、多选移动及取消、敏感图片、大小限制与批次上传、私信请求及密文隔离、历史分页、前台同步、组合输入、快捷键和按钮发送、权限变化、协议升级、会话撤销及写入不明。测试不会向真实账号发送消息。

执行 `nsh test src/camp/stream.test.ts -j 1` 验证[实时连接](../../../phoenix/src/camp/stream.test.ts)。模拟连接覆盖三类视图共享登录连接、动态加入和退订、断线重连、跨视图去重、旧账号和旧路由迟到消息、匿名资源流及服务端撤销。

2026-12-15，Windows 的 NSH 0.9.0 headless 合并测试中，网盘与心链 16 项、实时连接 6 项全部通过，记录见 `artifacts/phoenix/logs/app-routes.log`。测试使用真实 Phoenix 原生扩展和合成网络，未访问实际聊天账号或上传个人文件。

## 对齐 Web 操作反馈

- 网盘按 `components/MkDrive.vue` 和 `MkDriveFolderSelectDialog.vue` 的流程，新建和改名只输入一次名称，移动时在目标选择器内按一次 OK 即提交。四类操作共用 `app.withDialog`，对应 Web 的 `os.apiWithDialog`、`promiseDialog` 和 `MkWaitingDialog.vue`。完成后刷新列表并短暂显示勾图标，页面不追加成功文字。
- 上传按 `utility/drive.ts` 和 `components/MkUploaderDialog.vue` 处理。上传结束后列表显示当前目录的新文件，超限、类型、内容、空间和目录错误使用 Web 的简中文案。网盘和心链共用应用的离线状态显示。
- 心链对照 `components/MkChatHistories.vue`、`pages/chat/room.vue`、`room.form.vue` 与 `utility/heartlink/access.ts`。可写群聊直接发送，失败保留输入。只读策略和加密会话显示 Web 的对应状态，只有可解锁的会话提供浏览器入口。原生群聊长度检查在用户点击发送或按快捷键时执行，编辑期间不显示字节预算。
- 更新 `Rooms.test.ts` 覆盖上传后列表、单次移动请求、超限选件和发送时机、只读权限、网络失败保留文本。主流程[合并回归](../../../benchmarks/archive/2026-12-14/client/web-feedback/app.xml)中页面 16/16、共享串流 6/6 通过。

## 目录、文件详情与普通群聊

- 对照 `router.definition.ts`、`pages/drive.file.info.vue`、`drive.file.notes.vue` 和 `utility/get-drive-file-menu.ts`。支持 `/my/drive/folder/:folder` 与 `/my/drive/file/:fileId`，通过 `drive/folders/show` 恢复祖先目录。缩略图继续预览，文件名菜单可进入详情、改名、移动、切换敏感标记、编辑描述、复制链接、下载、删除或使用图片发帖。文件详情按需分页加载 `drive/files/attached-notes`，文件删除沿用 Web 的关联帖警告。网盘仅允许删除空文件夹，非空由服务端拒绝。多选沿用 `drive/files/move-bulk` 的 100 项上限。
- 对照 `pages/chat/home*.vue`、`room.vue`、`room.members.vue`、`room.info.vue` 与 `XMessage.vue`。首页可选择本地用户、创建普通群、查看邀请和已加入或已创建的群。普通群支持邀请、加入、忽略、编辑资料、免打扰、退出及按权限删除。会话内支持成员、已邀请用户、搜索、复制文字、回应与取消回应、删除自己的普通消息。`/chat/messages/:messageId` 显示单条消息，提供回到所属会话的入口。
- 按 `room.form.vue` 选择一份本地文件或网盘附件，点击发送前本地文件只保留在内存。发送前重新读取群协议，本地文件上传后再次检查群协议和页面归属。切账号或升级加密即终止普通发送，已传入网盘的附件不会自动删除。群资料和成员操作同样先检查协议。私信写入、加密消息、加密邀请和设备绑定仍由网页的 Heartlink 运行时处理。Web 的转帖、私信、群聊管理采用各自权限，未新增批量删消息或密钥操作。
- `Rooms.test.ts` 在原 16 项基础上新增目录和文件可见性、关联帖子与删除确认、普通群附件、协议升级、群信息编辑保留草稿及加密隔离。网络全部使用隔离夹具，主流程 NSH 回归 22/22 通过。

## 心链偏好与声音

对照 `preferences/def.ts`、`pages/chat/room.form.vue` 和 `pages/chat/XMessage.vue`，`chatSendOnEnter`、`chatShowSenderName` 初始均关闭。默认 Enter 换行，Ctrl+Enter 发送，macOS 也可用 Cmd+Enter。开启回车发送后，单独按 Enter 发送，Shift+Enter 换行，Ctrl 或 Cmd 修饰的 Enter 保留给编辑器。快捷键仅在当前可写会话的输入框聚焦时生效，输入法组合中和完成组合的同一轮事件均不发送。显示昵称开启后，只为带有发送者对象的他人消息渲染昵称。

普通群聊发送成功时触发心链音效，添加群消息回应时触发回应音效。取消回应保持安静。加密协议、账号归属及只读策略沿用上述约束。详见[提示音](sounds.md)。

2026-12-15 的 `nsh test src/features/Rooms.test.ts -j 1` 通过 23/23，记录为 `artifacts/phoenix/logs/prefs-rooms.xml`。新增用例在 headless 的真实会话页中模拟组合、Ctrl+Enter、Shift+Enter、普通 Enter 并检查有且仅有一次包含两行正文的发信请求，同时校验自己和其他成员的昵称可见性。平台模拟选择 Windows，未连接实际会话。
