# 分享与账号查找

`src/features/Share.tsx` 导出 `shareTitle(path)` 和 `Share({ app, path })`。界面参照 Web 的 `pages/share.vue`、`pages/lookup.vue`、`components/MkPostForm.vue` 及 `locales/zh-CN.yml`。两条路径由登录后的站内路由处理。

## 分享

`/share` 从 URL 查询参数读取标题、正文和链接，使用 Web 的标题重复处理与 URL 编码规则。指定可见范围时合并 `visibleAccts`、`visibleUserIds` 后去重。回复与引用优先使用 `replyId`、`renoteId`，其次解析本站的 `replyUri`、`renoteUri`。附件取自 `fileIds`。调用 `users/show`、`notes/show`、`drive/files/show` 的协议位于 `src/camp/share.ts`。附件和指定账号并发上限为 4，失效项跳过。保留可见性限制、内容提示偏好与原帖收件人。回复从现有 MFM 树提取需要保留的提及。按营地 `MkPostForm` 实际提交值固定 `localOnly: true`。

复用 `Composer fixed`。控制器的 `app.instantComposer(onPosted)` 创建临时实例，既有账号草稿、自动保存与普通编辑器分离，离开后释放。打开链接只预填内容，明确发送才会创建帖子。普通发送由 `onPosted` 通知，定时发送由表单发送回调通知。完成后显示 Web 的“关闭”和“去往 Misskey”。桌面内关闭返回前一页，去往 Misskey 返回时间线。

## 查找

`/lookup` 优先取 `uri`，兼容 `acct`。支持本站账号、`acct:`、本站用户页和帖子地址。复用 `app.withDialog` 和 `app.replacePage`，返回键跳过查找中间页。无参数时显示退出按钮。查找限制在本站，不接入远程账号、联邦授权或跨站解析。Web `/preview` 为 `MkPreview.vue` 的组件演示、示例表单与弹窗，本轮保留在原站。

## 验证

2026-12-15 执行 `nsh test src/features/Share.test.ts -j 1`，6/6 通过，耗时 3.6 秒。记录见 `artifacts/phoenix/logs/last-share4.xml` 和 `last-share4.log`。NSH 无界面测试从合成时间线帖子的 MFM 链接进入应用，验证已有草稿在分享后保留、附件与收件人、回复提及、发送前零创建请求与按下发送后恰好一次请求，以及查找后的路由替换与无参退出。未访问实站，未验证系统窗口关闭或浏览器父窗口消息。
