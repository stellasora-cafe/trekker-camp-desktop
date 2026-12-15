# Phoenix 帖子详情

2026-12-15，NSH 0.9.0 TSX。Web 对照位于 `packages/frontend/src/pages/note.vue`、`components/MkNoteDetailed.vue`、`MkNoteSub.vue`、`MkNoteComments.vue`、`MkNoteCommentThread.vue` 和 `utility/comment-thread.ts`。本次仅改实验项目。

## 接口与行为

- [Reading.tsx](../../../phoenix/src/features/Reading.tsx) 重导出 [Detail](../../../phoenix/src/features/NoteDetail.tsx)。`/notes/:id/:initialTab?` 和同页切换共用 `app.showDetail(id, tab)` 与 `app.detailTab()`，支持 replies、renotes、reactions。返回上一级回复链时恢复标签。纯转贴取原帖的回复和回应。主帖只展开一次软词遮罩，按 Web 检查展示帖、直接父帖和被引用的帖子。
- [上下文](../../../phoenix/src/features/NoteDetailContext.tsx) 展示直接父帖和 `notes/conversation` 的上溯结果，每次 10 条，按祖先在前排序，支持按 offset 前后查看。上下文入口分别拉取作者的 `users/notes` 或频道的 `channels/timeline`，用 sinceId、untilId 限在原帖对应的一侧。每侧保留一页 10 条。被剪藏的帖子及 2023-10-01 UTC 前的帖子使用 `notes/clips`。该后端接口一次返回全部公开便签，客户端按 10 条分页显示，离开即释放。
- [回复串](../../../phoenix/src/features/NoteDetailThreads.tsx) 复用控制器的 `notes/replies` 一级回复窗口。对进入虚拟列表可见区及前后 3 行的有回复评论，以最多 2 个并发任务遍历 `notes/children`，每次 100 条，广度优先，排除纯引用和重复项。单串最多读取 300 条，按创建时间从早到晚排列，预览 3 条，手动展开。保留近期完整串共约 600 条，较早的串回收为 3 条预览，展开时重新读取。一级评论移出业务窗口时清理对应记录，离开详情使回包失效。发帖、删除及互动通过 `watchPosted` 和 `watchNotes` 更新。
- [请求实现](../../../phoenix/src/camp/postActions.ts) 对转贴和回应使用 `notes/renotes`、`notes/reactions`，每页 10 条，双向游标和 120 条上限。纯转贴展示作者，引用展示可操作的 NoteCard，宽屏作者卡两列。回应标签选中表情时才读取列表，保留服务器自定义表情键，不发送新回应。作者菜单复用删除、删除重编辑和置顶。

## 详情原位回复

[详情页](../../../phoenix/src/features/NoteDetail.tsx) 按 `MkNoteDetailed.vue` 第 182 行，在主帖与标签之间显示登录后的固定回复框，目标取实际显示的本地帖子。内容已删除、不可见或尚未解除软词折叠时隐藏。顶部使用 0.5 像素分隔线，复用 [Composer](../../../phoenix/src/features/Composer.tsx)，不自动聚焦，不重复显示原帖。底部工具栏的回复按钮继续打开弹窗。

[编辑器](../../../phoenix/src/app/composer.ts) 通过 `app.inlineReply(note)` 给详情回复独立的发帖人、收件人、附件、上传、发送状态及 `detail:<id>` 草稿键。保存与清除复用当前账号的有序写入。发送前检查回复目标，发送后重新以同一帖子初始化。普通发帖框、发帖小工具和弹窗沿用原有草稿，分享页用临时会话。加载目标不同的服务器草稿时移入可查看原帖的弹窗。

详情离开时释放编辑器。若正在发送，按帖子保留该会话，返回同帖时复用发送锁。回执到达后先更新或移除草稿，再释放无人使用的会话。切换账号时立即重置，旧账号迟到的回执不写入新账号。

## 验证

主 Agent 在 Windows NSH 无头宿主运行 [NoteDetail.test.ts](../../../phoenix/src/features/NoteDetail.test.ts)。`artifacts/phoenix/logs/aligned-details.xml` 的 8 项全部通过，含祖先返回、嵌套回复、转贴与回应、便签和游标、300 条边界、详情与弹窗草稿隔离、连续回复、切换帖子以及小工具和详情分别发帖。延迟释放版本的 `aligned-inline.xml` 4/4 通过，包含发出后离开、发送中返回、再次离开和回执后重开，确认仅写入一次，已发草稿清空。

联合检查 `aligned-composer.xml` 10/10，`aligned-fixed.xml`、`aligned-fixed-widget.xml` 和 `aligned-share.xml` 各 1/1。完整 App 使用 900 和 1440 宽度与模拟 HTTP，延迟回执由测试手动完成。未向实站发帖，三平台像素仍需单独核对。
