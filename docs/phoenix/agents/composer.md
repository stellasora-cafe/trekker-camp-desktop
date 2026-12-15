# Phoenix 发帖与表情

## 交互与接口

[Composer.tsx](../../../phoenix/src/features/Composer.tsx) 使用 NSH 输入框、滚动视图和动画。空白发帖卡片宽 520、高 269，顶边 32，窄窗口最多占内容区的 95%。背景模糊由窗口底层与遮罩配合完成。普通进出用 200 ms 淡入淡出和 0.9 至 1 的缩放。发送成功后用 300 ms 向上移动 300 个逻辑像素，缓动曲线为 `[0.5, -0.5, 1, 0.5]`。减少动态效果时直接完成退出。Web 对照来自 `MkPostForm.vue`、`MkPostFormDialog.vue`、`MkModal.vue` 和 `artifacts/phoenix/evidence/web-composer-{900,1440}.png`。

- 工具栏顺序为添加图片、从网盘选择图片、投票、内容提示、话题标签、提及、在正文中插入图片、插入表格、表情符号。更多选项含回应范围、保存草稿、定时、预览、MFM 装饰、内容提示和重置。拖动正文右下角调高，点击恢复自动高度。
- Enter 换行，Ctrl+Enter 或 macOS 的 ⌘+Enter 发送。输入法组合、菜单和子弹窗开启时拦截发送。Esc 先关闭最上层。首尾按钮通过 `Tool.buttonRef` 与局部快捷键支持 Tab、Shift+Tab 循环，窗口操作与状态提示可点击。`Popup.onVisible` 仅在调用者提供回调时跟踪菜单生命周期。
- [ComposerText.ts](../../../phoenix/src/features/ComposerText.ts) 和 [ComposerDialogs.tsx](../../../phoenix/src/features/ComposerDialogs.tsx) 使用 UTF-16 选区。MFM 装饰可包住已选正文，表格可在光标位置插入或替换。粘贴制表符分列文本可选择保留原文或生成表格，直接粘贴到单元格会展开行列。删除附件同步重排已有 `$[img N]` 索引。提及只搜索本站，离线时从当前账号、回复对象和已加载的帖子作者中筛选。
- [ComposerPoll.tsx](../../../phoenix/src/features/ComposerPoll.tsx) 使用 `CreatePoll`，接受 2 到 10 个不同选项，每项最多 50 字。支持多选、永久有效、指定本地日期和指定时长，提交验证复用 `notePayload`。内容提示单独限制 100 字，正文计入发布时实际附带的话题。隐藏的提示和话题在当前窗口再次打开时恢复，隐藏期间不随正文提交。
- [composer.ts](../../../phoenix/src/app/composer.ts) 通过控制器接入 `AppModel`。在修改正文、投票、话题和可见性后延迟 300 ms 保存，上传完成、关闭编辑器和退出前立即保存。存储按站点和账号隔离，使用[平台保护存储](platform.md)。账号内按普通发帖、频道、回复和引用目标分别保存，发送完成只清理对应草稿。草稿保留已完成上传的附件记录，不保存本地文件内容。
- 系统报告离线时可继续编辑，上传和发送需联网。串流重连期间仍可使用可达的 HTTP 接口。结果不确定时先核对最近 50 条自己的帖子，检查正文、回复、频道、可见范围、内容提示、附件和投票选项，避免重发。发送时按钮沿用 `MkEllipsis.vue` 的三点动效，成功后仅在退出动画期间显示勾，并禁止再次提交。收到 `SUBMISSION_UNKNOWN` 立即保存时间并发起只读回查，匹配后按同一成功路径收起。读取失败保留草稿和待查时间，重新打开后再次提交原文会先读，不重放写入。回读成功但未匹配时显示发送失败，保留正文。
- 文件选择与粘贴共用 [validateImages](../../../phoenix/src/platform/files.ts)。入口接收 NSH `File`，校验文件头为 PNG、JPEG、GIF、WebP 或 AVIF，每张最多 30 MiB，每帖最多 16 张。取消会中止当前上传，保留已完成的附件并忽略后续迟到结果。网盘通过 `driveFiles` 分页读取图片，按 ID 去重并直接引用。

## 会话撤销与重启前保存

