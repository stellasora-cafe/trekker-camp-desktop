// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Scroll, View } from "nsh";
import type { AppModel } from "../app/model";
import { canAdminister } from "../camp/administration";
import { Empty, FadeIn, MenuAction, type IconName } from "../ui/control";
import { scrollbar } from "../ui/theme";
import { accountScope, dataset, Group, QuestionDialog } from "./AccountSettingsControls";
import type { AdminScope, Panel } from "./AdministrationControls";
import { FileDetails, Files, PersonDetails, Users } from "./AdministrationUsers";
import { Bulletins, Reports } from "./AdministrationReports";
import { Decorations, Emojis } from "./AdministrationAssets";
import { Devices } from "./AccountSettingsAccess";
import { Invites, Lookup, Role, RoleList } from "./AdministrationStaff";
import { Database, ModerationLog } from "./AdministrationLog";
import { RoleEditor } from "./AdministrationRoleEditor";
import { JobQueue } from "./AdministrationQueue";
import { ServerSettings } from "./AdministrationSettings";
import { ReportRecipients, SystemWebhooks } from "./AdministrationWebhooks";
import { serverPages } from "./AdministrationFields";
import { Ads } from "./AdministrationAds";
import { inset } from "./Reading";
import { Dashboard, overviewInset } from "./AdministrationOverview";

export { canAdminister } from "../camp/administration";

const menu: [string, string, IconName][] = [
  ["overview", "管理面板", "dashboard"], ["users", "魔王", "users"], ["invites", "邀请", "user-plus"],
  ["roles", "角色", "badges"], ["emojis", "自定义表情符号", "icons"], ["emojis2", "自定义表情符号(beta)", "icons"],
  ["avatar-decorations", "头像挂件", "sparkles"], ["job-queue", "作业队列", "clock-play"], ["files", "文件", "cloud"],
  ["announcements", "公告", "speakerphone"], ["ads", "广告", "ad"], ["abuses", "举报", "exclamation-circle"],
  ["modlog", "管理日志", "list-search"],
];

const itemRoute = /^\/admin\/(user|file)\/([a-zA-Z0-9_-]{1,128})$/;
const roleEdit = /^\/admin\/roles\/([a-zA-Z0-9_-]{1,128})\/edit$/;
const roleRoute = /^\/admin\/roles\/(?!new$)([a-zA-Z0-9_-]{1,128})$/;
export function administrationTitle(path: string): string | undefined {
  if (path === "/admin") return "控制面板";
  if (Object.hasOwn(serverPages, path)) return serverPages[path].title;
  if (path === "/admin/overview") return "管理面板";
  if (path === "/admin/users") return "魔王";
  if (path === "/admin/files") return "文件";
  if (path === "/admin/abuses") return "举报";
  if (path === "/admin/announcements") return "公告";
  if (path === "/admin/roles") return "角色";
  if (path === "/admin/roles/new") return "创建角色";
  if (roleEdit.test(path)) return "编辑角色";
  if (path === "/admin/system-webhook") return "SystemWebhook";
  if (path === "/admin/abuse-report-notification-recipient") return "通知设置";
  if (path === "/admin/job-queue") return "作业队列";
  if (roleRoute.test(path)) return "角色";
  if (path === "/admin/invites") return "邀请";
  if (path === "/admin/modlog") return "管理日志";
  if (path === "/admin/database") return "数据库";
  if (path === "/admin/ads") return "广告";
  if (path === "/admin/devices") return "登录设备";
  if (path === "/admin/emojis" || path === "/admin/emojis2" || path === "/custom-emojis-manager") return "自定义表情符号";
  if (path === "/admin/avatar-decorations" || path === "/avatar-decorations") return "头像挂件";
  const item = itemRoute.exec(path);
  if (item) return item[1] === "file" ? "文件" : "魔王";
  return undefined;
}

