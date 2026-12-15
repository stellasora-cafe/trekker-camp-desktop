# Phoenix 与营地 Web 的同内容对照

2026-12-15，NSH 0.9.0，Windows 11 原生窗口和 Ubuntu 24.04 GTK（Xvfb、软件 GL）。[数据与测试结果](../../../benchmarks/archive/2026-12-14/client/layout-complete/)保留三端布局、原生用例、静态更新和断线重连记录。该目录的 macOS 文件来自 headless 平台分支，缺少 AppKit 实机截图。

## 比较对象

- [共享样本](../../../phoenix/verify/layout-posts.mjs) 提供同一批作者、时间、头像和帖子。首帖含 ruby、加粗、嵌套动画、话题、本人提及和月亮 emoji，第二帖含引用、链接、未解析预览，第三帖带内容警告。本人头像和昵称在隔离浏览器内覆盖，帖子和通知响应只在测试环境覆盖。
- [本地 Web](../../../phoenix/verify/web-reference.mjs) 打开真实营地页面。浏览器只允许 localhost:3000 和页面内资源。编辑器填入相同中日文。两套 NSH 原生后端从回环站点加载四个 MiSans WOFF2 和 Twemoji。Windows 150% 缩放，Linux 与 Web 100%。窗口为 1440×900 和 900×640 逻辑点。
- 布局读取 Web 元素的 getBoundingClientRect 和 NSH 的 app.layout。下表前三个数字为从屏幕顶端到卡片起点的距离。比较时保留有符号差值。输入框分别由 CSS 内边距和原生编辑控件包围，表格比较整个弹窗外框。

|实现|第一张|第二张|第三张|预览高度|弹窗宽 × 高|弹窗左上角|
|---|---:|---:|---:|---:|---:|---|
|Web|75|230.59|522.83|98|520 × 269|460,32 或 190,32|
|Windows|75.33|230.67|524|98|520 × 269.33|460,32 或 190,32|
|Linux|75|230|523|98|520 × 269|460,32 或 190,32|

首卡在两种窗口下的横坐标和宽度分别是 274、792 与 104、772。宽屏发帖按钮起点 y=788，窄屏 y=510。窄屏侧栏提供独立小工具入口与个人菜单。内容警告文字下方的按钮展开后保留在原位，正文、附件及预览显示在按钮下方。

两种尺寸下，未读数量徽标相对 Web 的位置和尺寸偏差均为 0。宽屏右侧通知卡片的横坐标、纵坐标、宽度和高度差，Windows 为 +0.33、+1.74、−0.33、+1.44，Linux 为 0、+1.41、0、+1.11 逻辑点。趋势图按时间从左向右显示，较新的高值在右侧。对照两处取样点的曲线高度，Windows 两处均向下 2 像素，Linux 两处均向下 1 像素。详见 [Windows 数据](../../../benchmarks/archive/2026-12-14/client/layout-complete/windows.json)和 [Linux 数据](../../../benchmarks/archive/2026-12-14/client/layout-complete/linux.json)。

## 像素和动效

[比较程序](../../../phoenix/verify/layout.mjs) 将 Windows 截图按逻辑分辨率采样，记录三个 RGB 通道中最大绝对差大于 16 的像素占比。阅读区域取首卡左上角至第三张卡片末尾，超过视窗的部分截断。发帖区域取 Web 弹窗外框。动画数字为相隔约 350 ms 的两个原生画面中，首帖动画文字 160×34 区域内超过同一阈值的像素数。各次取景没有锁定动画相位。

|后端|窗口|阅读差异|发帖差异|动画变化像素|
|---|---|---:|---:|---:|
|Windows|1440×900|3.67%|4.02%|1062|
|Windows|900×640|3.76%|4.03%|994|
|Linux|1440×900|3.72%|3.81%|1075|
|Linux|900×640|3.82%|3.82%|925|

两端浅色卡片取色为 `#ffffff`，深色为 `#1f2336`。窗口控制区保留原生最小化、最大化和关闭按钮。差异包括字体栅格化、基线、动画相位、可编辑输入区和系统按钮。采样区域有大量单色背景，此处的差异比例不用于计算全客户端还原率。[MFM 原生帧报告](mfm.md)分别覆盖静态区域、复杂嵌套和 GIF。

本机证据位于 `artifacts/phoenix/` 的 `web-layout-1797274948950`、`native-1797275818983` 和 `linux-client-1797276760660`。对应的 `feed`、`motion`、`dark`、`detail`、`compose`、`widgets` 与 `hot` 截图保留在本机。当前对照覆盖上述窗口、内容和交互。macOS 字体、动效、输入法及窗口行为需要真实 macOS 会话。

