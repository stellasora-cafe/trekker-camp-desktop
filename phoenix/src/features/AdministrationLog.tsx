// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { signal, Text, View } from "nsh";
import { Avatar } from "../ui/Avatar";
import { colors, row, type } from "../ui/theme";
import { absoluteTime } from "../ui/time";
import { Choice, dataset, Entry, Group, Status } from "./AccountSettingsControls";
import { handle, PageControls, pages, type Panel } from "./AdministrationControls";

// The same action names as locales/zh-CN.yml, _moderationLogTypes.
const actions: Record<string, string> = {
  "clearQueue": "清除队列",
  "promoteQueue": "重新执行队列中的任务",
  "createRole": "创建角色",
  "deleteRole": "删除角色",
  "updateRole": "更新角色",
  "assignRole": "分配角色",
  "unassignRole": "取消分配角色",
  "suspend": "冻结",
  "unsuspend": "解除冻结",
  "addCustomEmoji": "添加自定义表情符号",
  "updateCustomEmoji": "更新自定义表情符号",
  "deleteCustomEmoji": "删除自定义表情符号",
  "updateServerSettings": "更新服务器设置",
  "updateUserNote": "更新管理笔记",
  "deleteDriveFile": "删除文件",
  "deleteNote": "删除帖子",
  "createGlobalAnnouncement": "创建全体通知",
  "createUserAnnouncement": "创建用户通知",
  "updateGlobalAnnouncement": "更新全体通知",
  "updateUserAnnouncement": "更新用户通知",
  "deleteGlobalAnnouncement": "删除全体通知",
  "deleteUserAnnouncement": "删除用户通知",
  "resetPassword": "重置密码",
  "suspendRemoteInstance": "停止远程服务器",
  "unsuspendRemoteInstance": "恢复远程服务器",
  "updateRemoteInstanceNote": "更新远程服务器的管理笔记",
  "markSensitiveDriveFile": "标记为敏感内容",
  "unmarkSensitiveDriveFile": "取消标记为敏感内容",
  "resolveAbuseReport": "处理举报",
  "forwardAbuseReport": "转发举报",
  "updateAbuseReportNote": "更新举报用管理笔记",
  "createInvitation": "生成邀请码",
  "createAd": "创建了广告",
  "deleteAd": "删除了广告",
  "updateAd": "更新了广告",
  "createAvatarDecoration": "新建头像挂件",
  "updateAvatarDecoration": "更新头像挂件",
  "deleteAvatarDecoration": "删除头像挂件",
  "unsetMfa": "解除用户的双重认证",
  "unsetUserAvatar": "清除用户头像",
  "unsetUserBanner": "清除用户横幅",
  "createSystemWebhook": "新建了 SystemWebhook",
  "updateSystemWebhook": "更新了 SystemWebhook",
  "deleteSystemWebhook": "删除了 SystemWebhook",
  "createAbuseReportNotificationRecipient": "新建了举报通知",
  "updateAbuseReportNotificationRecipient": "更新了举报通知",
  "deleteAbuseReportNotificationRecipient": "删除了举报通知",
  "deleteAccount": "删除帐户",
  "deletePage": "删除页面",
  "deleteFlash": "删除 Play",
  "deleteGalleryPost": "删除相册内容",
  "deleteChatRoom": "删除群聊",
  "updateProxyAccountDescription": "更新代理账户的简介"
};

export function ModerationLog(p: Panel) {
  const action = signal("");
  const moderator = signal("");
  const search = signal("");
  const list = pages(p.s, cursor => p.s.admin.logs(action(), moderator().trim(), search().trim(), cursor), 20);
  return <View style={{ gap: 10 }}>
    <Group>
      <Entry id="logs-query" label="搜索" value={search()} set={v => { search.set(v); list.search(); }} placeholder="搜索" />
      <Choice id="logs-type" label="类型" options={{ "": "全部", ...actions }} value={action()} search
        change={v => { action.set(v); list.reset(); }} />
      <Text style={type()}>监察员 (ID)</Text>
      <Entry id="logs-user" label="监察员 (ID)" value={moderator()} set={v => { moderator.set(v); list.search(); }} />
    </Group>
    <Each of={list.rows()} key={log => log.id}>{log =>
      <View style={[row, { gap: 10, paddingVertical: 6 }]} testID={"admin-log-" + log().id}>
        <Avatar user={log().user} size={26} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={type(14, colors().title, 700)}>{actions[log().type] ?? log().type}</Text>
          <Text style={type(13)}>{handle(log().user)}</Text>
          <Text style={type(12, colors().navText)}>{absoluteTime(log().createdAt)}</Text>
        </View>
      </View>
    }</Each>
    <PageControls id="logs" list={list} />
  </View>;
}

export function bytes(value?: number) {
  if (value == null) return "?";
  if (!value) return "0";
  const unit = Math.floor(Math.log(value) / Math.log(1024));
  return (value / Math.pow(1024, unit)).toFixed(0) + ["B", "KB", "MB", "GB", "TB", "PB", "EB"][unit];
}

export function Database(p: Panel) {
  const stats = dataset(p.s, p.s.admin.tables);
  return <Group>
    <Status source={stats} />
    <Each of={stats.value() ?? []} key={table => table[0]}>{table =>
      <View style={[row, { gap: 12, flexWrap: "wrap" }]} testID={"table-" + table()[0]}>
        <Text style={[type(13, colors().title, 600), { flex: 1 }]}>{table()[0]}</Text>
        <Text style={type(13)}>{bytes(table()[1].size) + " (" + table()[1].count.toLocaleString() + " recs)"}</Text>
      </View>
    }</Each>
  </Group>;
}
