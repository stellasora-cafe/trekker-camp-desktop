# 旅人营地 Phoenix 实施计划

[启动长程任务](WORKFLOW.md) · [进度与下一步](STATUS.md) · [桌面仓指南](../../AGENTS.md)

[已采纳的架构决策](ADR-0001.md) · [接口与接力](agents/integration.md)

## 首次可用标准

旅人能否用一个从零编写的 Windows 原生客户端，在营地完成日常阅读和互动，同时保住中文输入体验、阅读位置、草稿和账号安全？

**首个可用版本**交付可解压运行的 Windows x64 ZIP。验收时从干净目录启动，用本地测试账号授权，阅读时间线，进入帖子，回应、回复并发一条带图片的帖子。用第二个测试账号触发通知。断网后继续编辑，恢复连接并重启，检查会话和草稿。最后从另一设备撤销本次会话，确认客户端回到欢迎页。

## 实现边界

- 使用桌面仓的 `旅人营地Phoenix` 分支。新应用的入口、测试、依赖与构建都在 `phoenix/`。从这个目录单独取出源码也能构建。旧目录保留供正式版维护，不复用原 Go、MyGo、WebView 桥接、安装器及更新脚本。对照营地 Web 逐项翻译视觉和动效，衍生组件保留原许可。
- 各平台共享 NSH 自绘组件库与动效参数，保留输入法与无障碍。用相同主题、窗口和内容逐项比对 Web 与 Windows 原生界面，分别记录其他平台的测试范围。
- 图片和字体跟随 `clientResourcesUpdated` 实时刷新。界面代码与随包资源通过签名的 `.nshpkg` 独立交付，下载后安全重载，保留会话和草稿。用隔离的签名与分发链测试中断、校验失败和启动回滚。
- 采用 [Native Shell 0.9.0](https://github.com/longbridge/nsh/releases/tag/v0.9.0) 的 TSX 模板。用 `nsh` 的信号、原生元素、`nsh/base` 和 [`nsh/desktop`](https://nsh.dev/modules/nsh-desktop/) 构建窗口。核心页面由原生组件绘制。游戏等依赖浏览器的交互沿用营地原页面，按 [ADR 0002](ADR-0002.md) 选择同站嵌入或浏览器。
- 服务端提供现有协议。逐页核对营地 Web 组件、事件与样式，使用 Phoenix 的共享 TSX 组件和数据层实现。开发联调使用本机营地和测试账号，默认来源 `http://localhost:3000`。保留服务端源码、配置、数据库和其他任务的服务状态。
- 使用独立应用标识 `cafe.stellasora.camp.phoenix`、显示名「旅人营地 Phoenix」和独立的数据、凭据、单实例及通知标识。禁止读取或迁移正式版账号、浏览器数据、草稿和缓存。实验包不连接正式更新源，不注册正式版协议，不申请管理员权限。
- 原创新源文件标注 `SPDX-License-Identifier: Apache-2.0`。保留框架及依赖许可，遵守[素材边界](../../LICENSING.md)。首版以简体中文为源，系统字体可用，私有美术和凭据不进入源码、测试样本或安装包。

## 旅人看到的界面

1. **欢迎页**显示当前站点、浏览器授权按钮、等待状态与取消入口。授权被拒绝、过期或浏览器启动失败时给出对应的重新操作入口。掉线与会话失效分开处理。
2. **阅读页**左侧放首页、本地、通知、发帖与当前账号。中间为连续的原生帖子列表，正文、作者、回应和媒体优先。宽窗口右侧打开详情或编辑器，窄窗口进入独立页面，返回恢复选中的帖子与滚动位置。新帖到达时保留当前阅读位置，点击新帖提示再回到顶部。
3. **发帖与回复**明确展示回复对象、可见范围、内容预警及附件状态。支持中文输入法、粘贴、撤销、键盘操作。Enter 换行，Ctrl+Enter 发送，选词确认不得误发。发送前保留草稿，结果未知时先核对，避免重复发帖。
4. **桌面体验**遵循系统深浅色、文本缩放、键盘焦点和减少动画偏好。测试 900×640 和 1440×900 两档窗口，覆盖 100% 与 150% 缩放。重要错误在原位置给出可执行操作。没有实现的功能不展示空按钮。

## 模块与数据流

| 路径（相对 `phoenix/`） | 主要职责 |
| --- | --- |
| `App.tsx`、`src/app/`、`nsh.json` | 根窗口、导航、生命周期、依赖组装、应用身份与最小能力声明 |
| `src/ui/`、`locales/` | 主题、中文文案、焦点、通用组件和窄窗布局 |
| `src/camp/` | 业务模型、协议、授权、HTTP、实时订阅以及错误归类。会话令牌只留在会话和传输实现内部 |
| `src/features/` | 时间线、详情、发帖、回应、通知及各自的视图状态。通过明确的业务操作请求数据 |
| `src/platform/`、`ext/` | 系统浏览器、托盘、通知、凭据、草稿。对框架缺少的能力按需加入[本地 Rust 模块](https://nsh.dev/docs/nshm/) |
| `tests/` | 独立编写的模拟响应、跨模块场景和 Windows 验收。单元测试跟随所属模块 |

HTTP 分页、实时事件和发帖回执进入同一份按 ID 索引的帖子状态。列表保留有序 ID 与独立的翻页游标。切换账号时终止旧请求、订阅和计时器，丢弃迟到的响应。UI 通过信号读取状态，用 [List](https://nsh.dev/docs/lists/) 按稳定 ID 复用可见行，图片加载完成后保持阅读锚点。

## 已核对的本站协议

依据服务端 [bbc556f4e0 的会话约定](https://github.com/stellasora-cafe/trekker-camp/blob/bbc556f4e0a4166ea59aca265768cb15649660ef/AUTH.zh-CN.md)、[会话端到端测试](https://github.com/stellasora-cafe/trekker-camp/blob/bbc556f4e0a4166ea59aca265768cb15649660ef/packages/backend/test/e2e/client-sessions.ts)及[接口定义](https://github.com/stellasora-cafe/trekker-camp/tree/bbc556f4e0a4166ea59aca265768cb15649660ef/packages/backend/src/server/api/endpoints)。联调前核对实际运行版本。下表的业务接口都相对 `/api/client/`。

| 环节 | 实现与验收要点 |
| --- | --- |
| 版本 | HTTP 与 `/client-streaming` 一起发送 `X-Camp-Client: desktop-v1`、`X-Camp-Desktop-Version` 和 `X-Camp-Host-Api: 2`。版本取 Phoenix 自身有效 SemVer，首版拟定 `0.1.0`，当前[最低版本](https://github.com/stellasora-cafe/trekker-camp/blob/bbc556f4e0a4166ea59aca265768cb15649660ef/packages/backend/src/server/desktop-compatibility.ts)为 `0.1.0`。收到 426 进入版本不兼容提示，停止重连与提交，保留草稿。 |
| 握手 | 首次启动用两项版本头请求 `GET /_desktop/frontend/manifest.json`，仅读兼容信息。区分前端归档缺失的 `DESKTOP_FRONTEND_UNAVAILABLE`、普通断网和维护跳转 `/__camp-maintenance/v1.html`。前端归档缺失时单独核验原生 API 可用性。 |
| 登录 | POST `client-auth/start`，校验返回的 `authorizeUrl` 与站点同源且路径匹配 `/client-auth/{requestId}`，通过 `openUrl` 打开。用 `requestId` 与仅存内存的 `secret` 串行轮询 `client-auth/check`，遵守 `expiresAt` 和限流。处理 pending、approved、denied、expired 和用户取消。approved 仅可领取一次，用 `i` 字段作为设备 Bearer 凭据，再调用 `i` 核对账号。 |
| 退出 | `i/client-sessions` 查 `isCurrent`，`i/revoke-client-session` 只撤销当前设备。离线退出清理本机身份并提示远端状态。已确认失效的 401、`clientSessionRevoked` 或关闭码 4001 终止订阅，清除凭据与通知，隔离账号数据。普通网络错误保留会话。 |
| 阅读与互动 | `notes/timeline`、`notes/local-timeline` 用 `untilId` 翻旧页、`sinceId` 补漏，处理本地时间线无权限。详情使用 `notes/show` 与 `notes/replies`。回应通过 `notes/reactions/create` 和 `notes/reactions/delete`，失败恢复原状态。 |
| 发帖 | `drive/files/create` 以 multipart 上传，成功后把 `fileIds` 传给 `notes/create`。回复携带 `replyId`，遵守原帖的可见范围。收到 `createdNote` 再确认成功。上传中断、429、断线或未知提交结果时保留内容，禁止自动重放写请求。 |
| 实时与通知 | 使用 NSH 原生 [`websocket.connect` 的 headers](https://nsh.dev/modules/standard-modules/) 发送版本头和同源 `Authorization: Bearer`，令牌不进入 URL。订阅 `main` 与当前 `homeTimeline` 或 `localTimeline`。断线退避，恢复后补取去重。后台读 [`i/notifications`](https://github.com/stellasora-cafe/trekker-camp/blob/bbc556f4e0a4166ea59aca265768cb15649660ef/packages/backend/src/server/api/endpoints/i/notifications.ts) 必传 `markAsRead: false`，用户明确操作后再标记已读。 |

只对受信任的本站业务请求附加凭据。拒绝带凭据跨站跳转，媒体和外链单独处理。对未知 MFM 语法保留可读文本，禁止执行来自帖子的代码。预警内容、敏感图片和隐藏帖在用户展开或获得权限前保持遮挡。

## 实施顺序与验收

| 阶段 | 依赖 | 可交付结果及通过条件 |
| --- | --- | --- |
| M0 原生骨架 | 无 | 创建独立 TSX 工程，替换示例内容。Windows 真窗口能打开、缩放、退出。中文输入和原生列表可操作，完成首次 ZIP 冒烟。记录工具链与临时数据位置。 |
| M1 首次阅读 | M0 | 浏览器授权 → 设备会话 → `i` → 首页首屏 → 退出。用本地真实服务走通一次，再覆盖取消、拒绝、过期、426 和断网重试。尽早发现协议问题。 |
| M2 阅读与回应 | M1 | 首页和本地时间线、详情、回复列表、回应与撤回。覆盖头像、图片、纯文本、常用 MFM 的链接、提及、表情与引用。翻三页、往返详情、插入新帖后无跳动或重复，失效资源可读。 |
| M3 编辑与发布 | M1、M2 的帖子模型 | 新帖、回复、图片上传与取消、草稿恢复。中文选词零误发，连按发送只提交一次，离线及超时保留草稿。真服务回读校验正文、附件、可见性与回复对象。 |
| M4 实时与通知 | M1、M2 的合并逻辑 | 两个本地账号交互。收到新帖与通知，断开重连后补齐，重复事件只展示一次，后台读取保持未读。撤销当前设备后拒绝旧连接数据。 |
| M5 系统集成 | M0 可预研，M1 后接入，联验需 M3、M4 | 托盘收起、再次唤回、退出、可选系统通知和点击定位。用 Windows 凭据管理器或当前用户的 DPAPI 保护持久会话，偏好和草稿按站点、账号、数据目录隔离。重启恢复、授权失效、账号切换和存储失败均实测。 |
| M6 独立体验包 | M0–M5 | 从独立源码构建 ZIP，在干净目录解压后运行，关闭开发服务器仍能启动。按首段用例验收，交付构建步骤、验证报告、关键截图、实测资源占用及未完成项。 |

系统凭据能力未就绪时**仅保留内存会话**，界面清楚提示重启需重新授权。NSH 普通 [Storage](https://nsh.dev/modules/nsh/) 用于非敏感偏好，不写入设备令牌或授权密钥。此时可继续其他阶段并提供预览包，M5 的持久会话和 M6 的完整验收仍需补齐。

## 后续决策

首轮完成 Windows 独立体验包和三平台回归。MFM 全链路、资源预算、8 小时持续运行、累计浏览 10,000 条和 100 次页面切换属于当前验收。搜索与个人主页、关注关系、频道、Deck、加密心链、星塔工具箱、多语言、正式安装与签名更新分别评估。保留原有产品语义与安全要求，尤其是心链的加密和设备边界。正式版切换、数据迁移和发布另行授权。
