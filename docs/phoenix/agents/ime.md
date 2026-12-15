# Phoenix 桌面输入法验收

Windows 用隔离副本中的真实发帖框检查系统拼音候选、IMM 组合生命周期和防误发。Linux 用未插桩的发行归档检查 IBus 系统候选及实际回环发帖，命令和证据见 [Linux 输入法验收](ime-linux.md)。两项均不向使用者桌面发送全局按键。

## 2026-12-15 Linux 实测

`phoenix/verify/ime-linux.ps1` 在带动画时间线上完成 6/6。Ubuntu 24.04 的 IBus 1.5.29-rc2 默认模式和显式异步模式各验收三项。中文拼音和日文假名选词时按 Ctrl+Enter 仍保留候选，按 2 选择「你好吗」或按 Enter 确认「漢字」均无发帖请求。再次按 Ctrl+Enter 各收到一份完整正文。普通拼音选词后切回英文续写也通过。Windows 的微信输入法后台候选限制见下文。

## Windows 范围与复跑

在桌面仓库根目录用专用的 PowerShell 7 进程运行。

```powershell
pwsh -NoProfile -File ./phoenix/verify/ime.ps1
```

依赖 Windows x64 桌面、已有的中文拼音转换服务、带 C++/WinRT 的 Windows SDK、MSVC x64、Rust MSVC、NSH 0.9.0。脚本按 `-Cli`、`NSH_HOME`、`artifacts/phoenix/tool/nsh/bin/nsh.exe` 和 PATH 顺序查找命令。`-TargetDir`、`-Cache` 默认沿用 `CARGO_TARGET_DIR`、`NSH_CACHE`。Cargo 单任务运行，复用缓存时避免与其他构建并发。用 `-Fonts` 或 `PHOENIX_TEST_FONTS` 传入四种 MiSans WOFF2 所在目录。该目录只供测试模块从本机读取，原生宿主在四个字重完成注册后开始输入。

每次运行创建独立的 `artifacts/phoenix/platform-check/ime/run-<时间戳>/`，其中包括项目副本、隔离的用户数据目录、检查日志、两份 JUnit、`events.log` 和四张窗口截图。副本使用应用标识 `cafe.stellasora.camp.phoenix.imecheck`，仅保留回环地址的 HTTP 能力。`tests/fixtures.ts` 接管登录、时间线和发帖请求。窗口入口直接加载副本中的 `App.tsx`，执行发帖弹窗 `post-text` 与 `post-send` 的断言。

