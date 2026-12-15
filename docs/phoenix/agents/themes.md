# 原生主题编辑器

## 接口与交互

[ThemeEditor.tsx](../../../phoenix/src/features/ThemeEditor.tsx) 对照营地 Web 的 `pages/theme-editor.vue`、`pages/preview.vue`、`components/MkPreview.vue` 与 `ui/_common_/ThemePreviewing.vue`。由「设置 → 主题 → 制作主题」打开 `/theme-editor`，共用页头标题「主题编辑器」。`ThemeEditorActions` 提供「预览」和「另存为」，`ThemeEditor` 显示编辑区域。页头和正文按应用实例共享弹窗状态，退出页面时释放。

- [编辑逻辑](../../../phoenix/src/app/themeEditor.ts) 复用 [主题模块](../../../phoenix/src/app/themes.ts) 的明暗基础属性、取色、校验、安装和选择。按 Web 创建临时 ID、名称和作者。预置 16 种背景、8 种强调色和 7 组明暗文字色。切换明暗基础时替换基础属性，保留原有强调色、常量及配对的文字颜色。每次修改使用新的主题对象，以便按对象缓存的渲染颜色及时更新。
- 选色与代码「应用」即时更新当前窗口的临时预览。「还原」恢复已选主题，同时保留供继续编辑的草稿。离开页面时自动归还本页的临时预览。Web 的 `use-leave-guard.ts` 没有生效的离开确认。
- 编辑代码区使用原生 NSH Editor。通过编辑器的复制粘贴导入导出 JSON5，按「应用」才更新预览，语法和主题属性均先校验。保存时打开名称输入框，每次「另存为」分配新 ID，可填写描述。保存成功显示 Web 文案「名称 已安装」。使用现有账号偏好保存到主题所属明暗模式，保留设备模式同步。若保存了与当前模式不同的主题，可在对应模式中查看。
- 页面预览以原生对话框承载 Web 的示例，提供文本、开关、按钮、MFM、菜单、对话框、表单和网盘选择。示例使用目前的单选网盘图片选择器，选择不会添加到发帖草稿。Web 的示例页面原文使用英语，桌面端保持相同文案。

## 验证

主流程的 TypeScript 检查通过，见 `artifacts/phoenix/logs/tsc-port9.log`。Windows NSH 0.9.0 headless 执行 [ThemeEditor.test.ts](../../../phoenix/src/features/ThemeEditor.test.ts)，`artifacts/phoenix/logs/last-theme.xml` 记录 4/4 项通过，耗时 4.1 秒。

1. 对照色板数量、切换基础色后的配对、常量引用、JSON5 往返及错误引用拒绝。
2. 1440 宽窗口从主题设置进入，选色和还原后核对持久化状态，取消首次命名，再另存带描述的主题并返回检查安装列表。
3. 编辑器应用、键盘清空、无效主题反馈、撤销、再应用与离开，已安装主题保持不变。
4. 900 宽窗口使用预览示例的文本输入、开关、菜单、对话框及关闭。

测试使用本地合成账号和网络响应。本轮未读写系统剪贴板，未单独核验预览中的网盘选择与示例表单。
