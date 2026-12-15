# 提示音

在已登录账号的设置中打开 `/settings/sounds`，入口为 `settings-sounds`。页面沿用 `InterfaceSettings` 的滚动区域。Web 对照为 `pages/settings/sounds.vue`、`sounds.sound.vue`、`preferences/def.ts` 与 `utility/sound.ts`。

## 设置与播放

静音、仅在使用 Misskey 时发出音效和主音量即时生效。主音量默认为 50%，独立音量默认为 100%，步长均为 5%。点击事件行展开，支持无、网盘音频与 51 项站点音效。试听使用当前编辑值，保存后更新该事件，默认按钮仅重置五项事件。有效音量为主音量与事件音量的乘积。静音、零音量、无音效和开启仅前台播放后的后台状态均不会启动音频读取。连续触发共用 Web 的加载期互斥与 25 毫秒间隔。

| 事件 | 默认资源 | 触发范围 |
| --- | --- | --- |
| 发帖 | `syuilo/n-cea-4va` | 主时间线收到本人新帖 |
| 帖子 | `syuilo/n-aec` | 主时间线收到他人新帖 |
| 通知 | `syuilo/n-ea` | 登录流收到尚未展示的新通知，独立于桌面系统通知开关 |
| 添加回应 | `syuilo/bubble2` | 用户新增帖子或普通群消息回应，取消回应保持安静 |
| 心链 | `syuilo/waon` | 登录流的 `newChatMessage`、普通群聊发送成功 |

Web 触发点为 `components/MkStreamingNotesTimeline.vue`、`pages/timeline.vue`、`ui/_common_/common.vue`、`composables/use-note.ts`、`pages/chat/XMessage.vue`、`boot/main-boot.ts` 和 `pages/chat/room.vue`。访客仪表盘 `MkVisitorDashboard.vue` 使用默认静音的时间线。首页 HTTP 初始加载、断线补取、历史翻页和 `chatHistoryChanged` 都不走实时提示音。

## Deck 新帖子通知设定

对应 Web 的 `ui/deck/tl-note-notification.ts` 和 `components/MkFormDialog.vue`。列菜单的铃铛项弹出宽 450 的提示音表单，关闭时放弃编辑，点击完成后更新当前列的 `soundSetting`。可选择无、网盘音频或内置音效，调整独立音量并试听。未配置时默认为无、音量 100%。当前配置和其他已存配置均复用按账号的桌面偏好，网盘只保存文件 ID。

| 对照的 Web 列 | 菜单、编辑与试听 | 自动播放 |
| --- | --- | --- |
| `tl-column.vue` | 有 | 仅列订阅接收的新帖子 |
| `list-column.vue`、`antenna-column.vue`、`channel-column.vue`、`role-timeline-column.vue` | 有 | 关闭 |
| 主列 | 沿用全局提示音 | 使用登录后主时间线规则 |
| 便签、小工具、通知、提及、指定魔王和心链列 | 无新帖子通知菜单 | 沿用各自事件规则 |

只有 `tl-column.vue` 向 `MkStreamingNotesTimeline` 同时传递 `sound` 和 `customSound`。其他四种可设置的列沿用 Web 的默认 `sound=false`。列设置不会触发系统通知，页面仍显示原有新帖浮钮。命中过滤、已显示或已在待展示队列内的帖子保持安静。折叠列、切换来源、切到后台或卸载时沿用列订阅清理。

## 资源与账号

- 内置音效只保留 Web 名称，按需从当前站点 `/client-assets/sounds/<名称>.mp3` 加载。站点版本加入资源 URL，跳过图片预校验。NSH `Sound` 缓存最多六项，超出时释放最早载入的项，更新后新 URL 会触发重新解码。
- 在本地 Web 的 `packages/frontend/assets/sounds` 对照了全部 51 个文件名并用 `ffprobe` 读取时长。最长的 `syuilo/queue-jammed` 为 8.73 秒，`syuilo/reverved` 为 6.86 秒，使用 NSH `AudioPlayer` 流式播放。其余文件均短于五秒。后续站点更新遇到 NSH 短音频配额上限时也可使用流式播放。未拷贝音效文件。
- 网盘支持从已有文件中选择或由用户主动上传。仅接受音频，先静默预载时长，达到两秒时沿用 Web 的继续或取消对话框。预载失败按 Web 允许继续选择。事件播放时无法载入网盘文件会改用该事件默认音效，试听保留原选择。
- 通过 `app.ui().sounds`、`app.setUi` 和 `createDesktopPreferences` 在本机按站点与账号保存。网盘仅写入文件 ID，使用时通过 `drive/files/show` 核对账号和类型。选择器退出即释放预加载，切换账号或站点、注销、撤销会话和退出时取消旧播放并清空内存缓存。迟到的网盘响应不触发新账号的播放。

## 复验

在 `phoenix` 下使用已有 NSH 0.9.0 原生扩展测试缓存，依次运行以下命令。

```powershell
nsh test src/platform/sound.test.ts -j 1
nsh test src/features/SoundSettings.test.ts -j 1
nsh test src/features/DeckSound.test.ts -j 1
```

2026-12-15 在 Windows 的 NSH headless 上，Deck 3/3、共用界面与音频探针 4/4、引擎 3/3 通过，TypeScript 检查通过。记录位于 `artifacts/phoenix/logs/` 下的 `prefs-deck-sound.xml`、`prefs-deck-shared.xml` 和 `prefs-deck-engine.xml`。

Deck 用例检查当前与其他配置的网盘 ID、五种列菜单、便签列无入口、试听和关闭、默认值保存、HTTP 首次加载不播放。实时行为通过注入列订阅回调验证，对照各类型的新项、旧项和运行中修改的音效设置。未连接生产 WebSocket。

引擎用例覆盖恢复归一化、静音不读取、网盘失效回退和跨账号迟到响应。页面用例运行真实 `App.tsx` 配合合成网络，检查试听音量、停止、恢复默认、网盘确认与保存、增删回应。独立探针现场生成 1 毫秒静音 WAV，检查 NSH 短音效的复用、资源替换和释放，并检查长音效进入流式播放。NSH headless 的流式播放器记录命令并模拟 60 秒时长。测试未使用真实用户网盘、扬声器或生产站点，实际出声与平台 MP3 解码仍需在发行宿主验证。
