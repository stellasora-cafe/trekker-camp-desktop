// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Scroll, signal, Text, View, windowSize, type JSX } from "nsh";
import { blurEffect } from "../ui/preferences";
import { Dialog, Input } from "nsh/base";
import { navigationKeys, navItem, type NavigationKey } from "../app/interface";
import type { AppModel } from "../app/model";
import { Button, MenuAction, type IconName } from "../ui/control";
import { Popup } from "../ui/Popup";
import { center, colors, row, scrollbar, sheet, type } from "../ui/theme";

export function lookupTarget(raw: string) {
  const input = raw.trim();
  if (input.length <= 1) return;
  if (input.startsWith("@") && !input.includes(" ")) return "/" + input;
  if (input.startsWith("#")) return "/tags/" + encodeURIComponent(input.slice(1));
}

export function Lookup(p: { app: AppModel; close(): void }) {
  const value = signal("");
  const composing = signal(false);
  function submit() {
    if (composing()) return;
    const path = lookupTarget(value());
    p.close();
    if (path) p.app.openPage(path);
  }
  return (
    <Dialog role="dialog" testID="lookup" accessibilityLabel="查找其他魔王" animation="fade" onCancel={p.close}
      backdropStyle={{ backgroundColor: colors().modal, backdropFilter: blurEffect(4) }}
      style={{ ...sheet(), width: 370, maxWidth: "90%", padding: 32, gap: 20 }}>
      <Text style={[type(16, colors().title, 700), { textAlign: "center" }]}>查找其他魔王</Text>
      <Input autoFocus testID="lookup-text" accessibilityLabel="查找其他魔王" value={value()}
        onChange={e => value.set(e.value)} onCompositionChange={e => composing.set(e.composing)}
        onSubmit={submit} style={{ height: 42, backgroundColor: colors().button, borderRadius: 6 }} />
      <View style={[row, center, { gap: 8 }]}>
        <Button round primary label="OK" testID="lookup-submit" onPress={submit} style={{ minWidth: 92 }} />
        <Button round label="取消" testID="lookup-cancel" onPress={p.close} style={{ minWidth: 92 }} />
      </View>
    </Dialog>
  );
}

export const allowed = (app: AppModel, key: NavigationKey) =>
  key !== "chat" || app.account()?.policies?.chatAvailability !== "unavailable";
export function navigate(app: AppModel, key: NavigationKey, lookup: () => void) {
  if (key === "lookup") return lookup();
  if (key === "profile") return app.openPage("/@" + app.account()!.username);
  if (key === "reload" || key === "cacheClear") return app.reload(key === "cacheClear");
  const path = navItem(key).path;
  if (path) app.openPage(path);
}

type Section = "more" | "ui" | "about" | "tools";
export function hasMenu(key: NavigationKey): key is Exclude<Section, "more"> {
  return key === "ui" || key === "about" || key === "tools";
}

function Rule() {
  return <View style={{ height: 1, backgroundColor: colors().divider, marginVertical: 4 }} />;
}

function Items(p: { app: AppModel; page: Section; close(): void; lookup(): void }) {
  const app = p.app;
  const account = () => app.account()!;
  const page = signal<Section>(p.page);
  const open = (to: string) => { p.close(); app.openPage(to); };
  function link(icon: IconName, label: string, path: string, testID?: string) {
    return <MenuAction icon={icon} label={label} testID={testID} onPress={() => open(path)} />;
  }
  function changeMode(ui: "default" | "deck") {
    p.close();
    if (ui !== app.ui().ui) {
      app.setUi({ ui });
      app.showTimeline(app.timeline());
    }
  }
  return (
    <Scroll smoothWheel scrollbar={scrollbar()} style={{ maxHeight: windowSize().height - 48 }}>
      <If when={page() === "more"}>
        <Each of={navigationKeys.filter(key => !app.ui().menu.includes(key) && allowed(app, key))} key={key => key}>
          {key => (
            <MenuAction icon={navItem(key()).icon} label={navItem(key()).label}
              testID={"nav-" + (navItem(key()).id ?? key())} onPress={() => {
                const action = key();
                if (hasMenu(action)) page.set(action);
                else { p.close(); navigate(app, action, p.lookup); }
              }} />
          )}
        </Each>
      </If>
      <If when={page() === "ui"}>
        <MenuAction label="默认" testID="ui-default" active={app.ui().ui === "default"} onPress={() => changeMode("default")} />
        <MenuAction label="Deck" testID="ui-deck" active={app.ui().ui === "deck"} onPress={() => changeMode("deck")} />
      </If>
      <If when={page() === "about"}>
        <Text style={[type(12), { opacity: 0.7, paddingHorizontal: 12, paddingVertical: 6 }]}>{app.site().name}</Text>
        {link("info-circle", "服务器信息", "/about", "instance-info")}
        {link("icons", "自定义表情符号", "/about#emojis", "instance-emojis")}
        {link("chart-line", "图表", "/about#charts", "instance-charts")}
        <Rule />
        {link("ad", "广告", "/ads", "instance-ads")}
        <If when={!app.site().registrationOpen && (account().isAdmin || account().policies?.canInvite)}>
          {link("user-plus", "邀请", "/invite", "instance-invite")}
        </If>
        <MenuAction icon="tool" label="工具" testID="instance-tools" onPress={() => page.set("tools")} />
        <Rule />
        {link("help-circle", "联系我们", "/contact", "instance-contact")}
        <If when={app.site().impressumUrl}>{url => link("file-invoice", "运营商信息", url())}</If>
        <If when={app.site().tosUrl}>{url => link("notebook", "服务条款", url())}</If>
        <If when={app.site().privacyPolicyUrl}>{url => link("shield-lock", "隐私政策", url())}</If>
        <If when={app.site().impressumUrl || app.site().tosUrl || app.site().privacyPolicyUrl}><Rule /></If>
        {link("bulb", "文档", "https://misskey-hub.net/docs/for-users/")}
        <MenuAction label="关于营地" testID="instance-about" onPress={() => open("/about-camp")} />
      </If>
      <If when={page() === "tools"}>
        {link("terminal-2", "AiScript 控制台", "/scratchpad", "tool-scratchpad")}
        {link("terminal-2", "API Console", "/api-console", "tool-api")}
        {link("cookie", "🍪👈", "/clicker", "tool-clicker")}
        <If when={account().isAdmin || account().policies?.canManageCustomEmojis}>
          {link("icons", "管理自定义表情符号", "/custom-emojis-manager", "tool-emojis")}
        </If>
        <If when={account().isAdmin || account().policies?.canManageAvatarDecorations}>
          {link("sparkles", "管理头像挂件", "/avatar-decorations", "tool-decorations")}
        </If>
      </If>
    </Scroll>
  );
}

export function NavMenu(p: {
  app: AppModel; page: Section; trigger: (toggle: () => void) => JSX.Element; lookup(): void;
}) {
  return (
    <Popup trigger={p.trigger} placement="right" width={242}>
      {close => <Items app={p.app} page={p.page} close={close} lookup={p.lookup} />}
    </Popup>
  );
}
