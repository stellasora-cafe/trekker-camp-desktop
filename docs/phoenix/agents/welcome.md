# Phoenix 访客欢迎页

目标是 Web 经典入口。对照文件为 `pages/welcome.entrance.classic.vue`、`pages/welcome.timeline.vue`、`pages/welcome.timeline.note.vue`、`components/MkFeaturedPhotos.vue` 和 `components/MkVisitorDashboard.vue`。

## 页面与站点策略

- [Welcome.tsx](../../../phoenix/src/features/Welcome.tsx) 将站点背景固定在右侧 80% 区域，仅使用 `backgroundImageUrl`。两层斜切图形与字标不占用鼠标。宽度超过 1200 时，面板从左侧 128 开始，右边的精选栏宽 500、距右 64。窄屏居中，面板宽度为窗口宽减 32，最大 430。
- [站点资源映射](../../../phoenix/src/app/resources.ts) 在元信息就绪前隐藏访客本地时间线。若 `policies.ltlAvailable` 或 `clientOptions.showTimelineForVisitor` 为 false，时间线保持关闭。开启时显示高 350 的虚拟列表，点击 `guest-new` 合并待显示的新帖并返回顶部。精选使用独立公开接口。统计关闭时[客户端](../../../phoenix/src/camp/index.ts)跳过 stats 请求，统计服务暂时不可用时仍采用站点下发的访客策略。
- 精选只展示公开且未删除、未隐藏的帖子，过滤受限引用与回复。内容警告及敏感频道需要主动展开，切后台后重新收起。正文超过 200 时底部 64 渐隐，最多显示四份附件和十六种回应。附件沿用媒体组件的敏感遮罩和预览。重复滚动的第二份卡片从辅助功能树隐藏。
- 既有授权、更新及切站点入口继续使用当前桌面流程。邀请制站点显示提示并保留通往站点注册页面的入口。

## 活跃用户

[VisitorChart.tsx](../../../phoenix/src/features/VisitorChart.tsx) 按 `components/MkVisitorDashboard.ActiveUsersChart.vue` 使用公开的 `charts/active-users` 数据。仅在站点允许访客活动统计时挂载，首个前台绘制帧请求 `{ limit: 30, span: "day" }`。每次挂载只读取一次，后台暂停动画，唤回沿用已有数据。失败后可在面板中重试。离开页面或切换站点后，迟到响应不再写入界面。

- 图表仅绘制 `read`。今日在前的数组按本地日历逐日回推，最右为今天，最多 30 天。Y 轴上界至少为 10。面板内边距 20，绘图区宽高比 2.5，柱宽为每日间距的一半。颜色跟随主题。原生 Canvas 绘制网格、日期、圆角柱和选中竖线，系统要求减少动效时直接显示最终高度。
- `guest-chart` 可由鼠标悬停、点击或 Tab 聚焦。左右方向键逐日移动，Home 和 End 跳至首尾，Esc 收起数字提示 `guest-chart-value`。读屏可读取当前日期与人数，并通过前一天、后一天操作切换。失败重试使用 `guest-chart-retry`。
- [图表头测](../../../phoenix/src/features/VisitorChart.test.ts) 使用统一的 30 日样本，最左 1 人、最右 42 人。面板宽 430 时绘图区为 390×156，窗口宽 390 时绘图区宽 318。悬停显示数值，键盘按 Home、右方向、End、左方向依次读到 1、13、42、15 人。禁用活动统计时请求数为 0，首次挂载处于后台时延迟到前台，切后台 65 秒再唤回不增加请求。无数据、无效数据重试和重新登录前的迟到响应均有独立覆盖。

## 时钟与实测

NSH 原生 `AnimatedValue` 负责逐帧位移。首轮 30 秒从 0 移至 `-(主列高度 + 16 + 128)`，随后每 30 秒从 -128 移至相同终点。悬停卡片、焦点进入、预览照片或进入后台时停止，恢复后按当前位置计算剩余时长。减少动态效果、内容未溢出或窄屏时不启动循环。

2026-12-15，Windows 上 NSH 0.9.0 独立 headless 副本。使用真实 App、模拟网络、轻量 MFM 与原生模块替身，未开启桌面窗口。下面的坐标和时钟数据用于核对布局和滚动逻辑。实机字形、遮罩及合成帧由原生窗口验收覆盖。

| 开放注册时的 1440×900 位置 | x | y | 宽 | 高 |
| --- | ---: | ---: | ---: | ---: |
| 注册 | 160 | 287 | 366 | 42 |
| 登录 | 160 | 339 | 366 | 42 |
| 统计 | 128 | 429 | 430 | 72 |
| 访客列表 | 128 | 561 | 430 | 350 |

使用 `verify/layout-posts.mjs` 的 13 条合成精选帖。主列稳定高度 1672，首程终点 -1816。悬停冻结于 -150.33，展开警告后两列同步增高到 1691，收起恢复为 1672。移开从 -150.33 续播，随后进入循环。切到后台 35 秒前后位移均为 -377.45。原生验证可使用 `guest-featured-featured0`、`guest-cw-featured2`、`guest-media-featuredemo770`，副本将 `guest-` 前缀替换为 `guest-loop-`。

## 复验

在 `phoenix/` 运行以下命令。独立副本的欢迎页 11 项、图表 7 项、资源 3 项、客户端 17 项和登录取消 1 项均通过。接入图表后复跑了欢迎页和客户端两组。TypeScript noEmit 无诊断。

```sh
nsh test src/features/Welcome.test.ts -j 1
nsh test src/features/VisitorChart.test.ts -j 1
nsh test src/app/resources.test.ts -j 1
nsh test src/camp/client.test.ts -j 1
nsh test App.test.tsx --filter 'cancels browser login' -j 1
```

本机证据保留在 `artifacts/phoenix/platform-check/m5/welcome-1797281515168/`。图表接入后的报告为 `chart.xml`、`chart-welcome.xml`、`chart-client.xml`、`chart-types.log`。此前的资源与登录检查见 `resources.xml`、`login.xml`。可在该目录运行 `pwsh -File ./motion.ps1`，只为隔离副本加入时钟日志，结果写入 `motion.log` 和 `motion.xml`。

## 原生精选卡片

[Web 参照](../../../benchmarks/archive/2026-12-14/client/layout-welcome/web.json)和 [Windows 实窗](../../../benchmarks/archive/2026-12-14/client/layout-welcome/windows.json)使用同一组 13 条精选帖。回环服务在测试副本内记录主列卡片的布局，包含滚动遮罩之外的行。比较横向位置、宽度和高度，滚动距离单独检查。滚动条目使用右对齐的富文本，图库按卡片内宽约束横向列表。回应使用 Web 默认中等尺寸，按钮高度 42，访客背景透明。内容预警按钮伸展至整行。

Windows 150% 实测三张带图卡片的宽度均为 282，左边界 1094。单图、横向图库、横幅的高度分别为 311.33、220.67、145.33，Web 为 310.89、220.89、144.88。全部 13 张卡片的最大横向偏差为 1.36，最大高度差为 3.22。登录、注册位置及大小的最大差值为 0.34。30 天记录中有一日为 0，原生与网页两种尺寸均检出 29 根柱。测试覆盖预警展开和收起、图片预览返回、游客滚动与热更新。
