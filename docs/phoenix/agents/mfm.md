# Phoenix MFM 接入

2026-12-14 · NSH 0.9.0 TSX + Rust Native Modules

## 接口与边界

[HePudding/mfm-rs v0.1.0](https://github.com/HePudding/mfm-rs/tree/607cbe5084f607e73510e41dfc7fd2d605214c71) 公开标签解引用到 `607cbe5084f607e73510e41dfc7fd2d605214c71`。[Cargo.toml](../../../phoenix/ext/phoenix-native/Cargo.toml) 和 [Cargo.lock](../../../phoenix/ext/phoenix-native/Cargo.lock) 固定该提交。接入使用公开的 `Parser`、`NodeKind`、`Node::children` 和 `Argument`。升级版本需重跑 20 类节点、窗口、交互和耗时回归。

2026-12-15 使用安装了 `tools/compat` 依赖的独立库工作树、与 Phoenix 相同的 Rust 1.100.0 MSVC 和 Web 使用的 mfm-js 0.28.0 执行 `cargo test --offline --locked --release --test compat -- --include-ignored --nocapture --test-threads=1`。[兼容测试结果](../../../benchmarks/archive/2026-12-14/client/mfm-compat.txt)为 5/5。在线程内逐例比对 AST 和序列化，常规差分 9,028 例、词法边界 1,779,057 例，两组共 1,788,085 例匹配。此项验证解析库。下文另列实际 Native Module、排版、原生绘制与交换链提交。

[PhoenixMfm](../../../phoenix/ext/phoenix-native/src/mfm.rs) 提供同步方法 `parse(text: string, plain: boolean): MfmNode[]` 和 `stats()`。昵称使用 `parse_simple`，正文使用 `parse`。营地最长 20,000 字符对应最多 80,000 UTF-8 字节。节点上限 20,000，工作预算 4 Mi 单位，沿用库默认 20 层嵌套。超出预算时保留可读原文。

NSH 的 `Ret` 和 `JsHost` 把借用输入的语法树直接写入 QuickJS 对象和数组。参数按有序键值数组传递，标志省略 value，所有对象字段名由本地代码定义。Rust 树和参数字符串在方法返回时释放。此路径没有 JSON 中间表示。只要应用运行时相同，[visibleMfm](../../../phoenix/src/ui/mfm.ts) 为已挂载读者共享一棵树，昵称和正文使用独立键空间。虚拟行复用先归还旧树，最后一个读者离开立即删除。页面显隐、字体、颜色及资源版本刷新均可复用同一树。签名应用包切换重建 JS 运行时时，按新窗口的可见内容重新解析，旧运行时不保留用户正文。

[RichText](../../../phoenix/src/ui/RichText.tsx) 保留 text、origin、open、emojis、size、bold、lines，新增可选 plain、author、viewer、files、parsed、emojiMenu、onEmoji 与 onClickEvent。emojiMenu 决定能否使用复制菜单，onEmoji 决定是否提供回应操作。clickable 只向调用方分派 ev 字符串。外链只接受无凭据的 HTTP(S)。裸链按 Web 样式突出主机，淡化协议与查询串，倾斜片段，站内地址按相对路径显示。可见地址会解码路径与查询，点击和悬停提示保留原 URL。外链图标复用 Tabler 的矢量描边。国际化主机名保留 URL 接口返回的 ASCII 形式。当前个人页与标签页通过营地链接打开。[NoteCard](../../../phoenix/src/features/NoteCard.tsx) 将同一个解析结果用于正文、折叠阈值和插图索引。只有可见正文才会挂载解析读者。viewer 为当前登录用户的用户名，用于标出没有站外后缀且名称匹配的提及。长文预览按行与 1,000 个 UTF-16 码元预算剪裁，完整内容保留原树供展开。仅截断预览经过的分支，截断点避开代理对中间。正文插图复用 FileTile 的敏感内容遮罩、预览和页面生命周期。代码或 plain 中的字面标记不会移除附件。

原生能力有两处版本边界。更改 Rust 模块接口或 mfm-rs 版本需要构建新宿主。使用 NSH `TextView` 的代码块依赖宿主编入 `highlight` 和 `math`，旧实验 Release 宿主缺少这两项时载入失败。先分发带完整能力的宿主，保留应用包兼容性检查。已有能力范围内的展示和交互变更可随签名 TSX 包更新。图片、MiSans 等静态资源复用站点的资源版本机制。

## Web 语义映射

对照营地 Web 的 `packages/frontend-shared/js/mfm-renderer.ts`、`mfm-table.ts`、`collapsed.ts`、`relative-time.ts`，以及 `packages/frontend/src/style.scss` 和 `MkCustomEmoji.vue`。

- quote、search、blockCode、mathBlock、center 形成独立块。其余节点覆盖 text、plain、unicodeEmoji、emojiCode、bold、italic、strike、small、inlineCode、mathInline、mention、hashtag、url、link、fn。代码块直接构造 TextView 的 codeBlock，支持原生高亮和复制。数学内容沿用 Web 的公式源码展示。
- 26 个函数包含 tada、jelly、twitch、shake、spin、jump、bounce、flip、x2、x3、x4、font、blur、rainbow、sparkle、rotate、position、scale、fg、bg、border、ruby、unixtime、img、table、clickable。未知函数保留可读标记。ruby 使基文和读音同属一个行内盒，复制只取基文，辅助功能标签保留读音。表格只切分直接文本节点中的分隔符，保留嵌套样式。[布局与代码块](../../../phoenix/src/ui/MfmBlocks.tsx) 在表格补齐超过 2,048 格时展示可读文本，限制稀疏表格的视图数。
- [动画](../../../phoenix/src/ui/MfmMotion.tsx) 以原生 Animated 通道驱动。负延迟折算初始相位，保留轴、方向、往返与持续时间。彩虹以固定 WGSL 处理包含图片的子树，缺少着色器时降级为文字色。闪光粒子使用 Web 的矢量轮廓，每次生成时重新抽取位置、颜色、大小和寿命，最多四颗同时显示。复杂边框以 NSH 边色、阴影及轮廓逼近 Web 效果。
- 自定义表情支持站点资源 URL、按名称取图、保留宽高比、原生悬停效果及载入失败的表情码回退。Windows 上已缓存的位图在重新挂载时可能直接绘制且没有新的 onLoad 回调。组件按解析后的资源 URL 保存至多 `STATIC_IMAGE_WINDOW` 个非方形宽高比（当前为 128），不保留额外图片数据。资源版本改变后按新 URL 重新测量。系统减少动画时动态来源改取营地 `/emoji/*.webp?static=1`。菜单支持复制与回应，访客添加回应触发登录，已回应或只允许点赞的帖子在正文和内容警告里仍可复制。`likeOnlyForRemote` 保留本站用户的回应能力。
- [UnicodeEmoji](../../../phoenix/src/ui/UnicodeEmoji.tsx) 对齐 Web 的默认 Twemoji、`char2twemojiFilePath` 和 1.25em 大小。`UnicodeEmoji({ code, origin, size })` 的 size 是基准字号。普通文字只输出文字，复合序列由 QuickJS 内建 Unicode 数据校验。ZWJ 序列保留 VS16，其他表情按 Web 规则移除 VS16。图片经 ManagedImage 解码，取图失败时显示原文，复制始终保留原始码点。只向当前站点请求 `/twemoji/*.svg`，对应素材保留在站点。
- `MkMention` 对应正文内的 1.5em 圆形头像、胶囊背景、本人高亮和远端后缀淡色。用户账户和头像链接始终走当前营地站点。对 `http://localhost:3000/avatar/@phoenix_missing_test@localhost:3000` 的实际请求得到 302，随后 `/static-assets/user-unknown.png` 返回 200、3,518 字节。图像载入失败时回退为首字母。Windows `motion-1.png` 可见站点的未知头像，头测覆盖亮暗主题、身份匹配与头像下载失败。
- 正文、ruby 基文、表头和折叠按钮使用 [主题字重映射](../../../phoenix/src/ui/theme.ts)。MiSans 的常规、粗体分别为 380、630。显式等宽字体切换回 400、700。字体更换不触发 MFM 重解析。
- 页面保活时复用 `<MediaActive.Provider value={active}>`，其中 active 为布尔访问器。MfmMotion 在页面不可见、mediaHidden、应用后台或系统减少动画时卸载动画，cleanup 停止时钟。ManagedImage 在隐藏时卸载图源。[time.ts](../../../phoenix/src/ui/time.ts) 统一帖子与 unixtime 的本地日期、过去及未来相对时间。页面隐藏后取消订阅共享 Clock，恢复时读取最新值，行内不另建定时器。

## 语义核对

2026-12-15 对照营地 Web 工作树 `7096e1dac8` 的 `packages/frontend-shared/js/mfm-renderer.ts` 和 `packages/frontend/src/`。使用本站的 mfm-js 0.28.0 与 Vue 在内存里运行 `createMfmRenderer`，在 Phoenix 的无界面原生宿主中按相同输入核对选区、表格和屏蔽行为。

- **嵌套时间。** 输入 `$[border.width=2,color=08a 集合 $[unixtime 1700000000]]`。Web 渲染器第 318–330、349–364 行保留宽度 2、颜色 08a，并向 `components/global/MkTime.vue` 第 11 行传入 detail 模式。Phoenix 的行内盒由外层 `copyText` 决定整个选区的替换文本。[mfm.ts](../../../phoenix/src/ui/mfm.ts) 的 `unixTimeValue`、`unixTimeLabel` 供 [RichText.tsx](../../../phoenix/src/ui/RichText.tsx) 的时间组件与递归复制共用。边框、spin 嵌套 fg、blur、ruby 四处在上海时区均复制 `2023/11/15 06:13:20 (刚刚)`，共享时钟前进一分钟后均变为 `2023/11/15 06:13:20 (1分钟前)`。失效时间在外层复制时保留可见标记 `$[unixtime 未定]`。
- **表格。** 将 `$[table 日期|地点\n今天|$[ruby 東京 とうきょう]]` 中的 `\n` 换成换行。Web 渲染器第 375–390 行输出 table、两行、两列表头与两个数据格。[MfmBlocks.tsx](../../../phoenix/src/ui/MfmBlocks.tsx) 的 `MfmTable` 声明 table、row、columnheader、cell，列宽估算不订阅时间变化。NSH 语义树的第二列表头为“地点”，右下角保留“東京（とうきょう）”标签。全选的原生文本与测试剪贴板均为 `日期\t地点\n今天\t東京`，列间是制表符，行间是换行符。
- **动态表情。** Web `components/global/MkCustomEmoji.vue` 第 7–15、160–176 行与 `utility/emoji-mute.ts` 的 `checkMuted` 控制原图和占位图。实际调用屏蔽与解除得到 `false → true → false`。Phoenix 的 `EmojiMenu` 通过 [EmojiMute](../../../phoenix/src/ui/emojiMute.ts) 查询、请求确认，使用 `mfm-emoji-mute` 和 `mfm-emoji-unmute`，保留原有复制与回应权限。没有上下文时省略屏蔽入口。[MfmMutedProbe.tsx](../../../phoenix/src/ui/MfmMutedProbe.tsx) 用本站 `:stella_sora_148934:` 的 GIF 路径和 🌙 记录资源解析。本机原 GIF 为 162 × 162、9 帧，测试仅使用路径。屏蔽两者时只解析 `/client-assets/unknown.png`，强制该图失败后显示两个问号，辅助功能标签各自保留原码，选区复制为 `出发:stella_sora_148934:🌙归来`。显式设置 `ignoreMuted` 后才解析 GIF 与 `1f319.svg`。

本次使用独立副本和保留的 NSH 0.9.0 无界面测试宿主，应用内的 `phoenix-native` 通过副本的 `resolve.alias` 和 `nativeModule` 绑定到宿主已有原生模块。测试入口也用 `nativeModule` 取得 `nsh/test`。仅在副本中调整模块入口，生产 TSX 使用工作树源码。`tsc -p tsconfig.json --noEmit` 通过。按用例去重共 29 项通过，包含 [mfm.test.ts](../../../phoenix/src/ui/mfm.test.ts) 10 项、[RichText.test.tsx](../../../phoenix/src/ui/RichText.test.tsx) 7 项、[MfmIntegration.test.ts](../../../phoenix/src/ui/MfmIntegration.test.ts) 11 项和 [App.test.tsx](../../../phoenix/App.test.tsx) 的屏蔽确认、取消、重启恢复与解除 1 项。记录位于本机忽略目录 `artifacts/phoenix/mfm-check/semantic-results.jsonl`。

常规复验在 `phoenix/` 下用 `nsh test -j 1` 分别执行上述三个 UI 测试文件，再运行 `nsh test -j 1 App.test.tsx --filter "emoji muting is confirmed"`。无界面探针调用 `ViewRef.selectAll()`，将 `onSelectionChange` 返回的原文交给 `Clipboard.writeText`，逐字比对 NSH 内存剪贴板。Windows 实窗的 Ctrl+C 快捷键、系统剪贴板与系统读屏软件另行验收。本轮结果与下文的 66 次绘制样本分开记录。

### Linux 发行包的真实拖选与复制

[selection-linux.ps1](../../../phoenix/verify/selection-linux.ps1) 将 GTK 发行归档、已有回环站点和[测试帖子](../../../phoenix/verify/selection-linux/posts.mjs)以只读方式交给独立容器。每次创建新用户、私有 D-Bus 与 Xvfb 会话，禁用外网，限制为 1 核、896 MiB。GTK 4.14.5 通过 X11 打开 1440 × 900 的游客时间线，窗口截图、进程和焦点都归本次 Phoenix 实例。[驱动](../../../phoenix/verify/selection-linux/driver.py) 在正文上分 18 步拖动鼠标并按 Ctrl+C。[读取程序](../../../phoenix/verify/selection-linux/clipboard.c) 用 XConvertSelection 向该 X11 会话的 `CLIPBOARD` 请求 `UTF8_STRING`。主机和个人桌面的输入、剪贴板均未接入。

相同帖子与拖选坐标下，旧包 `linux-client-1797265357239` 在带边框的时间处复制出 `集合 1700000000`。候选包 `linux-client-1797268860411` 的三项内容均按预期复制。表中 `\t`、`\n` 分别表示实际制表符和换行。时间按运行当天的东八区本地时间计算。

| 帖子内容 | 候选包 X11 剪贴板 |
| --- | --- |
| `春游 $[ruby 星塔 ほし] 旅人归来` | `春游 星塔 旅人归来` |
| 日期、地点两列表格，右下角为 `$[ruby 東京 とうきょう]` | `日期\t地点\n今天\t東京` |
| `$[border.width=2,color=08a 集合 $[unixtime 1700000000]]` | `集合 2023/11/15 06:13:20 (3年前)` |

从桌面仓根目录运行。第一条用本机现有的 `camp-phoenix-native:0.9.0` 镜像复现下方四帖验证，输入为具有独立游客时间线的 GTK 发行包。第二条直接复核仓库里的脱敏结果。

```powershell
./phoenix/verify/selection-linux.ps1 -Archive 'artifacts/phoenix/linux-client-1797293996926/build/旅人营地 Phoenix.tar.gz'
node phoenix/verify/selection-linux/check.mjs benchmarks/archive/2026-12-14/client/selection/paragraph-release-1797293996926.json
```

证据在本机 `artifacts/phoenix/selection-linux/`。旧包对照为 `run-1797269033736`，候选包为 `run-1797272144213`，每次保留 `timeline.png`、`ruby.png`、`table.png`、`time.png`、`report.json`、`session.log` 与回环请求记录。

**实测 GTK 无障碍树。** 离线镜像带 GTK 的 AT-SPI 提供端，未安装桌面注册守护进程。[会话内的 Socket](../../../phoenix/verify/selection-linux/atspi.c) 仅接受 GTK 注册。驱动按 D-Bus 连接的进程 ID 定位 Phoenix，递归调用 `Accessible.GetChildren`、`GetRoleName` 和 `Properties.Get(Name)`。直接展开子节点可得到完整层次。启动时单独读取 `Cache.GetItems` 只列出应用、窗口和面板。

- 原发行包的 `run-1797274616654` 返回 153 项，依次有表格、两行、“日期”和“地点”两个表头及两个单元格。右下格的 Name 是 U+FFFC，下一层 label 仍为 U+FFFC，再下层的 group 才有“東京（とうきょう）”。此时按格读取名称会遗漏注音，复制已正确输出“東京”。
- [RichText](../../../phoenix/src/ui/RichText.tsx) 的 `rubyCellLabel` 只为独占一格且有读音的 ruby 生成合并名称。基文允许文字和无交互的粗体、斜体、小号及删除线嵌套。[MfmTable](../../../phoenix/src/ui/MfmBlocks.tsx) 的 `label(cell)` 返回名称或 undefined，`render(cell, header, labelled)` 仅在外层已命名时隐藏内部视觉文字的辅助功能子树。纯注音表头遵循相同规则。混合格、链接、提及、表情与其他函数保留交互子树。行内复制仍使用基文。更新后的 [RichText 测试](../../../phoenix/src/ui/RichText.test.tsx) 通过 8/8，包括注音表头、单元格和两种链接点击。`tsc -p tsconfig.json --noEmit` 通过。
- `run-1797274914232` 使用上述归档的独立临时副本，只替换 `nsh/bundle.nshc`。用 `nsh build --release App.tsx` 生成 TSX 包，副本的 `resolve.alias` 将 phoenix-native 绑定到宿主已有的 `nativeModule("phoenix-native")`。GTK 返回 149 项，右下格直接命名为“東京（とうきょう）”，无子节点，父行汇总为“今天 東京（とうきょう）”。三项 X11 剪贴板内容和拖选高亮均与原发行包一致。[去除身份信息的前后对照](../../../benchmarks/archive/2026-12-14/client/selection/README.md)含逐字断言和原始计数。这组记录验证同一 Linux 宿主载入新 TSX 后的行为。
- `run-1797275427656` 直接解压 `linux-client-1797275070018/build/旅人营地 Phoenix.tar.gz`，复验 149 个节点、3/3 真实拖选和 Ctrl+C。表格注音格的 Name 是“東京（とうきょう）”，直接子节点为零。三处高亮像素分别为 2,244、1,707、2,483。[发行包原生结果](../../../benchmarks/archive/2026-12-14/client/selection/release.json)保留 GTK 角色、名称及剪贴板变化。未运行系统读屏软件的语音播报。

### 混合段落的读屏名称与复制

NSH 0.9.0 在原生排版时用 U+FFFC 标出内联控件。Windows 的 `nsh-platform-windows-0.9.0/src/access.rs` 中，`name_of` 与 `content_name`（461、487 行）先取显式标签，缺省时取 `visible_text()`。按下能打开详情的卡片会汇总后代内容。`control_for` 与 `children`（290、381 行）会跳过这种卡片里的独立文字元素及其子树。GTK 的 `nsh-platform-linux-0.9.0/src/access.rs` 中，`update` 与 `spec_for`（664、953 行）也优先取标签。GTK 仍会暴露嵌套文字，给嵌套文字传空字符串会回退到 U+FFFC。

- [paragraphLabel](../../../phoenix/src/ui/mfm.ts) 直接读取 `previewNodes`、`flow` 已分好的段落。普通文本继续使用原生名称。涉及内联元素时保留注音、表情代码、提及、链接文字与嵌套时间，装饰内容由所属段落读一次。复制沿用 `copyText` 的基文和表情原码。整个过程复用可见行的 AST，未引入第二轮解析、额外常驻缓存或新的计时器。
- [NoteCard](../../../phoenix/src/features/NoteCard.tsx) 的正文和内容预警把 `grouped={!p.detail}` 传给 [RichText](../../../phoenix/src/ui/RichText.tsx)。Windows 对这种卡片里的交互段落设置 `accessible={false}`，以便 UIA 汇总段落名称时仍能向下查找按钮和提及。详情和预览保留独立段落。纯装饰隐藏子树，带操作的动画、边框和注音只让内层文字使用 `inlineDecoration` 的扁平化与单个空格标签，保留后代操作。表情按钮单独命名，内部图像和回退占位不再重复播报。屏蔽切换会同步更新段落和按钮名称。折叠的内容预警不挂载正文，模糊文字在外层只标为“模糊内容”，悬停或获得焦点后才开放内部文字。
- 独立缓存宿主运行 [MFM 转换](../../../phoenix/src/ui/mfm.test.ts) 11/11、[渲染](../../../phoenix/src/ui/RichText.test.tsx) 8/8、[整卡](../../../phoenix/src/ui/MfmIntegration.test.ts) 12/12 与 App 的表情屏蔽持久化 1/1。覆盖嵌套时间随分钟变化、折叠与展开、悬停与移出、屏蔽与恢复、点击提及与链接，按可见内容生成标签时解析计数不变。`tsc -p tsconfig.json --noEmit` 通过。三种平台选项在无窗口宿主运行。此处的 Windows 行为依据宿主源码，交付 ZIP 的 UIA 单独验收。

[四帖实测](../../../benchmarks/archive/2026-12-14/client/selection/paragraph-tsx.json) 使用 `linux-client-1797275070018` 的 GTK Release 宿主，仅在临时归档内替换 `nsh build --release App.tsx` 生成的 `nsh/bundle.nshc`。本机记录位于 `artifacts/phoenix/selection-linux/run-1797278564439`。前三帖在原尺寸的选区高亮分别为 2,244、1,707、2,483 像素。窗口拉高至 1440 × 1200 后，第四帖把 ruby 嵌入 bounce 和 sparkle 两层动画，另一个 sparkle 包裹自定义表情，随后是提及和文字链接。独立测试站为自定义表情提供本地图片，Unicode 表情走字符回退。测试账号在公开记录中替换成 `@…`。

| 读取项 | 结果 |
| --- | --- |
| GTK AT-SPI | 共 174 项。四个卡片按钮都含完整段落，四棵子树里 U+FFFC 共 0 个 |
| 普通注音与嵌套动画 | “ほし”和“たび”分别在对应段落及其子树中出现一次 |
| 混合段落名称 | `夜 旅（たび） 🌙 :camp: @… 地图 终` |
| 操作入口 | 🌙、:camp: 两个 button，提及为 link。“地图”是段落内可点击文字，GTK 未单独暴露 link 角色 |
| 第四处 X11 拖选和 Ctrl+C | 高亮 2,830 像素，复制 `夜 旅 🌙 :camp: @… 地图 终`。四处剪贴板逐字校验均通过 |

[核验脚本](../../../phoenix/verify/selection-linux/check.mjs) 在脱敏前逐张确认卡片按钮的名称，递归检查段落读音、子树占位符和操作角色。该记录覆盖 GTK 暴露给辅助技术的节点和 X11 系统剪贴板。系统读屏器发声与原生 macOS VoiceOver 未在此环境运行。

### 独立滚动列表中的 GTK 发行包复验

2026-12-15 北京时间 08:28，直接使用 `linux-client-1797293996926/build/旅人营地 Phoenix.tar.gz`，保留发行包原有的宿主和 TSX。当前[游客时间线](../../../phoenix/src/features/Welcome.tsx)的列表视口固定为 350 点。失败样本 `run-1797294315177` 的 `mixed-timeline.png` 和 `mixed.png` 显示，窗口拉高后，之前的 y=934 已落在列表下方的统计图上。前三次读取正常，第四次按 Ctrl+C 时剪贴板保留了先前的时间文本。

[选区驱动](../../../phoenix/verify/selection-linux/driver.py) 在列表内向下滚动三格，通过同一 GTK 进程的 AT-SPI `Component.GetExtents(1)` 读取段落相对窗口的坐标。正文上移且两次读数稳定后，在文字行中部横向拖动 220 点。原有四条帖子、焦点和进程检查、逐字剪贴板校验、至少 80 个高亮像素、角色及读音断言均保留。

[发行包四帖结果](../../../benchmarks/archive/2026-12-14/client/selection/paragraph-release-1797293996926.json) 来自 `artifacts/phoenix/selection-linux/run-1797294503613`。滚动前后段落边界为 `[200,916,342,32]` 和 `[200,828,342,32]`，实际拖选从 (201,844) 至 (421,844)。四处高亮为 2,351、1,707、2,471、3,884 像素。四次 Ctrl+C 全部通过，最后一次得到 `夜 旅 🌙 :camp: @… 地图 终`。190 个无障碍节点中，四张卡片的子树共有 0 个 U+FFFC。普通和嵌套注音各出现一次，两个表情按钮与提及链接均保留。滚动前、滚动后和选区截图分别为 `mixed-unscrolled.png`、`mixed-timeline.png`、`mixed.png`，只保留在本机。

### 从发帖装饰到时间线的语义回归

2026-12-15 北京时间 04:32。对照营地 Web 的 `packages/frontend-shared/js/mfm-renderer.ts`、`packages/frontend/src/style.scss`，检查 [RichText](../../../phoenix/src/ui/RichText.tsx)、[MFM 文本投影](../../../phoenix/src/ui/mfm.ts) 和 [MfmMotion](../../../phoenix/src/ui/MfmMotion.tsx)。本轮调整涉及 TSX 和测试，沿用既有解析库与原生模块。

- **嵌套标记、表情和注音。** [装饰菜单](../../../phoenix/src/features/ComposerText.ts) 可插入无参数的 `$[font 营地]`。Web 渲染器 247–258、365–374、403–409 行会原样呈现缺失字体、无效图片索引或未知函数的可见标记。将 `$[font 营地] $[ruby 旅人 たびびと] $[img 0]` 放入边框时，旧的外层复制文本会变成 `营地 旅人 0`，读屏名称还会把索引 0 当作插图。现由 `fontArg` 和 `imageIndex` 统一判定，复制保留可见标记与注音基文，读屏名称额外保留读音。
- [发帖回归](../../../phoenix/src/ui/MfmIntegration.test.ts) 在真实 App.tsx 中选中 `营地 $[ruby :camp: たび] 🌙`，通过菜单依次添加 font 和 border，展开预览，提交到隔离的 `notes/create` 测试路由。仅一次请求，正文保持 `$[border $[font 营地 $[ruby :camp: たび] 🌙]]`。编辑器预览和回读的新卡片都读作 `$[font 营地 :camp:（たび） 🌙]`，表情菜单仍可复制 `:camp:`。没有对真实站点发帖。
- **透明边框。** Web 渲染器 117–120、318–330 行接受四位十六进制颜色。`$[border.style=inset,width=3,color=f000 营地]` 的暗边曾产生 `#8f0000`。现在 `borderShade` 仅处理 RGB，暗边为 `#8f000000`。inset、outset、groove、ridge 均有参数测试，另含半透明与普通三位色。
- **动画延迟。** Web 渲染器 186–197、264–273 行的 twitch、shake 和 rainbow 在正延迟内保持原样。NSH 0.9.0 的 `nsh-core/src/animation/motion.rs` 347–368 行会在等待时预填首帧。现用同一原生通道依次执行 `Animated.delay` 和 `Animated.keyframes`，等待值映射为零位移、零旋转与原图原色。没有新增 JS 帧循环或计时器。[定向探针](../../../phoenix/src/ui/MfmDelayProbe.tsx) 只在测试窗口读取三个通道。设延迟 1 秒、周期 2 秒，运行 300 ms、遮挡 1,500 ms、恢复后运行 300 ms，三次采样均处于等待。再运行 600 ms 和 1,000 ms，三通道相位均约为 12% 和 63%。播放中再次遮挡 1,500 ms 后约 64%，解除 300 ms 后约 78%。读数包含点击和采样帧，测试按帧容差判断。
- **短词注音。** Web 的 `style.scss` 210 行只设定 rt 的空白处理。按 [CSS Ruby §4.3](https://www.w3.org/TR/css-ruby-1/#ruby-align-property)，默认 `space-around` 在中日韩字符间分配空间，拉丁注音保持居中。取本机 `artifacts/phoenix/` 的三张 `feed-1440.png`，首帖“星塔”上方两字“ほし”的墨迹中心相距 15.00 个逻辑像素（`web-layout-1797278756205`）、7.33（`native-1797279235730`，150% 缩放）和 7.50（`linux-client-1797279318590`）。这组为调整前截图。在逻辑矩形 x=378–408、y=124–130 内逐列检测 R 小于 230 的像素，按最大空隙分开两字，以各自横向边界中点计距离。
- 现在等长的 2 至 8 字常用中日韩文字与假名注音使用同一行均分，每个读音置于对应字上。选择和读屏仍以整个注音盒处理。长注音、拉丁文字、含交互控件的基文继续使用单一文字行。无窗口布局中 16 点基文“星塔”位于 x=24，宽 18，两个注音中心为 28.5 和 37.5。普通与粗体的两字实测断言要求每字中心偏差小于 1 点，辅助功能名称只含一次完整注音，复制不含读音。无窗口布局使用宿主测试字体，实机字号和栅格效果需用平台截图核验。

独立测试副本使用保留的 NSH 0.9.0 Windows 无窗口宿主、同一 Native Module 和单任务模式。`tsc -p tsconfig.json --noEmit` 通过。[RichText](../../../phoenix/src/ui/RichText.test.tsx) 11 项、[MFM 转换](../../../phoenix/src/ui/mfm.test.ts) 12 项、[闪光](../../../phoenix/src/ui/MfmSparkle.test.ts) 4 项、[App 整卡](../../../phoenix/src/ui/MfmIntegration.test.ts) 13 项，共 40/40 通过。

## 测量

`mfmStats()` 返回调用线程累计的 parses、bytes、nodes、fallbacks、parseUs、transferUs。parseUs 记录 mfm-rs 解析耗时，transferUs 记录构造 QuickJS 节点耗时。callUs 为可见组件读取时 JS 侧整次调用的累计微秒，包含前两段，计算总量时避免重复相加。liveTrees 和 activeAnimations 是当前值，hits 为累计共享次数。计数器不保留正文和账号。完整客户端耗时由 [endurance.ts](../../../phoenix/verify/endurance.ts) 同时采集帧间隔、perf、媒体、页面、列表与 MFM 快照。主验证覆盖长时间运行与整机资源。下方单列同机隔离宿主的单卡片绘制记录，区分调试与 Release 配置。

## 验证

独立目录 `artifacts/phoenix/mfm-check/` 使用 NSH 0.9.0 Windows MSVC，测试与缓存独立于主客户端。下列相对路径以隔离副本中的 `phoenix/` 为工作目录，原生源码和锁文件随副本复制。

| 验证入口 | 本轮结果 | 检查内容 |
| --- | --- | --- |
| `cargo test --locked --manifest-path ext/phoenix-native/Cargo.toml` | 5/5 | 含 MFM 模式和边界的一项，另四项为同一 crate 已有的存储测试 |
| `nsh check` 和 `tsc --project tsconfig.json --noEmit` | 通过 | 原生扩展、生成声明、TSX 接口 |
| [mfm.test.ts](../../../phoenix/src/ui/mfm.test.ts) | 9/9 | 实际 Rust → QuickJS 调用、20 种节点、嵌套、参数、表格、折叠、时间、图片、链接和资源预算 |
| [RichText.test.tsx](../../../phoenix/src/ui/RichText.test.tsx) | 3/3 | 原生文字样式、辅助功能标签、链接、clickable、搜索、缩放、页面切换、后台、时钟和复制 |
| [MfmIntegration.test.ts](../../../phoenix/src/ui/MfmIntegration.test.ts) | 11/11 | 在 App.tsx 中登录、展示真实 NoteCard、三平台头测、内容警告、敏感插图、相册去重、长文、提及、外链、访客自定义表情与登录后回应 |
| [UnicodeEmoji.test.ts](../../../phoenix/src/ui/UnicodeEmoji.test.ts) | 4/4 | 组合序列、普通字符拒绝、Windows/macOS/Linux 模拟下的选区与缺图回退 |
| [UnicodeEmojiVisual.ts](../../../phoenix/src/ui/UnicodeEmojiVisual.ts) | 1/1 | Windows 开发宿主向实际本地营地请求四个 SVG，检查加载、复制和绘制 |
| [MfmVisual.ts](../../../phoenix/src/ui/MfmVisual.ts) | 1/1 | Windows 开发宿主绘制 [MfmProbe](../../../phoenix/src/ui/MfmProbe.tsx)，实测动画、停止、宽幅表情与原生选区 |

头测分别执行 `nsh test -j 1 src/ui/mfm.test.ts`、`nsh test -j 1 src/ui/RichText.test.tsx` 和 `nsh test -j 1 src/ui/MfmIntegration.test.ts`。Windows 实机在隔离副本复制 `src/ui/MfmVisual.ts` 为同目录 `MfmVisual.test.ts`，执行 `nsh test src/ui/MfmVisual.test.ts --target windows --junit ../visual.xml -v`。截图为副本上级目录的 `motion-1.png`、`motion-2.png`、`paused.png`、`emoji.png`、`selected.png`。本轮 `tsc -p tsconfig.json --noEmit` 和 `nsh check` 均通过。头测 JUnit 为 `final-mfm.xml`、`final-RichText.xml`、`final-MfmIntegration.xml`、`final-UnicodeEmoji.xml`。URL 用例在预览共存时检查正文内的主机、端口、解码链接、站内相对路径和实际点击原地址。独立 Windows 展示测试为 `url-win.xml`。Windows 原生测试与 Linux、macOS 头测的覆盖层次分别记录，后两者的原生合成与字体还需各平台实机验收。

- 同源的正文和短预览共解析 1 次，存活 1 树，命中 1 次。缩放、隐藏和恢复后仍为 1/1/1。换内容后为 2/1/2，全部卸载后为 2/0/2。全程没有预算回退。
- 11 个活动动画分别在生命周期进入 background、mediaHidden 和页面隐藏后归零，恢复均回到 11。隐藏期间模拟推进 60 秒，时间停留在“刚刚”，恢复后显示“1分钟前”。系统减少动画时初始活动数为 0。
- Windows 实机测得 2,164 × 727 宽幅品牌图资源显示为 89.33 × 30 逻辑点。选择包含基文、注音和自定义表情的行时结果为“从旅人到:camp:”，读音保留在辅助功能标签。

### Twemoji 实机检查

在隔离副本运行 `nsh test -j 1 src/ui/UnicodeEmoji.test.ts --junit ../unicode.xml`。本地营地站启动后，复制 `src/ui/UnicodeEmojiVisual.ts` 为同目录 `UnicodeEmojiVisual.test.ts`，执行 `nsh test -j 1 src/ui/UnicodeEmojiVisual.test.ts --target windows --junit ../unicode-native.xml`。仅这个测试入口请求本机开发站。四个图像同时挂载，加载 4 次，0 次失败。相邻汉字保留为文字。24 点字号的表情实测 30 × 30 点，选择后得到“旅人🌙❤👩‍💻🏳️‍🌈营地”。截图 `unicode-loaded.png` 和 `unicode-selected.png` 位于副本上级目录。

`http://localhost:3000/twemoji/` 的四个 GET 都返回 HTTP 200 和 `image/svg+xml`，响应体逐字匹配 Web 依赖 `packages/backend/node_modules/@misskey-dev/emoji-assets/built/twemoji/`。头测在换图时模拟 `2b50.svg` 载入失败，原字符 ⭐ 出现在文字与复制结果里。

| 字符 | SVG 文件 | 字节数 |
| --- | --- | ---: |
| 🌙 | 1f319.svg | 622 |
| ❤ | 2764.svg | 368 |
| 👩‍💻 | 1f469-200d-1f4bb.svg | 2830 |
| 🏳️‍🌈 | 1f3f3-fe0f-200d-1f308.svg | 409 |

### 闪光粒子的生命周期

2026-12-15 对照 Web 的 `packages/frontend/src/components/MkSparkle.vue`。每个可见的 `$[sparkle …]` 挂载时生成第一颗星，此后用单次定时器在 500 至 1,000 ms 内续约。每次生成调用 `sparkleParticle()` 重新抽取归一化横纵坐标、大小因子、颜色和下次间隔。粉、青、黄权重为 1∶1∶3。因子 `f` 同时决定 64 × 64 路径的最大缩放比例 `0.2 + 0.3f` 和寿命 `1000 + 1000f` 毫秒。原生动画按线性时间旋转一周，前半程放大、后半程缩至零。闪光使用 Web 独立的随机节奏，不读取 spin 等函数的 speed 和 delay 参数。

每个可见闪光函数复用一块 Canvas 和四个原生 AnimatedValue。最短生成间隔 500 ms、最长寿命 2,000 ms，因而同一槽位再次使用时前一颗星已结束。只有生成新粒子或画布尺寸变化时需要 JS 重新记录绘图命令，原生通道逐帧执行旋转和缩放。正文子树位于粒子层之外。页面切换、应用后台、媒体隐藏、系统减少动画或卸载时，粒子层取消待执行的定时器并停止各通道。`mfmStats().activeAnimations` 按已启用的 MFM 函数计数，每个活跃的 sparkle 计 1。

[定向头测](../../../phoenix/src/ui/MfmSparkle.test.ts) 使用[隔离窗口](../../../phoenix/src/ui/MfmSparkleProbe.tsx) 固定随机序列并记录 AnimatedValue 的调用。执行 `nsh test -j 1 src/ui/MfmSparkle.test.ts` 通过 4/4。模拟间隔 500 ms、寿命 1,990 ms，4,090 ms 内共生成 9 颗星，复用 4 个原生通道。切页、媒体隐藏、后台和卸载后各推进 3 秒，均无新增粒子。切页、隐藏与后台恢复后正文仍只挂载一次。系统减少动画下推进 4 秒，通道启动数为零。另一项测试在手动时钟前进 120,090 ms 后查看统计，241 次生成仍使用 4 个通道，正文仅挂载一次。模拟系统唤醒跳过 60 秒后仅新增 1 颗，未集中补发。卸载后再跳过 60 秒，总数停留在 242 且全部通道已停止。

Windows 开发宿主在 14.7 点正文、内容警告按钮位于上方时完成 3 项定向画面检查。持续挂载的混合帖在 0 / 2,291 / 4,948 ms 三张图中，注音和表情区域保持静止，嵌套动画变化 2,042 / 1,865 像素，GIF 变化 9,415 / 19,418 像素。重复展开三次，宽图均为 87.33 × 29.33 点。另用 480 × 280 点可控时钟窗口，在 250 / 750 / 1,250 / 1,750 / 2,250 / 2,750 ms 实测彩色星星数量 1 / 2 / 3 / 4 / 4 / 4，切页后为零。首次与再次出现的粉星中心分别位于正文高度的 24.5% 和 74.5%，核实槽位复用时位置确实改变。原始数据位于 `artifacts/phoenix/mfm-check/preflight/` 的 `verify.xml`、`windows.log`、`continuous-pixels.json`、`sparkle-pixels.json` 和 PNG。

### Windows Release 版 NoteCard 展开到提交

北京时间 2026-12-15 04:43:06 以混合段落读屏、嵌套装饰、短词注音和动画等待修复后的源码启动 `nsh test --release -j 1 src/ui/MfmRenderBench.test.ts --target windows`。复用独立 Release 构建目录，进程路径为 `target/release/nsh-app-phoenix-native-windows-host.exe`，04:47:08 完成验证。9 项用例全部通过，保留 86 张原始 PNG。正文 14.7 点、行高倍数 1.35，内容警告按钮位于正文上方，使用本轮的随机闪光粒子。Windows 11 x64 26300、Ryzen 7 7800X3D、GeForce RTX 5070 Ti、3840 × 2160、160 Hz、150% 缩放。900 × 640 点窗口，截图 1350 × 960 像素。测试驱动只操作本实例中的元素。

[通知页](../../../phoenix/src/features/Notifications.tsx) 和时间线复用 NoteCard。[CampView](../../../phoenix/src/features/CampView.tsx) 通过 MotionCovered 传递发帖遮罩状态。普通循环动画暂停后从原生相位恢复，闪光层被遮盖时卸载、恢复后重新生成。此轮 66 次计时只覆盖时间线的内容展开。通知入口与遮罩切换的业务行为由应用回归单独验证。 本轮保持六组样本、计时起点和像素阈值不变。连续帧中的注音区域由“東京”和“とうきょう”两段可见文字的布局并集确定。像素核验在截图中读取 x=312、y=272、宽 231、高 39 的区域，与 00:40 的区域一致。六组基准沿用长读音与默认延迟。短词均分与正延迟的专项证据见上方语义回归。

本轮从 App.tsx 的登录、时间线、带内容警告的实际 NoteCard 进入，沿用下方六组样本、MiSans、同一 PNG 与 GIF 和相同计时起止点。第一帧须在原生绘制路径中命中该次正文的唯一标记，并在交换链提交成功后计时。含媒体的帖子在 Direct2D 绘制对应位图并成功提交后才记录媒体齐备。计时包含解析、Rust 到 QuickJS 的直接转换、TSX、布局和原生绘制。数据回包在测试环境内提供，媒体使用本机文件。未计入首次启动、网络、GPU 渲染完成或显示器扫描。这里使用 NSH 优化测试宿主，打包版专用 runner 还启用 fat LTO，两个宿主的构建设置有差异。

[本轮 66 次展开逐条数据](./mfm-windows-release.csv) 保存各次首帧和完整媒体帧。mediaMask 为要求的位图集合，firstMask 和 readyMask 为首帧与全部就绪时已提交的位图集合，0、1、2、3 分别表示无位图、仅表情、仅 GIF、两者。bitmapMs 为最后一张所需位图发出绘制指令的相对时刻，-1 表示没有位图。

下表单位为毫秒。首两项计时来自各组第 1 次展开，其余使用后 10 次中位数和 P95。10 次的最近秩 P95 即最大值。布局列记录 JS 收到首次非空布局回调的时间。开始绘制为从展开到该帧 draw_into 入口的延迟，包含解析、组装、调度及载图等待。这两个时间区间存在重叠。绘制与提交列分别对应最终所需位图都已可见的帧在 draw_into 内和返回后至交换链提交成功的整窗时间。各列独立统计。

| 内容 | 首次提交 | 首次含全部位图 | 原生布局回调 | 开始绘制 | 绘制 | 提交阶段 | 含全部位图 P50 | 含全部位图 P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 普通帖 | 6.4370 | 6.4370 | 0.3795 | 4.0315 | 1.8790 | 0.1130 | 6.1145 | 8.3820 |
| 双 ruby | 6.4560 | 6.4560 | 0.5939 | 4.9825 | 1.6270 | 0.1110 | 6.6560 | 8.6300 |
| 嵌套动画 | 7.6510 | 7.6510 | 0.7900 | 3.7280 | 1.2285 | 0.1125 | 4.9615 | 8.5500 |
| 自定义表情 | 3.7230 | 3.7230 | 0.5752 | 4.3755 | 1.4340 | 0.1200 | 5.5765 | 8.4580 |
| GIF 插图 | 7.1540 | 19.0100 | 0.8870 | 5.2720 | 2.3060 | 0.1185 | 7.5995 | 9.3270 |
| 混合帖 | 7.3540 | 25.8290 | 1.7125 | 3.8960 | 2.4710 | 0.1400 | 6.3375 | 9.6000 |

33 次需要展示媒体的展开均有对应位图绘制和提交记录。其中 2 次在正文首帧之后才提交全部媒体。混合帖首次展开时，正文首帧的位图掩码为 1，媒体齐备时为 3。所需的最后一张位图在 24.097 ms 发出 DrawBitmap 指令，25.829 ms 时表情与 GIF 均已提交。

下表为后 10 次桥接耗时中位数，单位为微秒。JS 外层调用已计入解析和直传，端到端分析只计算一次。逐次计算混合帖外层调用与完整提交的耗时占比，再取中位数，得到 0.59%。其中直传占整段的中位数为 0.33%。每次正文展开新增 1 棵存活树、1 次解析，未触发预算回退。该负载不含长篇极限输入。

| 内容 | UTF-8 字节 | 节点 | mfm-rs 解析 | 直传 QuickJS | JS 外层调用 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 普通帖 | 70 | 1 | 3.05 | 4.05 | 10.35 |
| 双 ruby | 79 | 8 | 5.05 | 9.00 | 17.40 |
| 嵌套动画 | 100 | 9 | 6.60 | 14.50 | 24.70 |
| 自定义表情 | 25 | 2 | 3.20 | 4.00 | 10.20 |
| GIF 插图 | 27 | 3 | 4.05 | 6.10 | 13.30 |
| 混合帖 | 188 | 20 | 9.40 | 19.75 | 33.50 |

测试驱动的等待包含在 driverMs，截图服务耗时包含在 pngMs，六组中位数范围分别为 388.5–2132 ms 和 16–2032 ms。当有限时长的闪光粒子在前一颗结束前持续生成时，测试驱动会等待动画，导致两组带闪光的测试等待时间较长。两项独立于原生提交指标。

持续挂载同一张混合帖，三张 PNG 返回时刻相距起点 0 / 2293 / 4954 ms。注音与自定义表情区域均无 RGB 变化，动画区域变化 2,377 / 1,858 像素，GIF 区域变化 9,360 / 12,203 像素。

宽幅表情连续开合三次均为 87.33 × 29.33 点，混合帖内的正方形表情为 29.33 × 29.33 点、GIF 为 498 × 280 点。控制随机序列的独立闪光窗口在六个采样时刻依次显示 1、2、3、4、4、4 颗星，切页后为零。粉星重新出现的位置从文字高度的 24.5% 移至 74.5%。

#### Release 复现与证据

先按下方调试版复现说明准备 Windows 工具链、Cargo 缓存、NSH 和基准输入，在桌面仓库根目录执行。Release 使用独立目标目录 `artifacts/phoenix/mfm-check/release-frames/`。临时 Rust 时间戳方法与 Windows 绘制探针仅存在于此目录的副本。

```powershell
. ./phoenix/ext/prepare-windows.ps1
node ./phoenix/src/ui/MfmRenderBench.mjs --release
$run = Get-ChildItem ./artifacts/phoenix/mfm-check/release-frames -Directory |
  Where-Object Name -Match '^render-\d+$' | Sort-Object Name | Select-Object -Last 1
node ./phoenix/src/ui/MfmRenderPixels.mjs $run.FullName
```

本轮本机输出保留在 `artifacts/phoenix/mfm-check/release-frames/render-1797280986181/`。其中 `host-profile.json` 记录本次实际测试命令、宿主路径和时间，`windows.log` 含测试输出与区域布局，`present.log` 为原生提交时间，`verify.xml` 为 JUnit。数值统计和 PNG 复核记录分别为 `summary.json`、`mfm-windows-release.csv`、`continuous-pixels.json`、`sparkle-pixels.json`。

#### 同字号分轮存档

[14.7 点初测 66 次原始数据](./mfm-windows-release-20261215-001828.csv) 对应 2026-12-15 00:18:28 至 00:37:13，在通知页改用 NoteCard 和发帖遮罩暂停背景动画前取得。初测 9/9 通过。混合帖正文首帧 7.973 ms，媒体齐备 20.284 ms，后 10 次中位数 6.342 ms、P95 9.632 ms。解析、直传、外层调用的中位数为 9.10、19.95、33.00 微秒。初测输出仍保留在 `artifacts/phoenix/mfm-check/release-frames/render-1797265108284/`。各轮使用同一台 Windows 电脑，独立统计，不合并样本。

[14.7 点通知页与遮罩版本的 66 次原始数据](./mfm-windows-release-20261215-004051.csv) 对应 00:40:51 至 00:44:54，9/9 通过。混合帖正文首帧 4.137 ms，媒体齐备 22.605 ms，后 10 次中位数 6.575 ms、P95 9.163 ms。解析、直传、外层调用中位数分别为 9.30、18.90、32.35 微秒。原始输出目录为 `render-1797266451637`。

[04:38:33 至 04:42:37 的独立 66 次计时](./mfm-windows-release-20261215-043833.csv) 使用同一版 MFM 渲染代码，包含 33 次媒体提交。混合帖首次完整提交 23.787 ms，后 10 次中位数 8.199 ms、P95 9.182 ms。原始输出目录为 `render-1797280713478`。本轮未记录连续截图中的注音区域边界，像素判定采用上方完整复测。

### Windows NoteCard 从展开到提交

2026-12-14 北京时间 23:20 取样。Windows 11 x64 26300，Ryzen 7 7800X3D、GeForce RTX 5070 Ti，显示器 3840 × 2160、160 Hz、150% 缩放。NSH 0.9.0 调试宿主，窗口 900 × 640 点，PNG 1350 × 960 像素，MiSans Regular 与 Bold。该轮隔离副本正文为 14 点、行高倍数 1.4。新正文 14.7 点、行高 1.35 的连续截图复测单列。采样时机器也在执行其他验证。

[用例](../../../phoenix/src/ui/MfmRenderBench.ts) 从 App.tsx 启动，使用本地 API 测试回包登录并进入只有一张 n80 帖子的时间线。六组均打开带内容警告的真实 NoteCard，每组展开后再关闭，循环 11 次。输入依次为中日文、含粗体的双 ruby、spin 嵌套 bounce 与前景色及 sparkle、`:camp:` 自定义表情、`$[img 1]` 动图和四种语义混合帖。表情为 192 × 192 PNG，插图为 320 × 180 GIF，12 帧，每帧 100 ms。图片和字体来自[统一输入](../../../benchmarks/CONTRACT.md)，随隔离应用从本机读取。测试不含启动、网络下载、鉴权和首轮字体装载。用例未模拟实时订阅，截图中的离线提示来自这一路。

[采样器](../../../phoenix/src/ui/MfmRenderMeter.ts) 在展开回调写入状态前读取一次原生微秒时间和 `performance.now()`。每次打开都新挂载正文。按正文实例记录首次有效 onLayout 回调、接下来的两次帧回调和解析统计增量。数据只含数值与样本名。调试接口在二次帧回调后写入计数，AST 始终按业务路径直接传入 QuickJS。

[隔离插桩脚本](../../../phoenix/src/ui/MfmRenderBench.mjs) 给正文 View 加上本次时间标记和所需位图掩码。它在本地复制的 Windows 宿主两条窗口路径记录 `draw_into` 前后及交换链 `present` 成功返回的时间。首次成功提交含该正文的帧得到 firstSubmitMs。图片匹配本次输入文件路径，在 Direct2D 实际发出 DrawBitmap 指令后记录位图掩码。局部重绘会保留之前提交的区域，按同一实例累计。全部所需位图均进入成功提交的帧时得到 readySubmitMs。该值包含 mfm-rs 解析、QuickJS 直传、TSX 构树、排版、等待调度、窗口绘制和提交。媒体首次显示时还包含读取和解码等待。终点为 CPU 侧提交返回，GPU 完成和屏幕扫描时间未测。首次提交之后写日志的开销可能计入随后载图的帧。

[原始 66 次记录](./mfm-windows.csv) 每组第 1 次独列，后 10 次报中位数。P95 按最近秩取值，在 10 个样本中为最大值。首轮为该窗口第一次展开，进程内其他缓存可能已热。各列中位数独立计算。

本轮 Windows 用例通过 8/8。下表单位为毫秒。前两项计时记录第一次展开。后续列均为第 2 至 11 次展开。表中布局为 JS 收到首次非空布局回调的延迟，绘制计时和布局回调可交叠。绘制为含全部位图那一帧的整窗 draw_into，提交阶段包含合成与交换链提交。纯文本或动画在首个正文帧即满足位图条件。

| 内容 | 首次提交 | 首次含全部位图 | 原生布局回调 | 绘制 | 提交阶段 | 含全部位图 P50 | 含全部位图 P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 普通帖 | 7.1770 | 7.1770 | 0.3703 | 1.9870 | 0.1300 | 4.5805 | 7.6270 |
| 双 ruby | 7.9530 | 7.9530 | 0.5627 | 1.6840 | 0.1280 | 6.5535 | 8.8620 |
| 嵌套动画 | 6.2550 | 6.2550 | 0.8269 | 1.6485 | 0.1230 | 4.1285 | 7.3550 |
| 自定义表情 | 4.8570 | 4.8570 | 0.5780 | 1.5015 | 0.1255 | 5.5775 | 7.3370 |
| GIF 插图 | 6.7790 | 19.4960 | 0.5449 | 1.6310 | 0.1260 | 6.4085 | 8.2810 |
| 混合帖 | 9.6040 | 21.5200 | 1.3913 | 1.9180 | 0.1320 | 7.2800 | 8.7520 |

桥接耗时单位为微秒，使用后 10 次中位数。每次展开均只解析 1 次，新增 1 棵存活树，没有命中旧正文或触发预算回退。含嵌套动画的样本新增 3 个活动时钟。注音断言检查基文和读音的字重分别为 630 和 380。

| 内容 | UTF-8 字节 | 节点 | mfm-rs 解析 | 直传 QuickJS | JS 外层调用 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 普通帖 | 70 | 1 | 3.80 | 7.45 | 16.10 |
| 双 ruby | 79 | 8 | 6.35 | 14.75 | 26.55 |
| 嵌套动画 | 100 | 9 | 7.50 | 20.65 | 33.75 |
| 自定义表情 | 25 | 2 | 4.10 | 7.20 | 16.40 |
| GIF 插图 | 27 | 3 | 4.90 | 9.90 | 19.95 |
| 混合帖 | 188 | 20 | 10.35 | 28.25 | 44.80 |

对混合帖后 10 次逐样本计算耗时占比，JS 外层调用占 readySubmitMs 的中位数为 0.71%，其中直传部分占整段的中位数为 0.45%。这组轻量帖子里，优先排查原生绘制与等待媒体的时间，保留当前直传接口。该比例不外推至两万字符的长文。66 次里有 3 次首个正文帧和所需图片全部提交分处不同帧。

外层测试包括驱动等待。各组 driverMs 中位数介于 4139 至 4163.5 ms，截图请求 pngMs 介于 2040.5 至 2059 ms。这两项与原生提交分别统计。

#### 连续画面与宽幅表情

14 点正文在 0 / 2297 / 4956 ms 取三张图，注音和静态表情区域两次对比均无 RGB 变化。嵌套动画区域变化 1,184 / 1,222 像素，GIF 内部变化 4,117 / 18,404 像素。另用 2,164 × 727 宽图和 GIF 连续开合 3 次，表情每次均为 83.33 × 28 点。

14.7 点的新正文用未改动绘制后端的调试宿主重测两项可视用例，通过 2/2。宽图每次均为 87.33 × 29.33 点。混合帖中正方形表情为 29.33 × 29.33 点，GIF 为 498 × 280 点。0 / 428 / 1,189 ms 三张图中，注音与静态表情区域均无变化，嵌套动画变化 1,541 / 1,592 像素，GIF 变化 19,536 / 0 像素。

#### 复现

准备 [Windows 工具链](../../../phoenix/BUILD.md)、`artifacts/phoenix/tool/nsh/bin/nsh.exe`、NSH 0.9.0 本机 Cargo 缓存和[基准输入生成器](../../../benchmarks/prepare.mjs)输出的 `artifacts/phoenix/bench/input`。在桌面仓库根目录执行。脚本只修改 `artifacts/phoenix/mfm-check/frames/` 下的副本，离线单任务构建调试宿主。每次新运行按当前源文件的字号及主题绘制。

```powershell
. ./phoenix/ext/prepare-windows.ps1
node ./phoenix/src/ui/MfmRenderBench.mjs
$run = Get-ChildItem ./artifacts/phoenix/mfm-check/frames -Directory |
  Where-Object Name -Match '^render-\d+$' | Sort-Object Name | Select-Object -Last 1
node ./phoenix/src/ui/MfmRenderPixels.mjs $run.FullName
```

[像素对比](../../../phoenix/src/ui/MfmRenderPixels.mjs) 使用基准站点现有的 sharp 读取同一张持续挂载的卡片截图，比较每个区域第 2、3 张相对第 1 张的 RGB 变化，额外记录三通道绝对差之和超过 30 的像素数。原始 14 点记录按 150% 缩放的上述窗口选取区域。新用例读取前景标签、表情、插图和闪光文字的运行时布局，按实际截图比例计算区域。报告中的时间为截图返回时刻之差。动图周期为 1,200 ms，回到相同帧的两张图可能完全相同。

本轮完整输出位于 `artifacts/phoenix/mfm-check/frames/render-1797261654442/`，包含 `verify.xml`、`windows.log`、`present.log`、`summary.json`、`mfm-windows.csv`、`continuous-pixels.json` 和 PNG。新版的两项可视回归在 `artifacts/phoenix/mfm-check/post-size/`。仓库只保留可复现源码和数值记录。

### Windows 客户端早期基线

`artifacts/phoenix/endurance-1797257233288/{scenario.json,trace.jsonl,result.json}` 为主 Agent 的 Windows 已登录应用、MiSans 和本机 HTTP/WS 夹具记录。该副本早于 TextView 和宽幅表情调整，保留同一解析与直传接口。累计观察到 263 条帖子和 10 次页面切换，最终时间线保留 200 条。313 次解析处理 57,645 UTF-8 字节、2,726 个节点，另有 273 次已挂载内容复用，0 次预算回退，结束时存活 21 棵树。解析次数也包含昵称与虚拟列表预备行。

| 阶段 | 累计毫秒 | 每次调用均值，微秒 |
| --- | ---: | ---: |
| mfm-rs 解析 | 2.1623 | 6.91 |
| Rust 树直接转换至 QuickJS | 2.7156 | 8.68 |
| JS 侧整次调用，包含前两项 | 6.0638 | 19.37 |

10 次页面切换前后解析累计都为 17。此轮滚动结束到隐藏、恢复和退出时均为 313。隐藏前、隐藏后、恢复后，活动动画依次为 3、0、3。滚动期间记录了 10,442 个 requestAnimationFrame 间隔，P50 为 6 ms，P95 为 6 ms，P99 为 7 ms，最长为 31.35 ms。该指标覆盖客户端调度、滚动和渲染期间的帧回调，独立于单次桥调用耗时。更长的验收样本以对应客户端版本的运行记录为准。

## NoteCard 投票

[NotePoll.tsx](../../../phoenix/src/features/NotePoll.tsx) 对照 Web 的 `MkPoll.vue`、`MkNote.vue`、`MkCwButton.vue`、`MkDialog.vue` 和 `MkSystemIcon.vue`。选项按正文的 80% 字号显示，仅解析昵称模式允许的表情。选择区使用原生 radio 或 checkbox，向辅助功能树传递 checked、disabled、busy 和带结果的标签。对话框使用 NSH Dialog 的 alertdialog、键盘焦点管理和取消机制，问号图标使用 Canvas 的描边动画。票数条以原生 scaleX 从左边缘展开，持续 1 秒，系统减少动画或页面转入后台后直接设置目标比例。0 票时按 0 绘制。

- 单选已投、截止或只读时显示结果。单选已投与截止均禁止再次提交。多选按选项禁用已选项，其余仍可选择。查看结果可切回投票。访客点击选项发起登录，不在登录后代为提交。营地关闭远程交互，异地主机作者的投票只展示结果。
- 内容警告和长帖独立折叠。警告打开后，如仍为长文本，正文保留 9em 预览和渐变展开按钮，投票、附件区和引用都等到再次展开才挂载。测试入口为 `cw-<id>`，两层同时存在时长文按钮为 `more-<id>`。
- 选择时固定帖子 ID、选项文本和登录用户。确认时再次核对这些信息、页面可见性和精确时间。截止提示复用共享 Clock，确认时再次读取当前时间。选项失效、页面隐藏或弹窗过期都会取消确认。只在确认后调用 `AppModel.vote(note, choice)`，choice 从 0 起。业务层在服务端接受后回读并同步时间线与详情，处理跨设备重复投票、过期和网络错误。视图层在请求期间锁定控件，避免重复提交。
- [NotePoll.test.ts](../../../phoenix/src/features/NotePoll.test.ts) 在实际 App.tsx 入口执行登录、单选确认与取消、预览、内容警告、长文多层折叠、多选、访客、截止时间、零票、只读及另一设备先投票的回读。执行 `nsh test -j 1 src/features/NotePoll.test.ts --junit ../poll.xml` 通过 8/8。无障碍断言检查 NSH 的语义树，系统读屏软件的实际播报另行确认。
- [NotePollVisual.ts](../../../phoenix/src/features/NotePollVisual.ts) 在 Windows 900 × 640 的真实应用窗口中验证结果展示、对话框居中、投票及注销。使用隔离的 NSH 网络回包，图中断线提示来自未模拟的实时订阅。选项由 17 票变为 18 票，总计由 35 票变为 36 票。请求体为 noteId 等于 n80、choice 等于 1，恰好调用一次。复制为同目录 `NotePollVisual.test.ts` 后运行 `nsh test src/features/NotePollVisual.test.ts --target windows --junit ../poll-win.xml -v`，通过 1/1。隔离目录内保留 `poll-hidden.png`、`poll-preview.png`、`poll-confirm.png` 和 `poll-voted.png`。
