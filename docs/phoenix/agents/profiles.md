# 设置的配置文件

## Web 对照与账号边界

- 页面按营地 `packages/frontend/src/preferences/utility.ts`、`preferences/manager.ts`、`preferences/def.ts`、`preferences.ts`、`pages/settings/index.vue` 与 `pages/settings/profiles.vue` 实现。设置目录的「设置的配置文件」打开当前配置菜单。「重命名」为此设备命名，首次打开「自动备份」时立即建立同名备份。更名后保留旧备份。「从备份恢复」读取列表，选中并按 OK 才请求该项。管理页按名字展开，在「删除」时使用站点原有等待对话框。
- [菜单和管理页](../../../phoenix/src/features/PreferenceProfiles.tsx) 提供 `PreferenceProfileMenu` 和 `PreferenceProfiles`。原生路由为 `/settings/profiles`。文件导入只通过 NSH Picker 用户选取的文件字节读取。文件名采用配置名或 ID 和 `.misskeypreferences` 扩展名。[导出模块](../../../phoenix/ext/phoenix-native/src/profiles.rs) 的 `PhoenixProfiles.save` 接收建议文件名和 JSON，保存位置由系统对话框选择，取消时不写入。
- [协议](../../../phoenix/src/camp/preferenceProfiles.ts) 在账号认证下调用 `i/registry/keys`、`get`、`set`、`remove`，固定 scope 为 `["client","preferences","backups"]`，沿用当前站点账号域。只接受 `type = main` 且包含 ID、版本、修改时间、名称和合法三元组的配置文件。仅明确的 `NO_SUCH_KEY` 视作缺少该项。
- [本地会话](../../../phoenix/src/app/preferenceProfiles.ts) 按站点和账号分开保存来源配置、尚未映射的值、备份关联与自动备份开关。新建、导入和恢复后默认关闭自动备份，需用户主动打开。每三分钟仅在前台在线且有修改时备份。切换用户、撤销授权、关闭客户端会清除原会话定时器，异步结果提交前重新核对账号和客户端，HTTP 沿用原会话的取消信号。

## 保留策略

完整保留源文件的顶层字段和 `[scope, value, meta]` 记录。先选本站本账号覆盖项，再选本站记录，通用项还可读全局默认值。仅在能无损表示时替换对应的 value。设备专有项、其他账号、其他站点、未实现的字段、无法完整表示的导航项目和同步元数据原样保留。原生设置生效范围包含常用动效、发帖、媒体、回应、心链、导航、主题、提示音、状态栏、表情托盘与选择器、Deck 列间距和对齐。Web 的完整 Deck 布局、插件、组件等留在源配置中，仍可由原站编辑。桌面私有选项、登录凭据和本地历史不加入新建的 Web 配置。导入带有表情同步标记的备份不会自动写入独立的逐项同步域。

写入前再次读取目标完整内容。新名字要求目标为空，已恢复的云备份要求与本地基线一致。遇到同名异内容、远端已修改或已删除时停用该配置的自动备份，提示恢复或更名。原文未改时跳过写入。当前站点没有条件式写入 API，两个设备同时在读后写前修改同名记录时仍有竞态。NSH Storage 共享容量为 5 MB，保存失败时保持原本地配置。

## 回归证据

主流程 TypeScript 检查通过。[PreferenceProfiles.test.ts](../../../phoenix/src/features/PreferenceProfiles.test.ts) 在 Windows 上由 NSH headless 运行，`prefs-profiles2` 日志记录 6/6 通过，耗时 5.5 秒。

- 从客户端设置菜单命名、启用备份和停用，核对实际请求体、scope 和服务器限定的表情托盘记录。
- 按账号优先级恢复备份，保留不兼容的导航项、其他账号、同步元数据和 Web 新字段。
- 通过 NSH 文件选择夹具导入，点击导出，在原生模块边界比对完整 JSON 和建议文件名。无效导入不改变当前配置。
- 使用 NSH 手动时钟前进三分钟，核对未改动时跳过写入、修改动效后只写当前账号的记录，以及登出后不再发起读写。
- 核对空备份提示、管理页折叠项和单项删除。
- 覆盖新配置撞名、其他设备更新、远端已删除、授权失效及 JSON 对象键顺序变化。

所有网络请求均由本地夹具回答，未读写真实营地账号。导出用例替换了 `PhoenixProfiles.save`，未操作用户的系统保存窗口或真实文件。
