# Phoenix 长程任务与 Agent 工作流

[实施计划](PLAN.md) · [进度表](STATUS.md) · [桌面交付检查](../../.agents/skills/shipping-desktop-change/SKILL.md)

**当前分工**　[ADR 0001](ADR-0001.md) 与[同站嵌入规则](ADR-0002.md)已生效。[逐页对照](PAGES.md)列出原生入口、原站流程及验证范围。当前施工以 [集成记录](agents/integration.md) 和 [进度表](STATUS.md) 为准。协议、UI 与主应用由主 Agent 维护，平台、MFM 和媒体各自负责独占路径与对应交接文档。下文 A/B/C 为最初建仓职责。

## Web 交互对照

以同一版本营地 Web 的组件、事件和简体中文文案为准。动手前找到源组件和调用处，沿用触发条件、顺序、位置、动画与结束时机。交接时写明组件路径、实测操作与仍有差异的地方。

- 发帖和回复沿用 `MkPostForm.vue` 与 `MkPostFormDialog.vue` 的按钮和收起动画。重连补取、写入回读和草稿保护由数据层执行。成功后不追加文字、二次确认或独立弹窗。
- 时间线按 `MkStreamingNotesTimeline.vue` 区分顶部和阅读中。窗口状态按 `MkOfflineGate.vue`，轻提示按 `MkToast.vue`，等待对话框按 `os.apiWithDialog` 和 `MkWaitingDialog.vue` 的实际调用点。只有 Web 调用相应组件时才展示。
- 核验正常和中断两条路径。用真实窗口检查滚动、焦点、遮挡、点击和定位，服务端核对最终写入次数。遇到平台限制时记录差异，避免自行添加说明条或步骤。

## 启动指令

在已有的 `旅人营地Phoenix` 工作树中启动任务，可直接使用这段话。

> 开始实施旅人营地 Phoenix。读根目录 AGENTS.md 和 docs/phoenix 下的 PLAN.md、WORKFLOW.md、STATUS.md。按进度连续推进 M0–M6，允许主 Agent 按本文分工并行委派。以 Windows 原生实测和独立 ZIP 为验收目标。只在本实验工作树开发，保留正式版和服务端原状。完成每阶段就记录证据并继续，遇到外部阻塞先做其余可做项。不要提交、推送、发布或操作生产环境。

## 接手与续跑

1. 从桌面仓执行 `git worktree list`，进入已经检出的 `旅人营地Phoenix`。核对 `git rev-parse --show-toplevel`、`git branch --show-current`、`git status --short`。若当前目录是服务端仓或正式版，直接切换工作目录，保留原有分支和改动。进度表与计划以这份工作树中的文件为准。
2. 阅读进度表和已有实现。主 Agent 认领依赖就绪的第一项，把当前目标、负责人与写入路径登记在表中。已有证据仍适用时直接续做。遇到上次中断的任务，先查文件、进程与最近的验证结果，接续未完成操作。
3. 先让一个真实场景可运行，再扩大同类功能。每阶段按“实现 → 定向验证 → 修复失败 → 集成验收 → 更新进度”循环。阶段通过后直接进入下一阶段。时间紧时优先保住可启动、能阅读、草稿安全的版本。
4. 外部条件缺失时记下具体报错、影响、已试过的途径和恢复所需条件。用可控的本地响应继续独立工作，保留真实联调任务。只在有待用户决定的范围变更、破坏性操作或外部权限问题时请求输入。

## 工具链