## 图片与预览

[附件组件](../../../phoenix/src/features/Media.tsx)按 MkMediaList 的可用宽度、窗口高度与文件比例计算单图尺寸。多张图共享一条横向轨道，宽度上限为可用宽度的 85%，间距 8，顶部保留 ALT、GIF 和敏感内容标志。[图片预览](../../../phoenix/src/features/MediaViewer.tsx)从点击的缩略图位置以 200 ms 展开，在原生窗口内支持缩放、移动、左右键选择、水平拖动切图、竖直拖动退出与 Esc。横移时最多挂载相邻的两张图，300 ms 动画结束后释放旧图。开启减少动态效果后直接切换。敏感图片等待单独确认，确认前不装载大图或显示文件名、描述及菜单。离开页面或隐藏窗口会解除预览。

[Web 参照](../../../benchmarks/archive/2026-12-14/client/layout-gallery/web.json)取自 Chromium 真实页面。读图比较了单方图、连续五张异形图片和单张横幅。每个原生窗口测量这七个附件相对卡片的坐标及尺寸，另以标记图片的深绿色边界检测实际预览像素。1440×900 的预览内容为 (305, 40, 830, 830)，900×640 为 (165, 40, 570, 570)，Windows、Linux、Web 测得的四条边均重合。宽屏单方图的附件区域为 656×360，窄屏 636×320，图像自身保持比例，剩余区域显示斜纹。

|后端|窗口|附件最大偏差，逻辑点|多图带差异|预览原图区域差异|整个预览窗口差异|
|---|---|---:|---:|---:|---:|
|[Windows](../../../benchmarks/archive/2026-12-14/client/layout-gallery/windows.json)|1440×900|0.41|2.75%|0.22%|1.89%|
|Windows|900×640|0.33|2.94%|0.31%|3.20%|
|[Linux](../../../benchmarks/archive/2026-12-14/client/layout-gallery/linux.json)|1440×900|0.59|2.64%|0.00%|1.56%|
|Linux|900×640|0.59|2.84%|0.00%|3.14%|

像素采用上节的阈值，保留两位小数。各窗口独立滚动，仅比较多图带时对齐首图的垂直起点，偏移依次为 92、2、94、4 个像素。预览窗口按原坐标比较。图片翻页、放大、遮罩、主动显示和返回由 [Windows](../../../benchmarks/archive/2026-12-14/client/layout-gallery/windows.xml) 与 [GTK](../../../benchmarks/archive/2026-12-14/client/layout-gallery/linux.xml) 真窗口复验。五项[定向测试](../../../benchmarks/archive/2026-12-14/client/layout-gallery/gallery.xml)补充窗口缩放、拖动、菜单和资源释放。原始截图为本机 `artifacts/phoenix/web-layout-1797278756205`、`native-1797279235730` 与 `linux-client-1797279318590` 下的 carousel、photo、zoom、masked 系列，Web 采集前两种。

## 双尺寸复验与静态资源更新

同内容参照来自 [Web 浏览器](../../../benchmarks/archive/2026-12-14/client/layout-final/web.json)。[Windows 150%](../../../benchmarks/archive/2026-12-14/client/layout-final/windows.json) 和 [GTK 100%](../../../benchmarks/archive/2026-12-14/client/layout-final/linux.json) 均运行 1440×900 和 900×640 的原生窗口。布局以逻辑像素计算。表中数对按宽屏、窄屏排列。头像、字形光栅化和动效相位会影响画面差异。色差取每像素 RGB 三通道绝对差的最大值，范围 0–255。区域比较列出超过 16 的像素百分比。

|观察项|Windows|Linux|
|---|---:|---:|
|欢迎页信息区差异像素|5.16% / 5.14%|3.55% / 3.45%|
|阅读区差异像素|3.67% / 3.75%|3.72% / 3.80%|
|编辑区差异像素|3.41% / 3.42%|3.62% / 3.63%|
|三张阅读卡顶部最大偏差|1.17 / 1.17|0.59 / 0.59|
|两个注音字形水平中心及间距最大偏差|0.5 / 0.5|0.5 / 0.5|
|访客图表实测非零柱数，Web 为 29|29 / 29|29 / 29|
|按原图比例显示时四边最大偏差|0 / 0|0 / 0|
|欢迎页图标更新前后色差超过 64 的像素|94.02% / 91.51%|94.30% / 92.10%|

欢迎页大屏的 13 张精选卡片与纵向滚动单独比较。Windows 和 GTK 的最大高度差分别为 3.22、3.89，最大横向位置差为 1.36、2.36。三张带图卡片宽度均为 282，左边缘 1094。GTK 上单图、图库、横幅高度分别为 311、221、145。参见[访客交互和卡片](welcome.md)。

