# 作业队列

## 入口与接口

- [原生页面](../../../phoenix/src/features/AdministrationQueue.tsx) 由控制面板的 `/admin/job-queue` 打开，遵循 Web 的 `pages/admin/job-queue.vue`、`job-queue.chart.vue`、`job-queue.job.vue` 与 `components/MkTl.vue`。权限由通用管理入口和页面共同检查，后端 `server/api/endpoints/admin/queue` 的 11 个接口均要求登录和版主权限。
- [请求层](../../../phoenix/src/camp/admin-queue.ts) 经 `s.admin.queue` 复用当前登录会话。`queues` 读取服务器聚合总览，返回前仅保留 `system`、`endedPollNotification`、`postScheduledNote`、`db`、`relationship`、`objectStorage`、`userWebhookDeliver`、`systemWebhookDeliver`。所有指定队列的读写请求也逐次校验此名单。
- `queue-stats` 读取当前队列的状态、活动、延迟、等待数量及 Redis 客户端、内存和运行时间。`jobs` 传入 Web 对应的状态数组和非空搜索词。All 查询五种状态，Latest 只查已完成和失败，Waiting 传 `wait`。沿用后端 `QueueService.queueGetJobs` 返回的范围，页面仅保留当前结果。
- `promote-jobs`、`pause`、`clear`、`retry-job`、`remove-job` 使用共用「你确定吗？」确认和等待对话框，`resume` 直接使用等待对话框。Empty queue 及 All 的 Remove jobs 传 `*`，单状态删除仅传所选状态。Latest 的批量删除禁用。单条 Promote 对应 `retry-job`，由后端按作业状态选择重试或提前执行。

## 展示与释放

- [曲线](../../../phoenix/src/features/AdministrationQueueChart.tsx) 按总览 2.5、详情 5 的宽高比绘制完成与失败两组数据。按绘图区宽度保留每组采样的峰谷和首尾，指针、左右方向键和 Home、End 使用原始数据索引。减少动态效果或隐藏时停用入场动画，卸载移除按键绑定。
- [单条作业](../../../phoenix/src/features/AdministrationQueueJob.tsx) 按结束、处理、创建的优先级排序，每小时分组。展开后才创建详情、选项、时间线、数据、结果、异常或日志视图。重试事件沿用 Web 的相对排序，未知时刻显示 `at ?`。Refresh view 单独经 `show-job` 更新当前项，Load logs 经 `show-job-logs` 主动读取。Webhook 的 `data.secret` 按后端规则脱敏，原始作业仅由用户点击 Copy raw 时复制，客户端不落盘。
- Web 的 Data (edit) 有本地编辑器，Update 无事件绑定，后端未提供更新接口。Phoenix 保留本地编辑并禁用 Update。删除一条作业成功后，本页移除相应行。
- 总览和当前队列统计每 10 秒刷新，期间已有请求时跳过该次。作业列表仅在进入、恢复、筛选、搜索、主动刷新或队列操作后获取，搜索延迟 1 秒。窗口隐藏、离线、离开页面或切换队列时中止旧统计与列表读取并停止轮询。页面卸载释放搜索计时器、图表、作业数据与日志。

## 验证

主 Agent 的 TypeScript 检查未报告此模块错误。[定向测试](../../../phoenix/src/features/AdministrationQueue.test.ts) 在 Windows 的 NSH 无头宿主运行，`artifacts/phoenix/logs/complete-queue.xml` 记录 5 项通过、0 项失败，共 3.544 秒。测试覆盖权限和队列筛选、Webhook 脱敏、图表峰谷、事件顺序、筛选防抖、后台停止与恢复、退出解除轮询、暂停和恢复、按状态清理、单项刷新和日志、取消提升及确认移除。所有响应由本地夹具构造，未访问实站或执行真实管理操作。未对真实 Redis 负载或三平台像素一致性作本页专项验证。
