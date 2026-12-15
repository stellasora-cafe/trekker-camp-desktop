# Phoenix 通知分组与读取

## 对照

- 营地 Web `preferences/def.ts` 的 `useGroupedNotifications` 默认开启。`pages/settings/preferences.vue` 将「分组显示通知」放在「偏好设置 → 通知」。Phoenix 的折叠栏为 `prefs-notifications`，开关为 `preferences-useGroupedNotifications`。按现有站点与账号偏好保存，并随配置文件导入、导出。
- `components/MkStreamingNotificationsTimeline.vue` 根据该偏好选择 `i/notifications-grouped` 或 `i/notifications`。普通窗口每页 20 条，筛选走同一条接口并发送 `excludeTypes`。流新增消息继续单条收取，时间线、侧栏与 Deck 共用收件箱，独立筛选保留自己的游标。「提及」和「私信」继续用 `notes/mentions`。
- `core/NotificationService.ts` 先从 Redis 取一页再筛选，`server/api/endpoints/i/notifications-grouped.ts` 将相邻同贴的回应和转发压缩为组。按 Web `utility/paginator.ts` 的默认策略，短页仍可继续翻，空页或连续页无新增时停止。窗口最多保留 120 行。断线补取保留原有有界策略，以 100 条为一页，分别按 `reactions` 和 `users` 数组长度计算组内通知数。连续满两页后回到最新窗口。时间线的计数仍按行数。
- 用户切换分组时丢弃原窗口和游标，立即请求新模式的首页，忽略旧页面和旧补取请求迟到的结果。保留未读数、当前筛选、已在途的明确已读操作。读请求一律发送 `markAsRead: false`，用户主动触发才调用 `notifications/mark-all-as-read`。显式已读请求期间到达的新消息仍保留未读。

## 接口和复验

- `CampClient.notifications(page?, excludeTypes?, grouped = true)` 和 `catchUpNotifications(sinceId, grouped?)` 接受分组选择，`app.filteredNotifications(page, exclude)` 在收件箱内部应用同一偏好。新增的 `catchUpFrom` 第三个参数可选，未提供时沿用原行数。
- `tests/fixtures.ts` 对未单独配置分组响应的既有用例沿用普通通知响应，显式配置的分组数据优先。Windows 本地验收、长测与 Linux 输入法的合成服务都处理两个接口。
- 在 `phoenix` 下单任务执行 `nsh test src/app/inbox.test.ts -j 1` 和 `nsh test src/camp/client.test.ts -j 1`。覆盖账号偏好、切换时的过期请求、未读并发、分组短页和空页、满页断线补取及筛选参数。全部使用本机夹具或注入的网络响应。
- 主任务的首轮 JUnit 报告在 `artifacts/phoenix/logs/`。收件箱 `complete-inbox.xml` 4/4，分组补取 `complete-grouping.xml` 1/1，筛选与侧栏隔离 `complete-filter.xml` 1/1。短页继续至空页的新增断言在后续统一回归中执行。

## 列表、菜单和关注请求

[Notifications.tsx](../../../phoenix/src/features/Notifications.tsx) 参照 `MkNotification.vue` 的 500、600 像素断点、分组头像与角标。营地本地的关注请求可直接允许或拒绝，主列表、Deck 和通知小工具共享处理中和已处理状态。键包含来源、账号和通知 ID，按通知窗口上限淘汰，失败时恢复操作。分组回应保留每个魔王对应的表情，点击头像进入资料页。

[NotificationFilter.tsx](../../../phoenix/src/features/NotificationFilter.tsx) 参照 `pages/notifications.vue` 与 `MkMenu.vue`，使用选中背景、方向键循环、回车选择和重新选择关闭。普通列表支持 NSH 原生下拉刷新，保留单独的标记已读入口。Web 默认关闭的横向划动保持关闭，未模拟浏览器的鼠标中键下拉。小工具使用[独立设置面板](widgets.md)。

[分组与补取](../../../benchmarks/archive/2026-12-14/client/pages/compact/)、[主菜单](../../../benchmarks/archive/2026-12-14/client/pages/compact/aligned/menu.xml)、[小工具](../../../benchmarks/archive/2026-12-14/client/pages/compact/aligned/widget.xml)通过。Windows 150% 缩放下实测两个操作按钮等宽，逻辑间距 8 像素。允许后同一条通知的两组按钮同时收起，模拟服务仅收到一次请求。
