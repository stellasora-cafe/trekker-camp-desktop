# 注册表

## 页面与协议

- [原生页面](../../../phoenix/src/features/Registry.tsx) 对照 Web 的 `pages/registry.vue`、`pages/registry.keys.vue`、`pages/registry.value.vue` 和 `router.definition.ts`。入口是「设置 → 其他 → 注册表」。`registryTitle(path)` 由通用页头使用，`Registry` 显示独立的滚动区域。按域列出范围，空范围显示 `(root)`，进入范围后按名称排序并在右侧标记类型。点击键时才获取该键的值。
- [账号请求](../../../phoenix/src/camp/registry.ts) 通过 `app.registry()` 使用登录会话。索引、键列表、单键读取分别调用 `i/registry/scopes-with-domain`、`i/registry/keys-with-type` 和 `i/registry/get-detail`，写入与删除使用 `i/registry/set` 和 `i/registry/remove`。路径中的 `@` 转为系统域的 `null`。支持根目录的 Web 双斜线旧链接，范围传 `[]`。键名作为单独路径段编码，保留空格、中文、斜杠、井号与问号。
- 创建使用 Web 的键、值、范围表单，在键列表中预填当前范围。Web 源码创建未传域，空范围直接拆分会产生空字符串。Phoenix 在索引页创建时指定系统域，在键列表创建时沿用当前域，避免误写到系统域。创建后重新请求当前列表。
- 详情复用 NSH 的原生 `Editor`，按 Web 保留警告、更新日期、保存和删除前的明确确认，以及 `withDialog` 反馈。保存请求只在确认后发出。删除成功后回到上一页。JSON5 输入按数据解析，支持注释、标识符键、两种引号、末尾逗号、十六进制数与小数。提交数据必须可由 API 的 JSON 表达，无穷值与 NaN 作为无效值处理。显示文本保留 JSON 双引号并使用 Tab 缩进。
- 页面不缓存到磁盘、不记录原始值、不批量拉取值。页面离开后忽略失效回调，切换账号时沿用客户端的请求取消机制。错误反馈只使用标准账号错误或「无效值。」。

## 验证

在 Phoenix 工程目录执行 `nsh test src/features/Registry.test.ts -j 1 --junit ../artifacts/phoenix/logs/extra-registry3.xml`。Windows NSH 0.9.0 headless [四项用例](../../../phoenix/src/features/Registry.test.ts) 全部通过，测试耗时 5.1 秒。执行前系统可用物理内存 8.13 GiB，采用一个 Cargo 任务及已有宿主缓存。

1. 根范围、含路径字符的键名、JSON5 往返和无效输入。
2. 从设置目录进入，创建根键，核对域和范围、类型列表排序、键详情与两级返回。
3. 应用域中新建键，复用当前范围并核对实际请求体。
4. 点击标签聚焦原生代码编辑器，键盘全选、清空、触发无效值提示，撤销后删除末位数字，核对修改后的数值。分别取消和确认保存、取消和确认删除，验证返回键列表。

网络仅使用本地合成响应。测试未访问真实站点，未验证实体系统剪贴板。