使用 [NSH 0.9.0 Windows x64](https://github.com/longbridge/nsh/releases/tag/v0.9.0)。工具只放在已忽略的 `artifacts/phoenix/`，环境变量只对当前 PowerShell 会话生效。首次准备时在桌面仓根目录执行下段，已有对应发行包时可复用。每个新终端都需要设置下段中的路径。

```powershell
$ErrorActionPreference = 'Stop'
if ((git branch --show-current) -cne '旅人营地Phoenix') { throw '请进入 Phoenix 工作树' }
$work = Join-Path (git rev-parse --show-toplevel) 'artifacts/phoenix'
$env:NSH_HOME = Join-Path $work 'tool/nsh'
$env:NSH_CACHE = Join-Path $work 'cache'
$cli = Join-Path $env:NSH_HOME 'bin/nsh.exe'
if (-not (Test-Path -LiteralPath $cli -PathType Leaf)) {
    New-Item -Path $work -ItemType Directory -Force | Out-Null
    $name = 'nsh-windows-x86_64.zip'
    $file = Join-Path $work $name
    $url = "https://github.com/longbridge/nsh/releases/download/v0.9.0/$name"
    curl.exe --fail --location --retry 2 --output "$file.sha256" "$url.sha256"
    if ($LASTEXITCODE) { throw '下载 NSH 校验文件失败' }
    curl.exe --fail --location --retry 2 --output $file $url
    if ($LASTEXITCODE) { throw '下载 NSH 发行包失败' }
    $hash = [regex]::Match((Get-Content -Raw -LiteralPath "$file.sha256"), '(?i)\b[0-9a-f]{64}\b').Value
    if ($hash -ne (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash) { throw 'NSH 发行包校验失败' }
    Expand-Archive -LiteralPath $file -DestinationPath (Join-Path $work 'tool')
}
$version = & $cli --version
if ($LASTEXITCODE -or $version -notmatch '^nsh 0\.9\.0\b') { throw "NSH 版本异常 $version" }
$version
```

- **应用入口**为 [App.tsx](../../phoenix/App.tsx)。[nsh.json](../../phoenix/nsh.json) 固定 NSH 0.9.0、应用身份、能力与实验更新公钥。参考 [项目结构](https://nsh.dev/docs/project-structure/) 和本机 `.nsh/types/`。新文件按目录补 SPDX，保留依赖锁文件。
- **开发**进入 `phoenix/`，用 `& $cli run --target windows --background` 启动。需要检查输入法和焦点时使用前台测试窗口，结束后仅关闭本任务启动的实例。不要同时让多个 Agent 执行会重写 `.nsh/` 的命令。
- **原生扩展**在 [phoenix-native](../../phoenix/ext/phoenix-native/src/lib.rs) 内注册 PhoenixVault、PhoenixMedia 和 PhoenixMfm。维护现有模块和调用契约，按 [nshm](https://nsh.dev/docs/nshm/) 核对生成声明。原生签名、NSH 功能或依赖变化时重新构建独立宿主。mfm-rs 由独立仓库维护，库问题先给出最小复现和回归测试，按项目所有者的授权更新源码和提交锁。
- **本地服务**按[本地开发指南](https://github.com/stellasora-cafe/trekker-camp/blob/bbc556f4e0a4166ea59aca265768cb15649660ef/SETUP.zh-CN.md)核对已有站点和测试账号。仅在隔离的本地实例运行写入场景，禁止复用日常客户端凭据、重置数据库或停止其他项目的服务。测试不得发送外部消息或引发第三方推送。

## 分工与交接

主 Agent 可以独立顺序完成所有职责。用户采用上方启动指令并允许委派时，最多同时运行三名执行 Agent。每个文件同时只有一个写入者。所有人共享工作树，保留其他人的修改，按已落地接口调整实现。

| 角色 | 独占写入范围（应用路径相对 `phoenix/`） | 交接物 |
| --- | --- | --- |
| 主 Agent | `App.tsx`、`App.test.tsx`、`nsh.json`、`tsconfig.json`、根锁文件、`src/app/`、`tests/`、应用说明及 `docs/phoenix/` | 依赖与接口决定、页面接线、集成场景、统一验证、工作进度和最终 ZIP |
| A 协议 | `src/camp/` 及相邻测试 | 账号、帖子和通知模型，业务操作与错误类型，授权和会话生命周期、HTTP、WS、分页与去重 |
| B 界面 | `src/ui/`、`src/features/`、`locales/` 及相邻测试 | 可操作页面、原生虚拟列表、键盘焦点、编辑器、窄窗及全部异常状态 |
| C 平台 | `src/platform/`、`ext/` 及相邻测试 | 浏览器、凭据保护、草稿、托盘、通知、构建所需的系统依赖与实测结果 |

**共享构建缓存**

Windows 在各自的专用 PowerShell 进程中从 `phoenix/` 运行 `./ext/prepare-windows.ps1`。它默认使用同一工作树的 `artifacts/phoenix/platform-check/target`。本机 D 盘与工作树共享空间，优先将编译中间文件和临时文件放在 E 盘的独立目录中。若主 Agent 已指定 `CARGO_TARGET_DIR`，沿用其绝对路径。每轮交接注明正在执行的编译、缓存目录和占用情况。原生编译串行，业务测试数据、签名材料、交付包和独立账号目录保持隔离。不同 Agent 可以并行读写各自负责的源文件。

以下示例在构建进程内生效，目录名以当轮协调人提供的为准。保留用户全局环境变量和 Cargo 配置。

```powershell
$work = 'E:\tmp\trekker-camp-phoenix'
$env:CARGO_TARGET_DIR = (New-Item -ItemType Directory -Path "$work/target" -Force).FullName
$env:NSH_CACHE = (New-Item -ItemType Directory -Path "$work/cache" -Force).FullName
$env:TEMP = (New-Item -ItemType Directory -Path "$work/temp" -Force).FullName
$env:TMP = $env:TEMP
```

每次启动大型编译前先检查工作盘与系统盘余量、内存及现有任务。某次调试构建产生约 20 GiB 的中间文件，多个临时目录的重复依赖会迅速占满工作盘。优先复用已有编译目录。测试全部结束后，由主 Agent 针对本次使用的工作树缓存清理。如果本次启动时已提供自定义路径，先确认它是 Phoenix 独占目录。原生测试程序、计数与截图保存在构建缓存外，无需删除整个 artifacts 目录。保留签名材料及实验归档。

**任务顺序**

- M0 由主 Agent 建工程并约定首批操作和数据结构。A 确认请求与响应样本，B 验证原生列表和中文输入，C 并行检查系统凭据能力。先约定登录结果、账号、帖子、分页和错误类型，避免把令牌传给视图。
- M1 合成首条真实路径。M2 确定帖子模型与合并规则后，按文件归属并行做 M3 和 M4，C 持续推进 M5。主 Agent 负责组合页面与系统事件，并测试网络失败、切换账号和窗口重启。
- M6 收敛改动，主 Agent 从新目录启动打包应用，逐条核对验收。A 复核账号和写请求，B 复核截图与导航，C 复核包内容和系统状态。发现问题交给原负责人修复，再验证受影响路径。

**派工时**给出阶段编号、可写目录、依赖接口、需覆盖的成功和失败场景、验证办法。联网搜索优先使用模型自带搜索及网页读取工具，工具不可用时才回退到 magpie 并说明原因。执行 Agent 不改共享入口、进度表和其他人的文件，不撤销已有修改。接口变动由主 Agent 统一协调。每次返回改动路径、接入方式、已跑命令与结果、剩余风险。主 Agent 在真实入口复验后更新进度。

## 验证与打包

下列命令在 `phoenix/` 执行。按本次改动选择定向检查，交付前补齐仍缺的项目。参考 [CLI](https://nsh.dev/docs/cli/)、[测试](https://nsh.dev/docs/testing-and-trace/)和 [Windows 打包](https://nsh.dev/docs/windows/)。

```powershell
& ./ext/prepare-windows.ps1
$env:CARGO_BUILD_JOBS = '1'
cargo fmt --check --manifest-path ./ext/phoenix-native/Cargo.toml
cargo test --locked --manifest-path ./ext/phoenix-native/Cargo.toml
& $cli check
& $cli test -j 1
& ./verify/windows.ps1 -Cli $cli
& ./verify/package.ps1 -Cli $cli
```

- 用 `nsh/test` 编写可重复的本地场景。无界面测试用 `open` 的 `platform: "windows"`、明确窗口尺寸及网络响应。实际窗口测试用 `--target windows`，截图用 `app.screenshot()`。界面测试中浏览器打开请求会被记录，浏览器真授权和输入法选词须在本地运行的应用中另验。
- [构建说明](../../phoenix/BUILD.md) 记录 Windows、Linux、macOS、实站与耐久脚本。打包前冻结当前交付源码，检查编入 js、net、svg、websocket、highlight、math 与 updater。用 package.ps1 生成的外层 Phoenix ZIP 交付，保留 exe、nsh/、dxcompiler.dll、LICENSES/、NOTICE 和对应的 source/。该脚本会自动解压到独立目录，验证包内身份和文件清单。
- 仅向该测试实例指定私有的 APPDATA、LOCALAPPDATA 和本地站点。执行 startup.ps1、portable.mjs 以及 [独立程序验收](agents/acceptance.md)。离线启动看欢迎页或已缓存状态，联机执行计划中的首轮用例。
- 记录测试机、版本、账号类型与数据规模。用相同数据测三次进程启动到窗口可操作的耗时，报告中位数，单列联网首屏。记录空闲 60 秒私有工作集、滚动 1,000 条长短混排样本的帧耗时与丢帧、ZIP 和解压大小。性能样本单独标为模拟数据。截图、计时和脱敏日志放在 `artifacts/phoenix/`。
- 按[桌面交付检查](../../.agents/skills/shipping-desktop-change/SKILL.md)核对适用项。执行 `git diff --check`，检查暂存区、新文件、忽略规则和包内容。把通过、失败、阻塞或跳过及原因写入[进度表](STATUS.md)，列出复现命令、实际产物和下一步。只交付本地结果。
