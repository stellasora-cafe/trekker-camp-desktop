# Phoenix 随包源码与许可

2026-12-14。仅适用于 Phoenix 实验客户端。正式版的 MyGo 许可收集、安装器与发布流程保持原样。

## 随包范围

[NOTICE](../../../phoenix/LICENSES/NOTICE) 说明应用、移植界面、依赖和品牌素材的来源。[许可原文目录](../../../phoenix/LICENSES/) 采用本仓 [Apache-2.0](../../../LICENSE)、[AGPL-3.0-only](../../../LICENSE-AGPL-3.0.txt)、[Tabler Icons 3.35.0](../../../phoenix/src/ui/LICENSE-Tabler.txt)、[品牌来源](../../../phoenix/src/ui/branding/RIGHTS.md) 及锁定版本的第三方原文。

| 组成 | 随包记录 |
| --- | --- |
| 原创协议、控制器、原生模块、自绘公共控件和工具 | 按源文件的 Apache-2.0 声明保留署名与许可 |
| 移植的页面、时间线交互、媒体、头像、MFM 文字和动效、主题 | 23 个 AGPL-3.0-only 文件。保留 syuilo、misskey-project 及 trekker-camp contributors 署名。组合前端按 AGPL-3.0-only 提供，随附本次构建源码 |
| Tabler Icons | [图标路径](../../../phoenix/src/ui/tabler.ts) 与 Paweł Kuna 的 MIT 许可 |
| Native Shell | [0.9.0 的 Apache-2.0 许可](https://github.com/longbridge/nsh/blob/v0.9.0/LICENSE-APACHE)，保留 Longbridge 署名 |
| mfm-rs | [607cbe5](https://github.com/HePudding/mfm-rs/tree/607cbe5084f607e73510e41dfc7fd2d605214c71) 的 MIT 许可与随库的 mfm-js、Misskey emoji、twemoji-parser 三份声明 |
| 标准表情目录 | [EmojiCatalog.ts](../../../phoenix/src/features/EmojiCatalog.ts) 使用 @misskey-dev/emoji-data 17.0.3，MIT AND Unicode-3.0。保留 [Misskey](../../../phoenix/LICENSES/emoji-misskey.txt)、[Emojilib](../../../phoenix/LICENSES/LICENSE-EMOJILIB.txt) 和 [CLDR](../../../phoenix/LICENSES/LICENSE-CLDR.txt) 声明 |
| 数学排版 | [RaTeX 0.1.16](https://github.com/erweixin/RaTeX/blob/9085bdd60c67d5fa1efeb1f46e9b3dcebebf7e54/LICENSE) 的五个 crate 与 [KaTeX](https://github.com/KaTeX/KaTeX/blob/main/LICENSE) 使用 MIT。NSH 在启用 math 时将单独按 SIL OFL 1.1 许可的 KaTeX 字体压缩数据嵌入原生宿主，完整声明位于 `LICENSES/rust/nsh-base-0.9.0/fonts/katex.LICENSE.txt` |
| 代码高亮与绘制 | Syntect 及 Oniguruma 的 COPYRIGHT、AUTHORS 或 COPYING 随相应模块提供。DXCompiler 由 NSH 打包，保留 DLL 同目录的 LLVM、MIT、MS 三份原始许可 |
| QuickJS、Rust 及系统依赖 | 按所构建宿主的 Windows 运行时依赖逐项记录版本、来源、许可和包内路径，另含 Rust 标准库的 COPYRIGHT-library.html |
| 营地品牌、字体和动态媒体 | 公开图标 PNG 192/512、浅色字标和由应用图标生成的 ICO。MiSans 由站点提供，系统字体回退。站点图片、附件、测试素材、私有美术及授权凭据留在包外 |

上游在部分 crates.io 包中省略了仓库根目录的许可。按各包的版本及 .cargo_vcs_info.json 定位 [Nugine/simd](https://github.com/Nugine/simd/blob/d74c030d9dc4f3cae02146d1f497ff62726ef09a/LICENSE)、[Taffy](https://github.com/DioxusLabs/taffy/blob/d0ab9cf7344d702d2d24774d31e5237bde989c14/LICENSE) 和 [Wuff](https://github.com/nicoburns/wuff/blob/0bb77cb3448100b8f560abf796014c8b85d75e23/LICENSE)，按上游署名保留 MIT 条款。Wuff 的 Google 源文件署名另列于 NOTICE。quickjs-jit-core、quickjs-jit-sys 和 rust-i18n-support 使用同仓同版本根包的 MIT 原文。mac 0.1.1 采用其 Cargo 声明中的 Apache-2.0 选项。QuickJS 引擎、LLRT、ring、Zstd 等嵌入的上游许可和 NOTICE 分别留存。

GPU 相关依赖中，gpu-descriptor 0.3.2、gpu-descriptor-types 0.2.0、profiling 1.0.18 采用其 Apache-2.0 选项。[spirv 0.4.0+sdk-1.4.341.0](https://github.com/gfx-rs/rspirv/blob/8afc3d0ac8e158128cd1410bb2e4b4c26ab11bb4/LICENSE) 也使用 Apache-2.0，以上均引用同包 Rust 工具链的 Apache 2.0 正文。hexf-parse 0.2.1 的 Cargo 许可为 CC0-1.0，沿用本地 constant_time_eq 0.6.2 所附的 CC0 1.0 通用原文。

## 生成与集成

在已完成 NSH Windows x64 打包的项目中，保留本次 `nsh package` 的完整输出日志和本地锁定依赖缓存。使用与宿主相同的 MSVC Rust 工具链，在创建便携 ZIP 前，从 Phoenix 项目目录运行以下命令。

```powershell
node ./verify/notices.mjs $stagedApp $packageLog
```

`$stagedApp` 指向包含 exe 和 nsh 目录的独立打包目录。`$packageLog` 是本轮宿主打包的 stdout 与 stderr 合并日志。[生成脚本](../../../phoenix/verify/notices.mjs) 以自身路径定位项目。可用第三个参数指定这一轮的 NSH Rust 工作区，默认为 `.nsh/rust-describe`。脚本按日志中 keep 的模块选择、Cargo 的 `--offline --locked` 依赖树和元数据筛出 `x86_64-pc-windows-msvc` 的普通依赖，跳过开发、构建、过程宏及其他平台专有依赖。它无需重编宿主、读取签名密钥或访问网络。

| ZIP 内位置 | 内容 |
| --- | --- |
| `NOTICE` | 来源、作者、使用范围和对应源码路径 |
| `LICENSES/phoenix.json` | 原创、移植和图标源码按 SPDX 分组，另列标准表情许可、内置数学字体、配置文件和品牌资源路径 |
| `LICENSES/rust-dependencies.json` | 目标、宿主功能、Rust 工具链版本和逐包许可索引，许可路径相对于 LICENSES |
| `LICENSES/windows-runner-Cargo.lock` | NSH 生成的宿主工作区锁文件，包含各平台的依赖解析结果 |
| `LICENSES/rust/`、`LICENSES/rust-std/` | 所选组件的许可、版权和随附声明 |
| `source/phoenix/` | 本次构建的应用源码、配置、锁文件、公开素材、静态许可、验证脚本及构建说明 |
| `source/benchmarks/windows/Counters.cs` | 若构建副本带有该文件，同步保留长期运行测试读取系统计数器所需的辅助源码 |
| `source/benchmarks/linux/Dockerfile` | Linux 回归容器的基础镜像定义，搭配 `source/phoenix/verify/Dockerfile` 与 `verify/linux.sh` |
| `source/benchmarks/prepare.mjs` | 业务基准输入生成脚本。仅使用 Node 内置模块和本地站点后端的 sharp，独立测试站点、字体、媒体与生成结果留在包外 |

使用生成后的整个独立目录重新封装便携 ZIP。NSH 先前生成的压缩包未收录新增目录。签名更新包和正式版安装器由各自的流程维护。

## Linux 回归输入

在解压目录下的 `source/` 运行。两级 Dockerfile 从标准输入传给 Docker，无需传递工作区或站点素材。宿主上的 NSH 0.9.0 Linux x86-64 SDK 目录需备好 `nsh-linux-x86_64.tar.gz` 和对应的 `.sha256` 文件。镜像提供 GTK、Xvfb、Openbox、D-Bus、GNOME Keyring、Node 和 ws。测试脚本以只读挂载读取源码和 SDK，使用本地回环服务。

```bash
docker build -t camp-phoenix-eval:rust-1.100 - < benchmarks/linux/Dockerfile
docker build -t camp-phoenix-gtk - < phoenix/verify/Dockerfile
mkdir -p ../linux-cache ../linux-results
docker run --rm -v "$PWD/phoenix:/src:ro" -v "$NSH_LINUX_SDK:/sdk:ro" \
  -v "$PWD/../linux-cache:/cache" -v "$PWD/../linux-results:/results" \
  camp-phoenix-gtk bash /src/verify/linux.sh verify/native.test.ts
```

## Windows 便携包

`windows-1797292163058/Phoenix-0.1.0-windows-x64.zip` 为本机独立构建。归档[核对结果](../../../benchmarks/archive/2026-12-14/client/delivery/pack-check.json)列出文件大小、依赖、功能和许可分类。压缩文件 31,382,634 字节，解压 785 个文件共 73,125,313 字节，主程序 43,722,240 字节。解压程序的启动、回退与真实操作见[验收记录](acceptance.md)。

- `source/phoenix/` 中的 187 份输入、说明与辅助文件和工作树逐字节一致。在新建编译目录可对照的 161 份中，唯一的额外内容来自 Cargo 生成的原生模块锁文件尾部，记录了 `[[patch.unused]]` 中的 nsh-platform-windows 0.9.0。独立的解析、凭据和媒体模块无需直接依赖窗口库。Windows 运行器的锁文件随 `LICENSES/windows-runner-Cargo.lock` 提供，链接的窗口库和补丁路径由元数据检查。
- 启用 highlight、js、math、net、shader、svg、updater、webp、websocket。315 个 Rust 运行时依赖的 596 条许可路径均有非空原文。源码清单包括 125 个 Apache-2.0、30 个 AGPL-3.0-only、1 个 MIT、1 个 MIT AND Unicode-3.0 文件。mfm-rs 只引用经过验证的公开提交，补丁、图标来源和字库声明均在独立包内。
- 检查完整解压树，未发现符号链接、私有资源目录、原始字体文件、用户配置、令牌、私钥和构建缓存。签名验证的实验公钥随应用配置提供。

## 许可收集程序验证

对照 `artifacts/phoenix/windows-1797258501354/package.log` 和 `phoenix/.nsh/rust-describe` 执行 Node 语法检查与锁定依赖收集。完整 Windows 宿主启用了 highlight、js、math、net、shader、svg、updater、webp、websocket。315 个运行时 Rust 包的 596 条许可路径引用均定位到非空原文。此次源码清单收录 69 个 Apache-2.0、23 个 AGPL-3.0-only、1 个 MIT、1 个 MIT AND Unicode-3.0 文件。

独立输出位于 `artifacts/phoenix/notices-check2/staged/`。708 个收集文件中包含构建说明、打包及验证脚本、两个 Dockerfile、数据生成脚本、标准表情目录及三份对应许可。检查未发现符号链接、用户目录绝对路径、独立字体、测试媒体或密钥文件。3 张品牌 PNG 与实际 Windows 产物逐字节相同。实测 43,675,136 字节的 Phoenix.exe 包含与 nsh-base 0.9.0 原件完全相同的 230,782 字节 KaTeX 压缩数据。另核验了已打包的 DXCompiler 三份声明。此次只复核许可和配套源码，运行回归和 ZIP 解压验收见主集成记录。

## Web 交互对照版

`windows-1797299772561/Phoenix-0.1.0-windows-x64.zip` 大小 31,565,348 字节。解压目录共 797 个文件，原生程序 43,722,240 字节。[核验记录](../../../benchmarks/archive/2026-12-14/client/web-feedback/pack-check.json)覆盖 199 个随包源码与构建文件，逐个与工作树原件比对。其中 99 个应用和构建输入又与打包时使用的工程副本比对。Windows 补丁仅在独立工程生效，保留对应源码和补丁。依赖清单为 315 个 Rust 包及 596 条非空许可引用。已检查私钥、凭据、本机绝对用户路径、测试存储、字体文件、私有素材目录和符号链接。

## 互动页面、媒体和配置文件

[依赖清单脚本](../../../phoenix/verify/notices.mjs)按 Windows 当前宿主的实际特性和 Cargo 锁文件收集运行时许可。站点互动页面通过系统 WebView2 打开。游戏内容、音效、用户文件、MiSans 和外部表情不内嵌进 Windows 便携包。

| 组件 | 来源及随包许可 |
| --- | --- |
| `qrcodegen 1.8.0` | Rust 侧编码二维码，对应项目提交 `720f62bddb7226106071d4728c292cb1df519ceb`，保留 Project Nayuki 的 [MIT 声明](../../../phoenix/LICENSES/qrcodegen-MIT.txt)。 |
| `webview2-com 0.39.1`、`webview2-com-sys 0.39.1`、`webview2-com-macros 0.8.1` | 前两项对应 `edc2caf886175ccaebe86078c9cfe1ae2a187328`，宏对应 `dffa41a8a46d3f5565eefbff2de57d38d399f158`。保留 Bill Avery 的 [MIT 声明](../../../phoenix/LICENSES/webview2-rs-MIT.txt)。 |
| `rfd 0.18.0` | 对应 `2d35d7d07ab4d021ca92e5378ae0e6ed5fbf8d01` 的系统文件选择器，从依赖包直接收录 MIT 许可。 |
| 主题与界面 | [主题数据和归属](themes.md)与从营地 Web 移植的界面按 AGPL-3.0-only 提供对应源码。每个项目文件的归属见随包的 `LICENSES/phoenix.json`。 |

页面首轮独立包的[检查结果](../../../benchmarks/archive/2026-12-14/client/pages/pack-check.json)记录 903 份文件，302 份对应源码与工作树一致，检查了 177 份构建输入。319 个运行时 Rust 依赖共引用 600 条非空许可路径。NSH 在检测到 `Sound` 时同时报告 `sound` 与 `media`。Windows 使用 `media` 编译音频。清单的 `features` 保存 NSH 选择，`cargoFeatures` 单列实际 Windows Cargo 特性。

## 当前便携包

[逐项核对结果](../../../benchmarks/archive/2026-12-14/client/pages/compact/package.json)记录 1,076 份文件，350 份对应源码和支持文件与工作树内容一致，另比对 211 份暂存构建输入。382 个 Rust 运行时依赖引用 725 条非空许可路径。注册表使用 NSH 的原生 Editor。原生音视频和声音按现有 Windows 构建配置启用。游戏与小蓝运行时由网页按需提供，私有素材、站点登录信息与签名密钥均不在 ZIP 内。
