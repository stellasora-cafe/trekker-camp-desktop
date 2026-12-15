# Phoenix 管理工具

`features/Administration.tsx` 通过 `administrationTitle(path)` 和 `Administration({ app, path })` 接到原生浏览区。接口在 `camp/administration.ts`，使用 `createAdministration(call)` 和登录态的 `/api/client/`。切换站点、路径或账号时丢弃旧请求的结果。适配 Web 的 `apiWithDialog` 操作复用应用等待层，删除、冻结等操作按原页面决定确认步骤。

## 路由和权限

依据 `packages/frontend/src/router.definition.ts`、`i.ts`、`pages/admin/`、`pages/admin-user.vue`、`pages/admin-file.root.vue`、`components/MkAbuseReport.vue`、`MkInviteCode.vue`、`pages/custom-emojis-manager.vue`、`pages/avatar-decorations.vue` 及各自编辑弹窗。接口逐项核对 `packages/backend/src/server/api/endpoints/`，策略来自 `ApiCallService.ts` 和端点自身的角色限制。

| 桌面路径 | 功能与接口 |
| --- | --- |
| `/admin`、`/admin/overview` | 监察员或管理员可见控制面板。查找本地魔王或文件、按注册状态显示生成邀请码、显示未结举报提示。面板读取统计、活跃用户、监察员与新注册魔王。 |
| `/admin/users`、`/admin/user/:userId` | `admin/show-users` 本地检索与偏移分页。详情并行读取 `users/show` 和 `admin/show-user`，可手动保存管理笔记，确认冻结、解冻、清除头像和横幅。系统账户隐藏人工操作。可查看策略、按角色权限分配和取消分配、查看该用户文件。 |
| `/admin/files`、`/admin/file/:fileId` | 按用户 ID 和 MIME 类型检索。双接口校验文件 ID，敏感缩略图默认隐藏。确认切换敏感标记或删除后提交 `drive/files/update` 或 `drive/files/delete`。 |
| `/admin/abuses` | 按状态及普通、心链分类查看 `admin/abuse-user-reports`，查看当事人、管理笔记与详情，提交普通案件的认可、驳回或其他结论。心链加密案件沿用站点审核页，界面和 API 都拒绝通过普通结案接口处理。 |
| `/admin/announcements` | 全站公告查询、创建、修改、删除、归档与取消归档。自动归档时间按本地时间输入，未改动时保留原记录的秒和毫秒。重新启用已过期公告时清除旧截止时间。 |
| `/admin/emojis`、`/custom-emojis-manager`、`/admin/emojis2` | 管理员或获 `canManageCustomEmojis` 策略的账号可使用独立工具。后台路径另需管理权限。支持本地上传、网盘选择、四种底色预览、编辑与删除、分类和标签检索、角色范围、批量分类、标签、许可与删除。beta 读取 `v2/admin/emoji/list` 的本地分页和角色对象，复用单项编辑器及批量菜单。 |
| `/admin/avatar-decorations`、`/avatar-decorations` | 管理员或获 `canManageAvatarDecorations` 策略的账号可使用独立工具。后台路径另需管理权限。分类、浅色与深色头像预览、新建、编辑及确认删除。仅有单项策略的用户保留原有角色限制，不请求管理员的角色列表。 |
| `/admin/invites` | 按状态和时间分页，按数量和可选有效日期生成、复制与移除。沿用 `admin/invite/create`、`admin/invite/list` 和 `invite/delete`。 |
| `/admin/roles`、`/admin/roles/:id` | 手动角色与条件角色分组。手动角色支持查看成员和期限。管理员或角色允许监察员管理成员时，支持分配、定时失效和菜单取消。删除角色仅限管理员并需确认。 |
| `/admin/devices` | 复用设置中的本账号登录设备页。 |
| `/admin/ads` | 全部、投递中、已过期三档，预览、创建、编辑和确认删除。按 Web 的星期位掩码提交，时间换算为毫秒。 |
| `/admin/modlog`、`/admin/database` | 仅管理员可见。按事件类型、监察员和文本筛选操作列表。数据库通过 `admin/get-table-stats` 按占用大小降序展示表名、大小和记录数。 |

## 管理概览

`/admin` 的“管理面板”打开 `/admin/overview`。依照 Web `pages/admin/overview.vue`、`overview.{stats,active-users,heatmap,retention,moderators,users}.vue` 和 `components/MkFoldableSection.vue`，`AdministrationOverview.tsx` 以最多 1000 像素的内容区显示六个可单独折叠的分区。宽度达到 816 像素时采用双栏，间距 16 像素。展开、收起用 500 毫秒的原生布局和透明度动画，保留图表选择与已有数据。加载后的信息卡淡入并从 90% 放大，数字在 500 毫秒内线性计数。减少动画时直接呈现最终值。

