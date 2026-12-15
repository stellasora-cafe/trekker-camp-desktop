# 状态栏

## Web 对照与接入

营地 Web 的 `pages/settings/statusbar.vue` 和 `statusbar.statusbar.vue` 提供设置。显示位置按 `ui/universal.vue` 的 `.statusbars` 和 `ui/deck.vue` 处理，在公告下方、正文或 Deck 各列上方。两个界面都使用 `ui/_common_/statusbars.vue`。本站界面过滤联邦类型，保留 RSS 与用户列表。

- `src/app/statusbar.ts` 提供 `Statusbar`、`statusbars(value)`、`newStatusbar()`、`selectStatusbar(bar, type)` 和 `noteSummary(note)`。空设置为 `[]`，没有请求、计时器或占位高度。与 Web 一样允许添加多条相同类型的状态栏，生成独立 ID，添加后初始为未设置、中号和普通背景。
- `src/features/StatusbarSettings.tsx` 导出 `StatusbarSettings({ app })`，挂载在 `/settings/statusbar` 的共享设置滚动区域内。列表取 `app.collections().lists()`，只保留名称和 ID。标签、URL 和刷新间隔单独确认保存。类型、大小、Black、随机和翻转即时生效。速度滑块为 5 至 150，松手后写入当前值。删除直接移除。偏好经 `app.setUi({ statusbars })` 进入现有站点和账号隔离的桌面存储。
- `src/features/Statusbar.tsx` 导出 `Statusbars({ app })`。五档对应 16、20、24、26、30 点行高，标签留白为 7、8、10、12、14 点。标签使用主题强调色，Black 开启后黑底白字。
- RSS 默认标签为 NEWS，默认订阅源复用 Web 小工具。通过 `app.widgetData().rss(url, origin)` 向营地请求 `fetch-rss`，复用在途请求及链接过滤，继承每次至多保留 100 条的上限。只在点击已过滤链接时调用系统浏览器。
- 用户列表默认标签为 LIST TL。选定列表后经 `app.collections().listNotes(id, {})` 读取 `notes/user-list-timeline`，按后端默认 10 条处理。摘要对照 `utility/get-note-summary.ts`，保留内容预警、隐藏帖、已删除帖、文件数量、投票、回复和转帖语义。复用原生单行 plain MFM 与头像。点击摘要进入原生帖子详情。

## 生命周期与性能

默认每 120 秒更新一次，运行时最短 5 秒，未选定列表不发帖流请求。状态栏挂载在共享工作区，切换中栏路由时保留。隐藏窗口、被发帖弹窗或图片查看器覆盖、卸载组件时停止周期刷新。重新显示后刷新。旧数据源和旧账号的迟到响应不进入现有视图。

按 `components/MkMarqueeText.vue` 实测一份内容的布局宽度，每轮毫秒数取宽度乘速度参数再除以 3。滚动使用两份连续内容和一条原生线性动画，镜像从辅助功能树移除。首份和镜像的相同摘要共享按可见期管理的 MFM AST。换批时使用 1 秒缓动，旧批下移淡出，新批从上方进入。悬停和键盘焦点暂停并恢复相位，减少动态效果时保留单份可手动横向滚动的内容。

## 验证入口

`src/features/Statusbar.test.ts` 包含偏好归一化、嵌套摘要、实际设置与账号重开、RSS 保存与打开链接、列表和 RSS 前后台调度五个用例。入口标识为 `settings-statusbar`、`statusbar-add`、`statusbar-edit-0`，实际内容为 `statusbar-row-0` 与 `statusbar-0-item-0`。使用本地 fixture 和隔离的测试存储，不请求第三方订阅源。

主 Agent 完成集成，相关 TypeScript 检查无报错。Windows NSH 无界面报告 `artifacts/phoenix/logs/prefs-bar.xml` 记录 5/5 通过，零跳过，测试耗时 1.530 秒，含启动共 2.498 秒。验证覆盖 16 点实际行高、清空后无占位、按标签显式保存、同账号重启恢复、列表帖子详情和 RSS 外链分流、双份滚动条挂载、5 秒刷新下限和后台暂停。动画帧的像素级还原和三平台实窗观感仍需单独验收。