- [控制器](../../../phoenix/src/app/controller.ts) 收到服务端撤销后直接清空界面。编辑器立即提交尚在 300 ms 延迟期内的修改，在当前应用中按站点和用户 ID 保留未完成的写入或删除。不同账号可以独立完成，同一账号连续写入时合并已过期的中间版本。写入成功后释放快照，下一次登录从受保护的存储读取。失败后同一账号可重新打开本次运行中的草稿，其他账号看不到草稿和原账号的错误详情。
- 主动注销使用 `beforeLogout()`，只检查当前账号。退出应用和[前端热更新](../../../phoenix/src/app/updates.ts)重启前调用 `beforeQuit()`，等待所有未完成的保存和清理，并重试失败操作。期间再次编辑会等待最新版，发生会话切换会取消本次退出。当前草稿保存失败时重新打开编辑器，允许复制或主动丢弃。其他账号的失败只给出通用存储提示，仍可注销并切回原账号。
- 收到成功回执即排队删除原草稿，界面保留原文直到退出动画结束。清理失败时继续保留删除标记，阻止旧稿再次出现和更新重启。内存快照与删除标记仅存在于当前应用，系统强制结束进程或断电时，仍以已完成的加密文件写入、删除为准。

## 表情数据

发帖和时间线回应共用 [EmojiPicker.tsx](../../../phoenix/src/features/EmojiPicker.tsx)。仅在联网且打开面板时调用 `listEmojis()`。关闭、切换页面、站点或账号后释放面板，忽略旧请求的迟到结果。自定义表情支持名称、别名、分类、标签和预览。服务异常时保留常用回应与通用表情。每次展开最多 42 项，可继续加载。

[EmojiCatalog.ts](../../../phoenix/src/features/EmojiCatalog.ts) 源于 Web 工作区安装的 `@misskey-dev/emoji-data@17.0.3/built/emojilist.json`。按 `packages/frontend-shared/js/emojilist.ts` 的规则去掉第 8 类旗帜，保留原顺序的 1,652 个三元组，依次为字符、短名称、分类号。SPDX 为 `MIT AND Unicode-3.0`。发布随附 [emoji-misskey.txt](../../../phoenix/LICENSES/emoji-misskey.txt)、[LICENSE-CLDR.txt](../../../phoenix/LICENSES/LICENSE-CLDR.txt) 和 [LICENSE-EMOJILIB.txt](../../../phoenix/LICENSES/LICENSE-EMOJILIB.txt)。

## Windows 复现

在桌面仓库根目录启动独立的 PowerShell 7 进程，使用已准备好的 NSH 0.9.0、Rust 和 Windows 工具链。下例复用本机已预热的离线缓存，在单独目录创建临时工程。测试网络回包来自 [fixtures.ts](../../../phoenix/tests/fixtures.ts)，使用独立的应用 ID，网络权限限于本地测试服务。主工程的 `.nsh` 保持原状。

```powershell
$ErrorActionPreference = 'Stop'
$repo = $PWD.Path
$work = Join-Path $repo 'artifacts/phoenix'
$lab = Join-Path $work 'platform-check'
$cache = Join-Path $lab 'm5'
$sample = Join-Path $cache ('composer-' + [guid]::NewGuid().ToString('N'))
$test = Join-Path $sample 'host'
$env:NSH_HOME = Join-Path $work 'tool/nsh'
$cli = Join-Path $env:NSH_HOME 'bin/nsh.exe'
$env:NSH_CACHE = Join-Path $cache 'cache'
$env:CARGO_TARGET_DIR = Join-Path $cache 'target'
$env:CARGO_NET_OFFLINE = 'true'
$env:CARGO_BUILD_JOBS = '1'
$env:APPDATA = Join-Path $sample 'profile/Roaming'
$env:LOCALAPPDATA = Join-Path $sample 'profile/Local'
$env:TEMP = Join-Path $sample 'temp'
$env:TMP = $env:TEMP
foreach ($dir in $test, $env:APPDATA, $env:LOCALAPPDATA, $env:TEMP) {
    [System.IO.Directory]::CreateDirectory($dir) | Out-Null
}
& "$repo/phoenix/ext/prepare-windows.ps1" -ToolsDirectory $lab
foreach ($path in 'src', 'tests', 'assets', 'ext', 'App.tsx', 'App.test.tsx', 'tsconfig.json', 'nsh.lock') {
    Copy-Item -LiteralPath "$repo/phoenix/$path" -Destination $test -Recurse
}
$config = Get-Content -Raw "$repo/phoenix/nsh.json" | ConvertFrom-Json
$config.id = 'cafe.stellasora.camp.phoenix.composertest'
$config.name = 'PhoenixComposerProbe'
$config.capabilities.network.http = @($config.capabilities.network.http | Where-Object host -in 'localhost','127.0.0.1')
$config | ConvertTo-Json -Depth 14 | Set-Content -LiteralPath "$test/nsh.json" -Encoding utf8
Set-Location -LiteralPath $test
Write-Output $test
& $cli check
if ($LASTEXITCODE) { throw 'NSH check failed' }
foreach ($case in 'src/app/composer.test.ts', 'src/app/composer.persistence.test.ts', 'src/app/updates.test.ts', 'src/app/composer.ui.test.ts', 'src/platform/tests/platform.test.ts', 'App.test.tsx') {
    & $cli test $case --jobs 1
    if ($LASTEXITCODE) { throw "Failed $case" }
}
Copy-Item -LiteralPath 'src/app/composer.visual.ts' -Destination 'src/app/composer.visual.test.ts'
& $cli test src/app/composer.visual.test.ts --target windows --jobs 1 --junit 'composer-windows.xml'
if ($LASTEXITCODE) { throw 'Windows visual test failed' }
```

