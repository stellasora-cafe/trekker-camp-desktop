# Phoenix 账户设置

`features/Settings.tsx` 保留桌面开关、前端更新、表情屏蔽、退出登录与退出应用入口。常用账户页通过 `settingsTitle(path)`、`AccountSettings({ app, path })` 走同一原生浏览区。页面销毁时释放局部数据，跨账号响应按站点、账户和挂载状态丢弃。

## Web 页面与接口

依据 `packages/frontend/src/pages/settings/` 对应组件、`packages/backend/src/server/api/endpoints/` 及 `locales/zh-CN.yml`。

| 路径 | 操作与行为 |
| --- | --- |
| `/settings/profile` | 读取 `i`，按字段保存 `i/update`。姓名、简介、位置、生日、语言、附加信息、关注留言、猫和机器人标记。头像和横幅可从网盘选择非敏感图片或卸下。保存后刷新账户。 |
| `/settings/avatar-decoration` | `get-avatar-decorations` 读取分组，按账户角色与上限佩戴、预览、调整角度、位置和翻转，更新或卸下。全部卸下沿用 Web 的确认。 |
| `/settings/privacy` | 即时更改关注审批、可见范围、在线状态、搜索及训练偏好、可发现性、心链来源与历史帖子范围。时间段单位按 Web 换算为秒。 |
| `/settings/notifications` | 15 类接收规则按 `notifications.notification-config.vue` 处理，保留服务端字段拼写 `notificationRecieveConfig` 和其他规则。支持通知列表来源、取消用户发帖通知、标为已读、测试通知和确认重置。 |
| `/settings/devices` | `i/client-sessions` 展示当前设备和其它登录设备，重连刷新。确认退出其他设备后传 `sessionId` 给 `i/revoke-client-session`。本机退出走控制器保存草稿并撤销本次登录。 |
| `/settings/drive` 和 `/settings/drive/cleaner` | 容量和用量、35 天统计、默认敏感标记与自动识别。按 Web 的 `drive/files` 在根目录按大小或时间分页，支持改名、添加描述、切换敏感标记、复制链接、下载与确认删除。 |
| `/settings/mute-block` | 软折叠词、硬屏蔽词、表情屏蔽，按需加载 `renote-mute/list`、`mute/list` 和 `blocking/list`，用目标魔王 ID 取消。词组和正则语法按 `mute-block.word-mute.vue`，更新后刷新账户。 |
| `/settings/connect` 和 `/settings/apps` | 展示 Webhook 状态、已授权应用及权限，按 Web 页面顺序列出应用。撤销只提交 `tokenId`，刷新授权列表。 |
| `/settings/account-data` | `account-data.vue` 中的八种导出与五种导入。关注导出的 `excludeMuting` 和 `excludeInactive` 独立生效。通过 `movedTo` 及 `canImport*` 策略展示导入，支持本地单文件上传或复用网盘目录选择器。关注导入传 `withReplies`，隐藏名单导出用 `i/export-mute`，导入用 `i/import-muting`。服务端异步任务返回后显示 Web 提交说明。 |
| `/settings/webhook/new` 和 `/settings/webhook/edit/:webhookId` | 按 `webhook.new.vue`、`webhook.edit.vue` 的七个开关和默认值调用 `i/webhooks/*`。被回应开关锁定。编辑时保留服务端已有的 `unfollow` 订阅。点击启用的事件右侧按钮才提交测试请求，带当前表单 URL 和密钥。确认删除后回到连接服务。 |
| `/settings/other` | 账户 ID、注册时间、策略、角色和角色页链接、注册表入口。按 `chatAvailability` 显示 `chat/read-all`，成功后刷新账号的导航未读状态。永久注销交由原站确认与校验。 |

`camp/accountSettings.ts` 在内存中投影账户与 Webhook 返回字段，列表丢弃密钥。编辑页校验 Webhook ID、用户归属，输入框遮蔽密钥，设置页不持久化凭据。由 Web 生成令牌、设置密码与双因素认证、邮箱和手机验证，手机号按实例开关显示。[配置文件](profiles.md)支持账号偏好的导入、导出、自动备份与恢复。网页端实验偏好、浏览器存储、通过 URL 异步选择导入文件、媒体压缩水印和图片裁剪仍保留原站流程。此处未向真实账户发送变更。

## 定向验证

在 `phoenix` 目录执行 `nsh test src/features/AccountSettings.test.ts -j 1`。2026-12-15，主机合并验证通过 6/6，类型检查通过，NSH 组件签名无解构警告。合成账户覆盖 10 个页面路径、词法和账户投影、个人资料按字段保存、隐私即时更新、取消屏蔽以及退出另一台设备。此轮未使用真实账户逐页操作。

扩展后主机合并验证通过 12/12。补充的六个夹具用例覆盖新增的四条路由、导入策略与网盘选择、导出过滤、Webhook 所有权与新建、测试、更新、确认删除，角色和心链全部已读。所有写入与 Webhook 测试都拦截在本机测试服务。
