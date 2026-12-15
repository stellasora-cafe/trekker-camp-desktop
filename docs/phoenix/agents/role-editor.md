# Phoenix 原生角色编辑器

/admin/roles 的基本角色折叠面板、/admin/roles/new 和 /admin/roles/:id/edit 共用策略表。角色详情的「关于」复用只读表单。创建、编辑以及基本角色保存仅管理员可见，原先的成员管理与删除确认仍由角色详情处理。

## 对照与数据

- 营地 Web 的 pages/admin/roles.edit.vue、roles.editor.vue、roles.role.vue、roles.vue 提供布局、初始值、字段和操作。600 像素编辑区使用底部保存栏，色盘由 NSH 的 ColorPicker 实现。保存使用已有等待对话框，成功后进入详情。更新时先等接口成功，失败时保留输入。
- RolesEditorFormula.vue 提供 18 个可选条件，排除了远程用户。修改类型保留该节点 ID。时间默认 86400 秒，计数默认 10。与、或组支持增删和跨组拖放，非条件嵌套单个节点。拖动使用原生 pan、测量和布局动画，遵循减少动态效果。手动角色选项来自 admin/roles/list，随当前表单释放。
- roles.policy-editor.vue 及 roles.policy-editor.folder.vue 提供 39 个可见策略、顺序、搜索、值摘要和优先级。meta 提供基本值及服务器文件大小。单角色按 useDefault、priority、value 编辑，基本角色按原值提交。未展示的策略、已有优先级和 preserveAssignmentOnMoveAccount 原样保留。
- 角色详情由 admin/roles/show 获取，核对 ID 后仅保留编辑字段。admin/roles/create、admin/roles/update、admin/roles/update-default-policies 只在管理员按下保存后发出。无联邦请求。

## 验证

在 phoenix 下执行 `nsh test src/features/AdministrationRole.test.ts -j 1`。主任务类型检查通过，六项合成用例全部通过，报告 `artifacts/phoenix/logs/complete-roles.xml`。覆盖公式嵌套移动与循环拒绝、候选与默认值、策略搜索和继承、手动角色筛选、错误 ID、完整 App 内创建、修改以及基本角色更新。未连接真实管理站点。测试验证了拖放的数据变化，公式拖放未用实机指针逐项复核。角色与品牌都使用[共用颜色输入框](../../../phoenix/src/ui/ColorInput.tsx)。Windows 在 150% 缩放下验证色板、色相条与色值输入框上下分离，Esc 关闭。品牌页合成用例从色板拖选颜色，保存前未提交，保存后核对服务器字段。
