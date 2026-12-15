// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Scroll, View } from "nsh";
import type { AppModel } from "../app/model";
import { FadeIn } from "../ui/control";
import { scrollbar } from "../ui/theme";
import { inset } from "./Reading";
import { accountScope, dataset, QuestionDialog, Status, type Section } from "./AccountSettingsControls";
import { Applications, Connections, Devices, Moderation, Notices } from "./AccountSettingsAccess";
import { DriveCleaner, DriveSettings } from "./AccountSettingsDrive";
import { Decorations, Privacy, Profile } from "./AccountSettingsProfile";
import { AccountData } from "./AccountSettingsData";
import { Webhook } from "./AccountSettingsWebhook";
import { Accounts } from "./Accounts";

const titles = {
  "/settings/profile": "个人资料",
  "/settings/avatar-decoration": "头像挂件",
  "/settings/privacy": "隐私",
  "/settings/notifications": "通知",
  "/settings/devices": "登录设备",
  "/settings/drive": "网盘",
  "/settings/drive/cleaner": "网盘整理",
  "/settings/mute-block": "隐藏和屏蔽",
  "/settings/connect": "连接服务",
  "/settings/apps": "已授权的应用",
  "/settings/webhook/new": "创建 Webhook",
  "/settings/account-data": "账户数据",
  "/settings/accounts": "账户",
  "/settings/other": "其他",
};
const editHook = /^\/settings\/webhook\/edit\/([a-zA-Z0-9_-]{1,128})$/;
export function settingsTitle(path: string): string | undefined {
  if (editHook.test(path)) return "编辑 webhook";
  return Object.hasOwn(titles, path) ? titles[path as keyof typeof titles] : undefined;
}

function Personal(p: Section & { path: string }) {
  const source = dataset(p.s, async () => {
    const data = await p.s.api.read(p.s.id);
    if (p.s.owns()) p.s.data.set(data);
  });
  const body = () => {
    switch (p.path) {
      case "/settings/profile": return <Profile s={p.s} />;
      case "/settings/avatar-decoration": return <Decorations s={p.s} />;
      case "/settings/privacy": return <Privacy s={p.s} />;
      case "/settings/notifications": return <Notices s={p.s} />;
      case "/settings/drive": return <DriveSettings s={p.s} />;
      case "/settings/mute-block": return <Moderation s={p.s} />;
    }
    return null;
  };
  return <View style={{ gap: 16 }}>
    <Status source={source} />
    <If when={!!p.s.data()}>{body()}</If>
  </View>;
}

export function AccountSettings(p: { app: AppModel; path: string }) {
  if (!settingsTitle(p.path) || !p.app.account()) return null;
  const s = accountScope(p.app, p.path);
  const page = () => {
    const hook = editHook.exec(p.path);
    if (hook) return <Webhook s={s} id={hook[1]} />;
    switch (p.path) {
      case "/settings/devices": return <Devices s={s} />;
      case "/settings/drive/cleaner": return <DriveCleaner s={s} />;
      case "/settings/connect": return <Connections s={s} />;
      case "/settings/apps": return <Applications s={s} />;
      case "/settings/webhook/new": return <Webhook s={s} />;
      case "/settings/account-data": return <AccountData s={s} />;
      case "/settings/accounts": return <Accounts app={p.app} />;
      case "/settings/other": return <AccountData s={s} other />;
      default: return <Personal s={s} path={p.path} />;
    }
  };
  return <Scroll testID="account-settings" style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()}
    contentStyle={{ paddingHorizontal: inset(), paddingVertical: 20 }}>
    <FadeIn style={{ gap: 16 }}>{page()}</FadeIn>
    <QuestionDialog s={s} />
  </Scroll>;
}
