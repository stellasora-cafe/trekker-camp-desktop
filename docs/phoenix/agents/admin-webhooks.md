# Phoenix 系统 Webhook 与举报通知

## 入口与权限

- 「控制面板 → 设置 → Webhook」打开 `/admin/system-webhook`，页面标题为 SystemWebhook。
- 「控制面板 → 举报 → 通知设置」打开 `/admin/abuse-report-notification-recipient`。
- 两组端点都要求管理员或监察员。营地的 `AuthenticateService.ts` 为 desktop-v1 客户端设备会话返回登录用户、空应用令牌和会话 ID。`ApiCallService.ts` 根据该登录状态检查 secure 及 requireModerator。桌面复用当前会话，退出路由或切换账号后丢弃异步结果。

## Web 对照

- `pages/admin/system-webhook.vue`、`system-webhook.item.vue` 和 `components/MkSystemWebhookEditor.vue` 的折叠列表按 ID 排序，显示网址、最后发送时间、暂停、待发送及响应状态。200、201、204 显示成功。450 × 590 弹窗支持名称、URL、密钥、五种事件和启用开关。新建时默认开启所有事件。编辑时才显示测试按钮，须先启用 Webhook 和对应事件。每次按下测试按钮时使用表单当时的 URL 与密钥，调用 `admin/system-webhook/test` 并显示原有等待对话框。
- `pages/admin/abuse-report/notification-recipient.vue`、`notification-recipient.item.vue` 与 `notification-recipient.editor.vue` 的通知列表按方式与 ID 排序，通知类型或区分大小写的名称关键字任意命中即显示。400 × 490 编辑器按每页 100 人查询本地管理员及监察员，新建默认选中邮箱与第一位候选。选择 Webhook 后可嵌套新建或修改，成功重新读取列表并选中，取消保留原表单。仅向 `admin/abuse-report/notification-recipient` 提交所选方式对应的 ID。用户邮箱是否已验证由后端判断。
- 两页按 Web 仅在删除前确认。列表接收服务端响应后仅保留渲染字段，丢弃密钥及未使用的用户资料。密钥经编辑时的 show 请求载入，仅在当前表单使用。客户端不持久化表单，不直接访问 Webhook 目标。

## 复验

在 `phoenix` 目录执行 `nsh test src/features/AdministrationWebhook.test.ts -j 1`。全部请求由本机合成夹具拦截，示例 URL 使用 example.invalid。检查管理权限、列表精简、方式与关键字筛选、创建、修改、删除确认与取消、主动测试、通知人分页、嵌套编辑和草稿留存。无真实站点请求、邮件或 Webhook 投递。

主任务统一运行结果为 6/6 通过，主入口权限检查通过。JUnit 报告在 `artifacts/phoenix/logs/complete-webhooks.xml`。四项覆盖了真实 App 导航和表单交互，两项直接检查接口数据与权限。