function Index(p: Panel) {
  const s = p.s;
  const unresolved = dataset(s, s.admin.unresolved);
  function invite() {
    void s.change(s.admin.invite, rows => { if (s.current() && rows[0]?.code) s.app.inform(rows[0].code); });
  }
  return <View style={{ gap: 12 }}>
    <Group label="快捷操作">
      <Lookup s={s} />
      <If when={!s.app.site().registrationOpen}>
        <MenuAction icon="user-plus" label="生成邀请码" testID="admin-invite" disabled={s.busy()} onPress={invite} />
      </If>
    </Group>
    <Group label="管理">
      <View>
        <Each of={menu.filter(entry => canAdminister(s.app.account(), "/admin/" + entry[0]))} key={entry => entry[0]}>{entry =>
          <MenuAction icon={entry()[2]} label={entry()[1]} testID={"admin-" + entry()[0]}
            hint={entry()[0] === "abuses" && unresolved.value() ? "未解决" : undefined}
            onPress={() => s.app.openPage("/admin/" + entry()[0])} />
        }</Each>
      </View>
    </Group>
    <Group label="设置">
      <If when={s.app.account()?.isAdmin}>
        <MenuAction icon="settings" label="常规设置" testID="admin-settings" onPress={() => s.app.openPage("/admin/settings")} />
        <MenuAction icon="paint" label="品牌" testID="admin-branding" onPress={() => s.app.openPage("/admin/branding")} />
        <MenuAction icon="shield" label="管理" testID="admin-moderation" onPress={() => s.app.openPage("/admin/moderation")} />
        <MenuAction icon="device-mobile" label="短信验证码" testID="admin-verification-settings" onPress={() => s.app.openPage("/admin/verification-settings")} />
        <MenuAction icon="mail" label="邮件服务器" testID="admin-email-settings" onPress={() => s.app.openPage("/admin/email-settings")} />
        <MenuAction icon="cloud" label="对象存储" testID="admin-object-storage" onPress={() => s.app.openPage("/admin/object-storage")} />
        <MenuAction icon="lock" label="安全" testID="admin-security" onPress={() => s.app.openPage("/admin/security")} />
        <MenuAction icon="link" label="外部服务" testID="admin-external-services" onPress={() => s.app.openPage("/admin/external-services")} />
      </If>
      <MenuAction icon="webhook" label="Webhook" testID="admin-system-webhook" onPress={() => s.app.openPage("/admin/system-webhook")} />
      <If when={s.app.account()?.isAdmin}>
        <MenuAction icon="bolt" label="性能" testID="admin-performance" onPress={() => s.app.openPage("/admin/performance")} />
      </If>
    </Group>
    <If when={s.app.account()?.isAdmin}>
      <Group label="关于">
        <MenuAction icon="database" label="数据库" testID="admin-database" onPress={() => s.app.openPage("/admin/database")} />
      </Group>
    </If>
  </View>;
}

function Content(p: { app: AppModel; path: string }) {
  const base = accountScope(p.app, p.path);
  const s: AdminScope = { ...base, admin: p.app.administration(), web(path = p.path) {
    if (base.current()) p.app.openExternal(p.app.origin() + path);
  } };
  if (Object.hasOwn(serverPages, p.path)) return <ServerSettings s={s} path={p.path} />;
  const edit = roleEdit.exec(p.path);
  if (edit || p.path === "/admin/roles/new") return <RoleEditor s={s} roleId={edit?.[1]} />;
  function page() {
    const item = itemRoute.exec(p.path);
    if (item) return item[1] === "file" ? <FileDetails s={s} id={item[2]} /> : <PersonDetails s={s} id={item[2]} />;
    const role = roleRoute.exec(p.path);
    if (role) return <Role s={s} id={role[1]} />;
    switch (p.path) {
      case "/admin": return <Index s={s} />;
      case "/admin/overview": return <Dashboard s={s} />;
      case "/admin/system-webhook": return <SystemWebhooks s={s} />;
      case "/admin/abuse-report-notification-recipient": return <ReportRecipients s={s} />;
      case "/admin/job-queue": return <JobQueue s={s} />;
      case "/admin/users": return <Users s={s} />;
      case "/admin/files": return <Files s={s} />;
      case "/admin/abuses": return <Reports s={s} />;
      case "/admin/announcements": return <Bulletins s={s} />;
      case "/admin/devices": return <Devices s={s} />;
      case "/admin/roles": return <RoleList s={s} />;
      case "/admin/invites": return <Invites s={s} />;
      case "/admin/modlog": return <ModerationLog s={s} />;
      case "/admin/database": return <Database s={s} />;
      case "/admin/ads": return <Ads s={s} />;
      case "/admin/emojis2": return <Emojis s={s} beta />;
      case "/admin/emojis": case "/custom-emojis-manager": return <Emojis s={s} />;
      case "/admin/avatar-decorations": case "/avatar-decorations": return <Decorations s={s} />;
      default: return null;
    }
  }
  return <Scroll testID="administration" style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()}
    contentStyle={{ paddingHorizontal: p.path === "/admin/overview" || p.path === "/admin/job-queue" ? overviewInset() : inset(), paddingVertical: 20 }}>
    <FadeIn style={{ gap: 16 }}>{page()}</FadeIn>
    <QuestionDialog s={s} />
  </Scroll>;
}

export function Administration(p: { app: AppModel; path: string }) {
  return <If when={canAdminister(p.app.account(), p.path) && !!administrationTitle(p.path)}
    else={<Empty icon="search" label="未找到" />}>
    <Content app={p.app} path={p.path} />
  </If>;
}