仅测试副本链接 `verify/ime.cpp` 和 `verify/ime.rs`。按键通过 NSH 的测试接口发送给该宿主。助手在 UI 线程核对窗口类、标题、进程、线程和焦点，并拒绝操作前台窗口。测试只对当前窗口创建[独立输入上下文](https://learn.microsoft.com/en-us/windows/win32/intl/input-context)，结束时恢复原上下文，不切换系统输入法，不向桌面发送全局键盘或鼠标输入。测试模块的注册代码和快捷键仅写入副本。

## 2026-12-15 Windows 实测

证据目录为 `artifacts/phoenix/platform-check/ime/run-1797266946084/`。NSH 检查通过，headless 与 Windows 开发宿主各通过一项。副本中的 `App.tsx`、`src/features/Composer.tsx` 和 `src/app/composer.ts` 与冻结源码逐字节相同。

### Windows 系统拼音转换

在同一宿主第二次打开编辑框后，测试从其独立输入上下文读出真实预编辑串 `ni`。测试进程使用 [Windows TextConversionGenerator](https://learn.microsoft.com/en-us/uwp/api/windows.data.text.textconversiongenerator?view=winrt-26100) 的 `zh-Hans-CN` 服务[查询最多八个候选](https://learn.microsoft.com/en-us/uwp/api/windows.data.text.textconversiongenerator.getcandidatesasync?view=winrt-26100)。本机返回八项。测试从系统结果中选出第 2 项「尼」，把该结果写回同一个 IMM 预编辑串并确认。脚本要求「尼」位于前八项内且为非首项，日志仅保留数量、位置和被选字符。

| 步骤 | 编辑框与输入上下文 | 本轮新增发帖 |
| --- | --- | --- |
| 返回候选后按 Ctrl+Enter | `Ani`，预编辑 4 字节，发送禁用 | 0 |
| 选中「尼」后按 Ctrl+Enter | `A尼`，预编辑 2 字节，发送禁用 | 0 |
| 完成组合 | `A尼`，预编辑归零，发送可用 | 0 |
| 恢复原输入上下文，按 Ctrl+Enter | `notes/create` 正文为 `A尼` | 1 |

这一轮收到 1 次组合开始、4 次更新、1 次结果和 1 次结束。查看 `events.log` 的 `winrtCount=8 position=2`、`winrtApplied=1 scalar=5c3c` 与各阶段的 `newRequests`。`requests` 累计包含上一轮已完成的发帖。截图 `ime-windows-choice.png` 和 `ime-windows-confirmed.png` 分别记录编辑框中的选词和确认状态。选词由测试使用系统返回值完成，未打开输入法自带的候选窗口。

### 混合文本与快捷键

| 路径 | 结果 |
| --- | --- |
| NSH headless | `App.test.tsx` 通过 `app.compose` 预编辑并取消 `lvren`，草稿为空。随后输入中文、按 Enter、粘贴文本，再按 Ctrl+Enter，仅提交一次，正文与换行符合预期。 |
| Windows IMM 预编辑 | [ImmSetCompositionStringW](https://learn.microsoft.com/en-us/windows/win32/api/imm/nf-imm-immsetcompositionstringw) 分别设置 `ni` 与 `你あ별`，输入上下文读回 4、6 字节。两次测试均保留已有字母 `A`，预编辑期间发送按钮禁用。 |
| Windows 快捷键 | 组合串为 `你あ별` 时依次按 Ctrl+Enter、Enter。两次均保留 `A你あ별`，按钮禁用，发帖请求为零。 |
| Windows 确认与发送 | [ImmNotifyIME](https://learn.microsoft.com/en-us/windows/win32/api/imm/nf-imm-immnotifyime) 的 `CPS_COMPLETE` 完成组合。预编辑归零，发送恢复，原输入上下文恢复成功。普通 Enter 插入换行，再输入「完」并按 Ctrl+Enter，恰好一次 `notes/create`，正文为 `A你あ별\n完`。 |
| 原生窗口消息 | 两次组合累计收到 2 个 `WM_IME_STARTCOMPOSITION`、4 次含 `GCS_COMPSTR` 的更新、2 次含 `GCS_RESULTSTR` 的提交、2 个 `WM_IME_ENDCOMPOSITION`。脚本要求各类消息均出现，并核验预编辑开始和结束时的字节数。 |

更新 TSF 生命周期后，在 `platform-check/ime/run-1797268209463` 再次运行，预编辑、显式提交和中文第二候选均通过。按“尼”替换组合串时继续保护快捷键，完成后提交一次 `A尼`。见[事件记录](../../../benchmarks/archive/2026-12-14/client/input/win-imm-events.txt)和[输入资源](input-resources.md)。

## Windows 输入法候选窗口的验收边界

本机中文配置列出微信输入法和微软拼音。测试宿主语言为 `0804`，活动文本服务为微信输入法（`86598fb9`）。在仅属于该窗口的两个 TSF 文档上分别[设置文档焦点](https://learn.microsoft.com/en-us/windows/win32/api/msctf/nf-msctf-itfthreadmgr-setfocus)并恢复。[TestKeyDown](https://learn.microsoft.com/en-us/windows/win32/api/msctf/nf-msctf-itfkeystrokemgr-testkeydown) 对 N、I、空格均未接管，TSF 和 IMM 读取到的候选数均为零，窗口没有收到 `IMN_OPENCANDIDATE`。`CPS_CONVERT` 按原文提交 `ni`。脚本独立警告候选缺失，微信输入法的实际候选选择仍待交互验证。微软拼音、日文及韩文输入法的键盘转换也未操作。

另有一个空消息对照，见 `artifacts/phoenix/platform-check/ime/bare-start.log`。背景输入上下文关闭，单独投递 `WM_IME_STARTCOMPOSITION` 时没有预编辑串，发送按钮保持可用，Ctrl+Enter 会提交已有的 `A`，记录到一次模拟请求。上表的零误发结果限定于 Windows 已建立预编辑串的阶段。

## Windows 自定义字体与彩色表情

NSH 0.9.0 在窗口内使用 RichEdit。系统字体走 DirectWrite，运行时注册的 MiSans 走 GDI。后者能显示内存字体，但表情会按文字颜色绘制。Windows 实窗用同一行中日文和月亮确认了这一区别。微软介绍了 [RichEdit 两条绘制路径与字体选项](https://devblogs.microsoft.com/math-in-office/richeditd2d-window-controls/)及 [DirectWrite 彩色字形绘制](https://learn.microsoft.com/en-us/windows/win32/directwrite/color-fonts)。

[Windows 补丁](../../../phoenix/ext/nsh-windows-0.9.0.patch)在创建编辑器时启用 RichEdit 的彩色表情与字体标志。对内存字体路径，按 Unicode 字素簇判断默认表情样式和变体选择符，用 RichEdit 的 UTF-16 坐标定位完整字形，在缓存绘制指令内绘制 Segoe UI Emoji 的彩色图层。相同簇在本次绘制中复用布局。光标、换行、选区、组合串与剪贴板仍由原编辑器负责。密码框跳过此步骤。选中文字和输入法处理中的字形沿用系统绘制，取消选择后恢复彩色，显式文本样式不切换成彩色。当前字体缺字、单元格过窄、双向文本边界不明确时保留系统原图。

[同一内容的窗口测试](../../../phoenix/verify/native.ts)在 150% 缩放的 1440×900 与 900×640 两档窗口通过。发帖框内月亮的金色像素位于 y=160–173，两档与 Web 相同，左边界在 Web 左侧 1 个逻辑点。宽屏继续输入带肤色、家庭组合及变体选择符的多行正文，全选、取消选区、删除末尾感叹号，切至深色模式并粘贴 2,009 个 UTF-16 码元，检查完整值。恢复原文、关闭、重开发帖框后发送。见[几何与像素](../../../benchmarks/archive/2026-12-14/client/layout-welcome/windows.json)和[用例记录](../../../benchmarks/archive/2026-12-14/client/layout-welcome/windows.xml)。本机验收目录 `artifacts/phoenix/native-1797283255083/` 的 compose-emoji、compose-selection 和 compose-wrapped 截图展示三种状态。

## 表情前缀与组合文字复测

[MiSans 事件](../../../benchmarks/archive/2026-12-14/client/ime-final/misans-events.txt)和[系统字体事件](../../../benchmarks/archive/2026-12-14/client/ime-final/system-events.txt)均使用彩色月亮与 A 作为初始文本。预编辑从第三个 UTF-16 码元之后开始。测试专用的 Rust 模块只接受四个固定的字重，在运行时读取 MiSans 源文件。测试等待客户端的四次注册结束才开始输入，窗口截图可看到金色月亮与 A 后的组合下划线。

|预编辑及确认|组合期间发帖|完成组合后的正文|最终请求数|
|---|---:|---|---:|
|真实 IMM 组合、回车、换行和续写|0|`🌙A你あ별` 换行后接 `完`|1|
|Windows 拼音，8 个候选中选第 2 项|0|`🌙A尼`|1|

两种字体的[窗口结果](../../../benchmarks/archive/2026-12-14/client/ime-final/misans-windows.xml)和[系统字体对照](../../../benchmarks/archive/2026-12-14/client/ime-final/system-windows.xml)均通过，测试完成后两次恢复了原窗口输入上下文。证据分别在本机 `artifacts/phoenix/platform-check/ime/run-1797287112846` 和 `run-1797287237202`。请求去向为测试路由。本机第三方输入法在非前台窗口未提供候选列表，其原生候选浮窗仍需前台验收。