[实测程序](../../../phoenix/verify/layout.mjs)取窗口内的图标区域和两次不同时间的轮播区域，检查图形已变化。Windows、GTK 的轮播两帧分别有 91,317、111,951 个像素色差超过 16，Web 为 74,760。窗口测试还覆盖普通阅读模式动效、折叠、遮罩、放大预览和明暗主题。测试通过意味着这些区域的测量值均在脚本阈值内。原图保存在本机 `artifacts/phoenix/web-layout-1797283788138`、`native-1797283255083` 和 `linux-client-1797286880711`。

## 新帖按钮与操作反馈

[StreamingTimeline](../../../phoenix/src/features/StreamingTimeline.tsx) 对照 `MkStreamingNotesTimeline.vue`、`MkVisitorDashboard.vue` 和 `frontend-shared/js/scroll.ts`。首页和访客时间线停在顶部时直接显示新帖。离开顶部后原帖保持原位，按钮固定显示“新帖子”，点击或滚回顶部后清空队列。频道、天线与列表使用同一按钮。背景为 2 和 4 逻辑像素的两层渐变模糊，透明部分可点穿。新插入卡片按 Web 采用 700 ms 位移和淡入，缓动为 `[0.23, 1, 0.32, 1]`。重用已读卡片时不重复播放。

[发送](../../../phoenix/src/features/Composer.tsx)按 `MkPostForm.vue` 与 `MkPostFormDialog.vue` 处理。发送中按钮显示三点，成功时勾随窗口上移收起。普通发帖、回复和中断回执匹配均没有独立的成功提示。重新打开编辑器时对应草稿已清理。

[窗口反馈](../../../phoenix/src/features/CampView.tsx)共用 [Feedback](../../../phoenix/src/ui/Feedback.tsx)。转发按 `MkToast.vue` 在窗口上方水平居中，距顶 66。显示 4 秒后用 300 ms 收起。按 Web 调用 `os.apiWithDialog` 或 `promiseDialog` 的操作使用居中的 96 × 96 等待框，成功图标 1 秒后收起。断线与签名更新就绪共用 `MkOfflineGate.vue` 对应的底部状态区，距底 16。单独的 WebSocket 重连不会弹出提示。编辑器内的发送错误保留原文。

|实测场景|Windows 11，150%|Linux GTK，100%|
|---|---|---|
|窗口 1440 × 900，转发提示中心 x|720|720|
|窗口 900 × 640，转发提示中心 x|450|450|
|36 条连续推送，按钮绘制中心 x，宽窗 / 窄窗|670.5 / 490.5|670 / 490|
|按钮与列表顶部间距|10|10|
|同内容阅读区与 Web 的差异像素占比，宽窗 / 窄窗|3.67% / 3.71%|3.72% / 3.76%|
|同内容编辑区与 Web 的差异像素占比，宽窗 / 窄窗|3.41% / 3.42%|3.62% / 3.63%|

[窗口几何](../../../benchmarks/archive/2026-12-14/client/web-feedback/notices.json)包含可重试错误、转发提示、首页与频道的实时推送。实际颜色边界与上层布局各自测量，窗口坐标按逻辑像素统计。Web 按钮尺寸为 81.75 × 29，Windows 取整后为 82 × 28.67，Linux 为 82 × 29。参见 [Web](../../../benchmarks/archive/2026-12-14/client/navigation/web.json)、[Windows](../../../benchmarks/archive/2026-12-14/client/web-feedback/windows.json)、[Linux](../../../benchmarks/archive/2026-12-14/client/web-feedback/linux.json)和[交互回归](../../../benchmarks/archive/2026-12-14/client/web-feedback/app.xml)。

本机原始截图位于 `artifacts/phoenix/` 下的 `web-layout-1797294627496`、`native-1797299943273`、`linux-client-1797299779462` 与 `site-client-1797300141323`。按尺寸查看 after-send、new-notes、notice 三组截图，实际双账号交互见 live-new-notes.png 和 live-channel-burst.png。

## 设置和偏好

[逐页对照](../PAGES.md)列出设置、主题、状态栏、游戏目录、二维码、Deck 和表情输入的实机截图与测试记录。主题选择页复用同一组件树和色板。Windows 150% 缩放截图为 2160 × 1350，GTK 96 DPI 截图为 1440 × 900。两张图的可用中栏左边界均为 250 逻辑像素，设置搜索框约从 282 开始，主题面板约从 566 开始。测试分别检查搜索框和详情的布局区间互不覆盖、页面头部留白和方向键跳转。日期进度、设备字体、图标栅格和自绘窗口按钮按所在系统实际显示。
