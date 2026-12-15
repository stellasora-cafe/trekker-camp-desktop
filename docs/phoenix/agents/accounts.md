# 账户菜单与管理

## 入口

- 左下角头像菜单对照 Web `accounts.ts#getAccountMenu({ withExtraOperation: true })` 与 `ui/_common_/navbar.vue`。第一项「个人资料」保留 `profile-user` 和当前头像，分隔线后仅列出其他账户，接着是「添加账户」和「管理账户」。设置与登出保留在原有导航和设置页。
- 「管理账户」及设置中搜索「账户」或 `accounts` 可进入 `/settings/accounts`。按 Web `pages/settings/accounts.vue` 展示添加按钮与账户卡片。卡片使用 `MkUserCardMini.vue` 的 34 像素头像、名称、用户名和 30 像素趋势图。`charts/user/notes` 读取 17 个自然日，剔除当天后由旧到新绘制。点击卡片选择「切换」或「删除」。
- 「添加账户」子菜单含「现有的账户」和「注册账户」。按 Web `MkMenu.vue` 在悬停时展开，鼠标移开后保留 300 毫秒供指针进入子菜单。点击和键盘激活沿用同一展开动作，已展开时保持打开。现有账户使用当前客户端的浏览器设备授权，授权等待弹窗挂在 `Navigation` 顶层，支持重开浏览器和取消。注册沿用欢迎页，通过系统浏览器打开当前站点首页。

## 会话与数据

`Accounts.tsx` 读取 `app.accounts()` 和 `app.addingAccount()`，操作交给主控制器的 `addAccount`、`cancelAddAccount`、`reopenAddAccount`、`switchAccount` 和 `removeAccount`。

各账户的令牌保留在独立主机凭据槽内。公开账户卡片只保存 ID、用户名、显示名和移除查询串的头像地址。临时授权仅在本次运行中可切换。取消和失败均保留当前账户。切换时主控制器先验证目标身份，完成当前草稿保存后替换连接并恢复目标账户的草稿与偏好。「删除」按 Web 移除本机快捷登录，服务端设备授权由登录设备管理页另行撤销。

## 验收

在 Phoenix 目录运行 `nsh test src/features/Accounts.test.ts -j 1`。主 Agent 的 Windows 无界面报告 `artifacts/phoenix/logs/last-account4.xml` 记录 4/4 通过，耗时 6.9 秒。账户目录恢复及临时登录隔离测试 `artifacts/phoenix/logs/last-book.xml` 记录 2/2 通过。类型检查 `artifacts/phoenix/logs/tsc-port12.log` 通过。

1. 鼠标悬停展开添加菜单，点击已展开项后保持打开，移到相邻项后自动收起。重新展开后发起第二次授权，重新打开浏览器再取消，检查原账户和时间线仍保留。
2. 从设置搜索进入账户管理，检查卡片图表取数范围，注册只打开欢迎页地址。
3. 添加第二个合成账户，从头像菜单切换到它，再通过卡片切回原账户并移除第二个账户。验证两次切换未重复发起授权，普通存储中不包含合成令牌。
4. 对照 Web `MkPostForm.vue` 的账户选择与发布逻辑，保留账户 A 的时间线，仅在发帖框选择账户 B。合成服务记录一次 `notes/create`，校验请求只使用 B 的授权。返回时间线检查头像菜单，再次打开发帖框检查当前发帖账户为 A 且正文为空。

这些用例使用本地合成响应，未登录真实用户、撤销真实设备或操作生产站点。跨进程凭据恢复与多平台逐像素检查不在这组 UI 用例内。
