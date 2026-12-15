# 表情符号托盘

## 入口与存储

[设置页面](../../../phoenix/src/features/EmojiPalette.tsx) 位于 `/settings/emoji-palette`，从设置菜单或表情选择器里的齿轮打开。对照营地 Web 的 `pages/settings/emoji-palette.vue`、`emoji-palette.palette.vue`、`components/MkEmojiPicker.vue`、`utility/emoji-picker.ts`、`utility/reaction-picker.ts` 和 `utility/check-reaction-permissions.ts`。

- 可折叠、添加、重命名、删除、复制和粘贴托盘。拖动托盘标题调整托盘顺序，拖动表情可在托盘内排序或跨托盘移动。点表情后的菜单删除该项，添加时不重复加入已有项。删除最后一个托盘会留下一个新的空托盘。
- [本机设置](../../../phoenix/src/app/emojiPalette.ts) 通过 `app.ui().emojiPalette`、`app.setUi` 和 `createDesktopPreferences` 按站点、账号分别保存托盘、主默认项、回应默认项、选择器尺寸、弹窗或抽屉样式及最近使用。自动选择第一组，删除已指定的托盘会重置其对应默认项。未固定的最近使用最多 32 个。首组采用 Web 的 `frontend-shared/js/const.ts` 中的默认表情。心形的两种常用写法共用屏蔽键。
- [选择器](../../../phoenix/src/features/EmojiPicker.tsx) 的主托盘用于发帖和聊天，回应托盘用于帖子和聊天室回应。键盘 Escape 关闭选择器，连续选择发帖表情时保存原选区和 UTF-16 光标。已选择时回到正文继续编辑，未选择时保留工具栏的 Tab 顺序。帖子回应选择后关闭，按角色、敏感性和仅限本地的权限控制可选项。选择器内的自定义表情按需读取，关闭后释放目录和缩略图。可选 40 至 60 像素单元格、5 至 9 列、4 至 10 行，桌面自动样式使用锚定弹窗，抽屉样式从窗口底部展开。

## 设备同步

[Registry 接口](../../../phoenix/src/camp/emojiPalette.ts) 由 `createPaletteRegistry(call)` 提供。Web `preferences.ts` 的组名为 `default`，`preferences/def.ts` 将托盘标记为按站点保存。后端 `AuthenticateService.ts` 对已授权的桌面和网页会话都使用用户身份，`i/registry/get` 和 `i/registry/set` 读写该账号的同一注册表。

- 初始关闭同步。用户开启时读取 `scope = ["client", "preferences", "sync"]`，`key = "default:emojiPalettes"`。值为 `[scope, palettes][]`，优先当前 server 和 account 的覆盖项，其次只有 server 的项。新建使用 `{ server: new URL(origin).host }`。其他账号、站点或设备记录原样保留。
- 在两侧数据有差异时列出服务器值、设备值、取消以及可行时的合并。相同 ID 且内容相同只保留一份，相同 ID 内容冲突时隐藏合并。取消不会写入。保存前重读，若目标已变则重新处理冲突。后端提供整项覆盖，读取与写入之间仍有其他设备同时保存的竞争窗口。
- 同步开启后，打开面板和设置页会读取云端托盘。编辑保存成功后才更新本地托盘，失败保留原值。关闭同步只改本机开关。云端同步范围为托盘内容和顺序，主默认项、回应默认项、最近使用与外观保存在本机。测试使用本地网络夹具，未读写真实账号注册表。

## 测试入口

[EmojiPalette.test.ts](../../../phoenix/src/features/EmojiPalette.test.ts) 在完整 App 下覆盖拖动、复制与粘贴、改名、新增与移除、默认项、单次回应和连续发帖输入、抽屉和尺寸、同步取消和作用域，还直接检查跨托盘移动、合并冲突、权限与 UTF-16 光标。NSH headless 的输入框处理全选和文本输入，方向键未实现原生光标移动。[Windows 夹具](../../../phoenix/verify/pages.ts) 用真实窗口执行中间光标、连续选择和 Escape 后退格。运行命令为 `phoenix/verify/pages.ps1 -Cli <nsh.exe>`。

## 验收记录

主流程在 `artifacts/phoenix/logs/` 归集 NSH 日志。

| 日志 | 结果 | 核对内容 |
| --- | --- | --- |
| `prefs-palette-final.log` | 7/7 | 托盘编辑、实际选择器、默认项、同步合并、冲突与权限 |
| `prefs-editor-v2.log` | 14/14 | 连续插入、离线选择、焦点循环、输入法和发送 |
| `prefs-mute-final.log` | 1/1 | 从设置屏蔽及恢复心形表情 |
| `prefs-rooms.log` | 23/23 | 聊天、聊天室与网盘原有回归 |
| `prefs-windows.log` | 1/1 | Windows 原生窗口、默认布局与 Deck 往返、真实编辑器光标及退格 |

Windows 测试窗口为 1440 × 900 逻辑像素，截图为 2160 × 1350。检查 `artifacts/phoenix/pages-1797307646455/emoji-palette.png`，默认托盘首行 6 个表情，连续点选后窗口保持打开，正文显示 `星👍🍮野`。Escape 后退格得到 `星👍野`，保留末字。回环页面未提供 `/twemoji/*.svg`，本次截图中的 Unicode 表情使用系统字形回退。测试没有提交帖子，也未读取或写入真实账号资料。