## 验证记录

NSH 0.9.0 在 Windows x64 上通过类型检查。隔离结果位于 `artifacts/phoenix/platform-check/m5/`，不随应用分发。

| 入口 | 覆盖内容 | 结果与报告 |
| --- | --- | --- |
| [composer.test.ts](../../../phoenix/src/app/composer.test.ts) | 隔离恢复、发送核对、写入中再编辑、写入失败、中断上传、失败文件、表格和发送动画 | 8/8，`composer-unit.xml` |
| [composer.persistence.test.ts](../../../phoenix/src/app/composer.persistence.test.ts) | 延迟写入期间的 401 撤销、错序完成、重登与跨站隔离、清理失败、已发帖动画、更新前重试，以及三种桌面平台的应用入口 | 10/10，`draft-1797277846226/persistence.xml` |
| [composer.ui.test.ts](../../../phoenix/src/app/composer.ui.test.ts) | 应用入口登录、选区、表格、粘贴本地图片、网盘、投票、话题、提及、通用及自定义表情、离线、键盘焦点、菜单和输入法 | 14/14，`composer-ui.xml` |
| [platform.test.ts](../../../phoenix/src/platform/tests/platform.test.ts) 与 [App.test.tsx](../../../phoenix/App.test.tsx) | 文件选择、取消、托盘退出、跨平台存储分支和输入法预编辑 | 7/7 与 5/5，`composer-platform.xml`、`composer-smoke.xml` |
| [composer.visual.ts](../../../phoenix/src/app/composer.visual.ts) | 实际 Windows 开发宿主、两个窗口尺寸、反向焦点循环、关闭后重开、表格、投票、插入表情与注销 | 2/2，`composer-native.xml`、`composer-native.log` |

- 2026-12-15 草稿专项记录在 `draft-1797277846226/`。前七项用可控异步存储和模拟更新下载、重启，执行真实编辑器和更新控制器。后三项从 App.tsx 用手动时钟模拟 Windows、Linux、macOS，A 离线编辑 100 ms 后联网，网盘接口返回 401，B 登录并正常注销，A 再登录取回中日文原文。在无本机数据目录的 headless 环境中，三端关闭窗口均被未保存草稿拦截，普通 Storage 未写入正文。独立工程用 `resolve.alias` 替换原生图片和排版服务，禁用原生密钥调用。此轮验证运行中恢复、隔离及重启条件，未操作系统密钥库或切换真实签名包。已有编辑器、更新、离线与输入法、临时存储分支共 14 项相关回归通过，报告为 `persistence-*.xml`。类型检查见 `persistence-types.log`。
- 900 × 640 和 1440 × 900 窗口中，初始卡片的左上角坐标分别是 (190, 32) 和 (460, 32)。150% 缩放下，实测宽 520、高 269.333 个逻辑像素。900 宽窗口中从正文连按 10 次 Tab 到关闭按钮，Shift+Tab 返回表情按钮，Enter 打开表情面板。Esc 收起面板，Tab 和 Enter 关闭编辑器，再次打开后恢复原文。
- `composer/nsh-composer-900.png`、`composer/nsh-composer-1440.png` 记录初始布局。`composer/nsh-composer-table.png`、`composer/nsh-composer-poll.png`、`composer/nsh-composer-emoji.png` 记录工具状态。1440 宽窗口中，表格弹窗为 720 × 520，左上角 (360, 190)。
- 实机脚本使用模拟用户和 API，未接通实时订阅。截图中的头像首字和断线提示来自测试环境。脚本验收几何尺寸、输入、焦点和交互结果，未做全屏逐像素比较。NSH 的 `app.compose` 在 Windows 原生测试目标缺少实现，预编辑和输入法按键保护用 headless 的组合事件验证。