- Stats 读取 `stats`、`get-online-users-count` 和现有 `app.listEmojis()`，用本地用户与帖子总数减去 `charts/users`、`charts/notes` 的 `local.total[1]`。悬停差值显示“与前一日相比”。
- `AdministrationCharts.tsx` 的 Active users 使用 `charts/active-users` 的 7 天 `read`、`write`。两组独立的蓝绿柱按本地日期从旧到新排列，原生动画持续 1000 毫秒。三个图表均提供悬停、点击、焦点左右键、Home、End、Esc 和可访问性值。
- Heatmap 复用 `app.instance().heatmap` 的 `readWrite`、`local.inc`。按 `MkHeatmap.vue` 使用以周日为首日的日历，实际图宽小于 400、400 至 700、大于 700 像素时分别请求 10、25、50 周。按前三大数值的平均值归一化，零值透明，有值时最低 5% 不透明度。仅保留营地使用的 Active users 与 Notes。
- Retention rate 复用 `app.instance().retention`，按 `MkRetentionHeatmap.vue` 在 400、600 像素处切换 5、7、10 天，取最近的注册批次。第 0 天展示注册人数，后续按日期排序。提示显示该日日期、活跃人数与四舍五入百分比，空批次保留 `-%`。
- Moderators 按最后活动时间取最多 30 人。New users 按注册时间取 5 位本地魔王，前台每 60 秒刷新，离开页面和转入后台时停止定时器。按 `MkUserCardMini.vue` 与 `MkMiniChart.vue` 读取 `charts/user/notes` 的 17 天数据，跳过未结束的今天，展示最近 16 天的趋势。头像和新用户卡片均打开 `/admin/user/:id`。

## 保留的站点流程

- 用户凭据、密码和双因素重置、按邮箱查找、账号和全部用户文件删除、原始 IP 与 HTTP 头、心链审核证据、初始设置向导和验证码服务配置仍由站点处理。用户与文件详情不保存原始账户数据、请求头、存储访问键或 IP。管理日志只在本地展示操作者、类型和日期，舍弃可能含邀请码和敏感配置的原始载荷。
- beta 表情多行表格与批量文件注册、独立用户公告、文件的关联聊天详情保留原站能力。管理概览按本地营地业务展示，不请求联邦投递数据。

## 验证

在 `phoenix` 中运行 `nsh test src/features/Administration.test.ts -j 1`。用真实 `App.tsx` 与 `tests/fixtures.ts` 隔离请求。2026-12-15 主流程 16/16 通过，JUnit 结果见 `artifacts/phoenix/logs/pages-admin-final.xml`。覆盖权限与导航、账号管理、文件确认、普通及加密举报、公告与时间、表情和挂件、邀请、受限角色、日志投影与 V2 数据结构、广告时间与星期位。所有测试使用合成账号，未接触真实管理资料或执行线上管理请求。

2026-12-15 新增概览专项 `nsh test src/features/Administration.test.ts --filter overview -j 1`，2/2 通过，套件耗时 0.965 秒，见 `artifacts/phoenix/logs/extra-admin.xml`。固定日期覆盖闰年、跨周、零值、空批次、乱序日期和宽度分档。合成账号经 `nav-admin`、`admin-overview` 打开真实客户端页面，核对统计变化、读写双柱图数值、键盘焦点切换、热力来源选择和请求长度、留存比例、折叠重开不重复请求，以及监察员头像跳转详情。测试在 NSH 无界面运行，未访问实站，无三平台截图比对。

## 系统管理

- [角色与策略](role-editor.md)、[作业队列](job-queue.md)、[系统 Webhook 与举报通知](admin-webhooks.md)各自记录了入口、权限、请求和页面释放。全部管理入口见[路由对照](../ROUTES.md)。
- [页面字段表](../../../phoenix/src/features/AdministrationFields.ts)对照营地 `pages/admin/` 下的 settings、branding、moderation、verification-settings、email-settings、object-storage、security、external-services 和 performance。九页共 119 个字段位置。颜色取自 [MkColorInput 的原生实现](../../../phoenix/src/ui/ColorInput.tsx)，角色与品牌复用相同的色板、色相和十六进制输入。宽 240、高 144 的色板在弹出层布局时即占据实际高度。
- [原生表单](../../../phoenix/src/features/AdministrationSettings.tsx)按站点页面使用即时变更、独立分组提交或底栏保存。[接口](../../../phoenix/src/camp/admin-settings.ts)从 `admin/meta` 或验证服务响应中只投影当前表单的字段。配置有短信密钥时允许留空沿用。开放注册与后端的禁止注册字段互为反值，开启前沿用 Web 确认。短信测试先保存，邮件测试使用已经保存的设置。保存后通过 `app.refreshSite()` 刷新站点信息。
- [服务端设置](../../../benchmarks/archive/2026-12-14/client/pages/compact/settings.xml)覆盖权限、参数、分组、注册、邮件和短信。[品牌色](../../../benchmarks/archive/2026-12-14/client/pages/compact/aligned/color.xml)覆盖拖选、Esc 收起和保存后提交。均使用本地响应，没有发送邮件、短信或修改真实设置。
