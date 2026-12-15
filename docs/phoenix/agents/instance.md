# 实例、邀请与角色

Phoenix 的 `src/features/Instance.tsx` 导出 `instanceTitle(path)` 和 `Instance({ app, path })`，由现有中栏和 PageHeader 挂载。客户端从 `src/camp/instance.ts` 注入 `createInstance(call)`，沿用当前用户的 API 连接。对照 Web 的 about、about-camp、about-misskey、ads、contact、invite、role 页面和简体中文词条。

- `/about`、`/about#overview` 从详细 meta 和 stats 读取站点横幅、管理联系人、规则、条款、源代码和统计。联系页 `/contact` 默认收起设备信息，仅用户展开后可见，不自动发送。
- `/about#emojis` 使用实例表情和分类，支持短码、名称、别名搜索、详情及复制。管理入口按账号权限显示，前往 `/custom-emojis-manager`。
- `/about#charts` 从用户、帖子、活跃用户、网盘及留存端点取数。按小时或天请求至多 500 点，切换图例和时间范围，原生 Canvas 展示折线、面积、热图及留存。留存图共享查询。范围为本站数据，未扩展联邦功能。
- `/about-camp`、`/about-camp/misskey`、`/about-misskey` 复用营地站点资料、作者、赞助者及许可链接。图片通过远端地址加载。点击 Misskey 图标时先计算 32 个表情的碰撞轨迹，再用同一条原生动画时钟播放 3 秒。减少动态效果时使用静止位置。宝箱仅在点击时上报 `foundTreasure`，分享保留已有草稿并追加 MFM，由用户决定发送。
- `/ads` 通过账号注册表 `client/base.mutedAds` 保存减少展示的广告 ID，保留历史选择。`/invite` 结合注册状态及邀请权限，读取周期额度、有效期和使用情况，允许复制有效邀请码、显式创建及删除未用码。
- `/roles/:id` 仅展示公开可探索角色。成员复用 `app.discovery().page` 的 30 人关系分页，角色时间线使用 `roleNotes(roleId, untilId?, sinceId?)` 每页 15 条，按创建时间降序，复用 NoteCard、日期分隔、`watchFeed("role", id, receive)` 与 `watchNotes`，最多保留 120 条和 40 条待更新项。

## 验证

主 Agent 运行 `src/features/Instance.test.ts`，`artifacts/phoenix/logs/pages-instance.log` 记录 NSH 无界面 9/9 通过，耗时 16.7 秒。覆盖实际菜单、页面、图表小时及天切换、表情详情、联系页、草稿、宝箱、邀请权限和角色成员转时间线。API 用本地 fixture，未向真实账号提交写操作。该轮后新增供 Deck 使用的角色 sinceId 参数和降序处理。

图表使用 NSH Canvas，Misskey 彩蛋使用碰撞轨迹和默认表情。Web Matter.js 鼠标拖动、个性化表情调色板和 Chart.js 像素级对照仍有差异。