## 服务端草稿、定时发布与帖子菜单

[PostActionsApi](../../../phoenix/src/camp/postActions.ts) 由 CampClient 注入，共用设备授权和错误处理。[发帖窗口](../../../phoenix/src/features/Composer.tsx) 与 [草稿面板](../../../phoenix/src/features/ComposerDrafts.tsx) 对齐 Web 的 `MkPostForm.vue`、`MkNoteDraftsDialog.vue` 及 `utility/draft-autosave.ts`。

- 点击头像打开草稿或定时列表。每次保留 10 条，按 `sinceId` 和 `untilId` 翻页。选择普通草稿恢复正文、内容提示、可见性、收件人、回应范围、投票、话题、附件与频道。已删除的目标显示“已删除的帖子”。取消定时直接调用 `notes/drafts/update` 清空排期，删除草稿经确认调用 `notes/drafts/delete`。
- 更多选项提供回应范围、保存草稿、定时与重置。重置经确认清空内容，窗口保持打开。定时选项读取账号的 `scheduledNoteLimit`，本地日期与时间换算成毫秒时间戳，提交给服务端草稿并设置 `isActuallyScheduled`。普通发送仅在收到帖子或完成丢失回执核对后清理对应的服务端草稿。编辑长文满 500 字后静置 3 秒或关闭编辑器时保存到服务端，串行复用返回的草稿 ID。账号重置及更换草稿后隔离迟到的回包。
- [NoteCard](../../../phoenix/src/features/NoteCard.tsx) 以 `utility/get-note-menu.ts` 和 `composables/use-note.ts` 为依据。作者可置顶、删除并编辑，作者及版主可删除。确认删除后收到成功回执再移除关联帖子并打开重编辑，原始内容随编辑器恢复。频道置顶先取当前 ID 列表。命中软屏蔽词的正文、回复及引用先折叠，点击才挂载正文。举报使用 `discovery.changeProfile`，仅用户点击“发送”才提交。
- [嵌入代码](../../../phoenix/src/features/PostActions.tsx) 提供主题、圆角与边框参数，结果使用站点的 `/embed/notes/` 和 `/embed.js`。帖子、便签、话题与用户时间线的[预览](../ADR-0002.md)按需打开只读临时 WebView。生成代码或关闭后卸载，引擎不可用时显示原生摘要。桌面宿主未提供系统分享接口，按 Web 的 `isSupportShare()` 分支隐藏系统分享，提供内容和链接复制。魔王入口打开个人主页。

[PostActions.test.ts](../../../phoenix/src/features/PostActions.test.ts) 从 App 入口覆盖作者权限、取消删除、重编辑、置顶、软折叠、举报内容、草稿恢复、定时提交与取消及指定收件人。[composer.test.ts](../../../phoenix/src/app/composer.test.ts) 覆盖长文首次保存期间继续编辑、后续更新和恢复。测试网络由本地夹具响应。真实账号定时任务在服务端的到点发布、推送和过期处理待站点验证。

个人主页用 `app.showSpecified(user)` 打开发帖框，按 `specifiedUserId` 单独保存本机草稿。收件人选择器可增删用户，选择用户时补齐正文中缺少的提及。服务端通过 `visibleUserIds` 限定范围。草稿第一次自动保存仍在进行时，再编辑会保留最新正文，首次保存返回的 ID 用于后续更新。

主流程在本轮集合管理扩展前运行 NSH 用例，`PostActions.test.ts` 6/6、`composer.ui.test.ts` 14/14、`composer.test.ts` 10/10、`desktop-lifecycle.test.ts` 7/7、`Collections.test.ts` 17/17 通过。

