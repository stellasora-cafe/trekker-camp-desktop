# 外部主题安装

## 路由与权限

`phoenix/src/features/ExtensionInstaller.tsx` 导出 `extensionTitle(path)` 和 `ExtensionInstaller({ app, path })`。登录后，从站内链接进入 `/install-extensions` 或历史拼写 `/install-extentions`，页名为「从外部站点安装」。两条路径读取同一组 `url` 和 `hash` 查询参数。缺少任一值会显示「缺少参数」，不会请求资源。

依据为营地 Web 的 `packages/frontend/src/router.definition.ts`、`pages/install-extensions.vue`、`components/MkExtensionInstaller.vue`、`theme.ts`、`packages/frontend-shared/js/theme-code.ts` 和 `locales/zh-CN.yml`。主控制器负责登录态、路由与返回栈。切换账号、站点、页面或卸载后，组件丢弃迟到响应，清理自动返回定时器。

## 数据与操作

`phoenix/src/camp/extension-installer.ts` 导出的 `createExtensionInstaller(call)` 提供 `app.extensionInstaller().fetch(url, hash)`。请求通过当前登录站点的 `fetch-external-resources`，请求体为 `{ url, hash }`，返回 `{ type, data }`。桌面无需扩大网络白名单。后端 `packages/backend/src/server/api/endpoints/fetch-external-resources.ts` 要求登录，按每小时 50 次限流。

服务端校验后，桌面用 NSH 标准模块 `crypto.createHash("sha512")` 再算一次 UTF-8 摘要。只把 CRLF 转为 LF，与查询参数中的十六进制摘要严格比较。显示的主题代码保留原始换行。无效响应、摘要不符、未知类型、主题解析错误和重复安装沿用 Web 对应的中文提示。校验失败时不展示安装入口。

主题沿用 `src/app/themes.ts` 的 `parseTheme` 和 `installTheme`。确认页默认展开元数据，列出名称、作者、基本配色方案、可打开的参考端点与完整性检查结果。主题代码按需展开为可选文本。取消直接返回，点击安装才写入当前账号的 `ui.themes.installed`，当前配色保持不变。成功使用共用对话框，三秒后仍在原页时自动返回。重复 ID 会显示「此主题已经安装」。

插件交给系统浏览器中的同一营地站点处理。只打开规范路径 `/install-extensions` 并保留查询参数，沿用站点的 AiScript 权限、确认和存储。桌面没有增加插件解释器，不执行来源脚本，也不把脚本文本放入跳转链接。浏览器登录状态独立于桌面。

## 动效与验证

Web 背景来自 `PageWithAnimBg.vue` 和 `MkAnimBg.fragment.glsl`。桌面以三个 Canvas 径向色块和原生位移动画近似其配色和漂移周期。隐藏、被覆盖或启用减少动画时停止动画。未实现原 WebGL 的逐像素噪声扭曲。确认和失败面板使用现有 `FadeIn`，元数据与主题代码复用 `Folder`。

主 Agent 在 Windows 运行 `nsh test src/features/ExtensionInstaller.test.ts -j 1`。报告 `artifacts/phoenix/logs/complete-extensions.xml` 记录 4/4 通过，日志为 `complete-extensions.log`。用例从真实 NoteCard 的站内链接进入，使用本地合成响应和独立计算的 SHA-512 样本。覆盖两种路由拼写、CRLF、客户端摘要不一致、服务器校验失败、缺参、展开源代码、取消、点击后一次安装、三秒返回、重复安装和插件跳转。测试未抓取第三方内容、操作真实账户或执行插件。无界面交互测试启用了减少动画，实窗背景及跨平台视觉差异未在这组测试中测量。
