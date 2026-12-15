# GTK 选区和表格注音

2026-12-15，GTK 4.14.5、Xvfb、1440 × 900，独立用户和仅回环网络。运行入口为 [selection-linux.ps1](../../../../../phoenix/verify/selection-linux.ps1)，输入是[三条本地测试帖子](../../../../../phoenix/verify/selection-linux/posts.mjs)。X11 使用真实鼠标拖选和 Ctrl+C。每次按键前后都读取 `CLIPBOARD` 的 `UTF8_STRING`。辅助功能树取自 Phoenix 进程的 GTK AT-SPI 接口。

| 项目 | [原发行包](before.json) | [同宿主更新 TSX](tsx.json) |
| --- | --- | --- |
| 本机隔离运行编号 | 1797274616654 | 1797274914232 |
| GTK 辅助功能节点 | 153 | 149 |
| 注音格 Name | U+FFFC | 東京（とうきょう） |
| 注音格直接子项 | 1 个 label，名称为 U+FFFC | 0 |
| 表格实际复制 | `日期\t地点\n今天\t東京` | `日期\t地点\n今天\t東京` |
| 正文注音、表格、时间的高亮变化像素 | 2244、1707、2483 | 2244、1707、2483 |

原发行包来自 `linux-client-1797268860411`。第二组只在临时归档中替换 `nsh/bundle.nshc`，使用同一 Linux 可执行文件和资源，完整构建 `linux-client-1797275070018` 解压后再次执行，见[发行包复验](release.json)。`run-1797275427656` 的 149 个节点、表格名称、剪贴板三项与高亮像素计数均与第二组一致。[MFM 报告](../../../../../docs/phoenix/agents/mfm.md)记录 TSX 构建和作用域。数据仅保留指定测试文案、角色、计数和剪贴板内容，无用户名、进程标识、会话地址、窗口截图或用户配置。

[断言脚本](../../../../../phoenix/verify/selection-linux/check.mjs)逐字比对三份剪贴板内容，检查每次按键前的值、至少 80 个选区变化像素、两行两列表格、表头名称、注音格名称和重复子节点。表格中的 `\t` 与 `\n` 对应真实制表符与换行。用桌面仓根目录执行以下回放。

```powershell
node phoenix/verify/selection-linux/check.mjs benchmarks/archive/2026-12-14/client/selection/tsx.json
```

将输入文件改为 `before.json` 时，可复现注音格名称断言失败。原包与更新后的 TSX 均通过复制断言。此处验证 GTK 提供给辅助技术的结构，未测读屏器的实际播报。

## 混合段落和独立滚动的游客时间线

第四帖包含嵌套动画、日文注音、自定义表情、Unicode 表情、提及和文字链接。[段落标签验证](paragraph-tsx.json)覆盖同一宿主替换 TSX 的情况。[完整 GTK 发行包](paragraph-release-1797293996926.json)使用 `linux-client-1797293996926`，未替换应用包。游客时间线的视口固定为 350 点，驱动在列表内向下滚动三格后按 GTK 给出的段落坐标拖选。实测正文从 y=916 移至 y=828，拖动位于 y=844。四次 Ctrl+C 逐字匹配，混合帖有 3,884 个高亮变化像素。共读取 190 个 AT-SPI 节点，四张卡片的子树中没有 U+FFFC。

```powershell
node phoenix/verify/selection-linux/check.mjs benchmarks/archive/2026-12-14/client/selection/paragraph-release-1797293996926.json
```