## 发帖引导与临时账号

[ComposerTour.tsx](../../../phoenix/src/features/ComposerTour.tsx) 根据 Web 的 `MkPostForm.vue#showTour`、`utility/tour.ts`、`MkSpot.vue` 和简体中文词条逐步显示正文、工具栏、账号菜单、可见性、菜单和发帖按钮。通过实际控件的 `ViewRef.measure()` 获取窗口坐标，每边留 8 像素。引导可返回上一步，位置切换 200 毫秒，高亮脉动周期一秒，遵循减少动效偏好。关闭说明或完成后按账号保存 `postFormTipClosed`，关闭引导时释放布局跟踪。

顶部账号菜单沿用 Web 的草稿列表、定时发布列表、当前账户和其余账户顺序。选择只调用 `app.setPostAccount(id)`，当前临时发帖人由 `app.postAccount()` 提供，顶部头像、预览头像、昵称和 MFM 作者均使用该值。发送与草稿归属由主控制器管理。

[ComposerTour.test.ts](../../../phoenix/src/features/ComposerTour.test.ts) 在 Windows NSH headless 中通过 2/2，`last-tour.log` 记录耗时 3.5 秒。900 宽时核对实际 6 个控件与高亮框四边位置、返回上一步、完成后重开。1440 宽时核对关闭说明记忆、账号菜单入口与预览作者。使用本地合成账号并开启减少动效，未对动画过程逐帧截图。

主流程联合回归通过，`tsc-ship.log` 的 TypeScript 检查正常，`last-account4.xml` 4/4（6.9 秒），`last-receipt.xml` 1/1（2.3 秒）。

## 固定发帖框

[时间线顶部](timeline.md) 使用同一套编辑器，`activateInlinePost()` 打开当前账号的普通草稿，保持时间线页面与滚动容器。展开回复时保存普通草稿，关闭后恢复，发送普通帖子时保留未发出的回复。固定模式隐藏关闭按钮和弹窗背景，仅编辑器内焦点响应发送快捷键。支线面板沿用网盘、提及、草稿、定时和表格的原生对话框。主流程复跑 `composer.ui.test.ts` 14 项、`composer.test.ts` 10 项通过。

## 粘贴本站帖子链接

[发帖框](../../../phoenix/src/features/Composer.tsx) 对照 Web `MkPostForm.vue` 的 `onPaste`、`draftKey`、`quoteId` 和 `serverDraftPayload`。没有引用目标时，整段粘贴本站 `/notes/<id>` 链接会询问「是否引用此链接内容？」。取消在原选区插入完整链接。已有引用和站外链接仍按普通文本粘贴。文件、表格原有优先级不变。

确认后，[发帖模型](../../../phoenix/src/app/composer.ts) 用选中的临时发帖账号或当前账号调用 `notes/show` 检查目标。查不到、不可见、无法引用或请求失败时恢复原链接。取消和卸载会中止请求，旧请求按编辑器版本、账号和取消信号拦截。临时账号的读取会话用完即释放。相比 Web 直接记录 ID，桌面在确认后增加了这一次读取，避免发送时才发现引用目标不存在。

成功后保留正文选区、附件、回复目标、可见范围及当前发帖人，显示「已引用」和可移除的叉号。粘贴引用仅把 `quoteId` 写入当前草稿，普通发帖、回复、指定收件人和频道的草稿键保持不变。从帖子菜单发起的引用仍使用独立草稿键。只有链接也可发送。保存服务器草稿、定时发布、发送和回执比对统一使用 `renoteId`。服务器草稿已附带完整 `renote` 时沿用原有完整引用卡片，仅有 ID 时显示「已引用」。分享页使用独立的临时编辑器。

主 Agent 的 TypeScript 检查通过，Windows NSH 无头宿主的本地合成测试共 35/35 通过。`artifacts/phoenix/logs/complete-paste.xml` 记录[粘贴引用用例](../../../phoenix/src/features/ComposerQuote.test.ts) 5/5，包括取消选区、目标不存在、重新打开附图草稿、单独引用、临时发帖账号、取消和分享页隔离。`complete-drafts.xml` 10/10，`complete-compose-ui.xml` 14/14，`complete-share.xml` 6/6。未访问实站。
