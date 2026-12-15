// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only


import { Canvas, cleanup, Scroll, signal, Text, View, windowSize } from "nsh";
import { Dialog } from "nsh/base";
import type { AppModel } from "../app/model";
import type { User } from "../camp/types";
import { Avatar } from "../ui/Avatar";
import { Button, FadeIn, Icon, MenuAction } from "../ui/control";
import { Popup } from "../ui/Popup";
import { RichText } from "../ui/RichText";
import { center, colors, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";

function AddAccount(p: { app: AppModel; close?: () => void }) {
  const nested = !!p.close;
  const opened = signal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const keep = () => clearTimeout(timer);
  cleanup(keep);
  function show(toggle: () => void) {
    keep();
    if (!opened()) toggle();
  }
  function leave(close: () => void) {
    if (!nested || !opened()) return;
    keep();
    timer = setTimeout(() => { if (opened()) close(); }, 300);
  }
  return <Popup placement={nested ? "right" : "bottom"} onVisible={visible => { keep(); opened.set(visible); }}
    trigger={toggle => nested ? (
    <View testID="profile-add" role="button" accessibilityLabel="添加账户" onPress={() => show(toggle)}
      onMouseEnter={() => show(toggle)} onMouseLeave={() => leave(toggle)}
      style={[row, fade(), { cursor: "pointer", paddingHorizontal: 12, gap: 12, minHeight: 38, borderRadius: 6,
        backgroundColor: opened() ? colors().tinted : "transparent" }]}
      hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
      <Icon name="plus" size={16} />
      <Text style={[type(), { flex: 1 }]}>添加账户</Text>
      <Icon name="chevron-right" size={13} />
    </View>
  ) : <Button primary label="添加账户" icon="plus" testID="accounts-add" onPress={toggle} />}>
    {close => <View onMouseEnter={keep} onMouseLeave={() => leave(close)} onFocusIn={keep}>
      <MenuAction testID="account-existing" label="现有的账户" onPress={() => {
        close();
        p.close?.();
        p.app.addAccount();
      }} />
      <MenuAction testID="account-register" label="注册账户" onPress={() => {
        close();
        p.close?.();
        p.app.openExternal(p.app.origin() + "/");
      }} />
    </View>}
  </Popup>;
}

function AccountName(p: { app: AppModel; user: User; size: number }) {
  return <RichText plain lines={1} author={p.user} emojis={p.user.emojis} size={p.size} origin={p.app.origin()}
    text={p.user.name || p.user.username} open={p.app.openPage} />;
}

export function AccountMenu(p: { app: AppModel; close(): void }) {
  const app = p.app;
  const others = () => app.accounts().filter(user => user.id !== app.account()?.id);
  return <View>
    <If when={app.account()}>{me => (
      <View testID="profile-user" role="link" accessibilityLabel="个人资料"
        onPress={() => { const user = me().username; p.close(); app.openPage("/@" + user); }}
        style={[row, fade(), { paddingHorizontal: 12, gap: 5, minHeight: 38, cursor: "pointer", borderRadius: 6 }]}
        hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
        <Avatar user={me()} size={20} />
        <Text style={type()}>个人资料</Text>
      </View>
    )}</If>
    <View style={{ height: 1, marginVertical: 4, backgroundColor: colors().divider }} />
    <If when={others().length}>
      <Scroll smoothWheel scrollbar={scrollbar()} style={{ maxHeight: Math.max(80, windowSize().height - 180) }}>
        <Each of={others()} key={user => user.id}>{user => (
          <View testID={"profile-account-" + user().id} role="button" accessibilityLabel={"@" + user().username}
            onPress={() => { const id = user().id; p.close(); app.switchAccount(id); }}
            style={[row, fade(), { paddingHorizontal: 12, gap: 5, minHeight: 38, cursor: "pointer", borderRadius: 6 }]}
            hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
            <Avatar user={user()} size={20} />
            <View style={{ flex: 1, pointerEvents: "none" }}><AccountName user={user()} app={app} size={14} /></View>
          </View>
        )}</Each>
      </Scroll>
    </If>
    <AddAccount app={app} close={p.close} />
    <MenuAction testID="profile-manage" icon="users" label="管理账户"
      onPress={() => { p.close(); app.openPage("/settings/accounts"); }} />
  </View>;
}

export function AccountAuthorization(p: { app: AppModel }) {
  return <If when={p.app.addingAccount()}>
    <Dialog testID="account-auth" accessibilityLabel="添加账户" onCancel={p.app.cancelAddAccount}
      backdropStyle={{ backgroundColor: colors().modal }} style={{ ...sheet(), width: 400, maxWidth: "92%", margin: "auto", padding: 24 }}>
      <FadeIn style={{ gap: 10 }}>
        <View style={[center, { gap: 10, marginBottom: 8 }]}>
          <Icon name="external-link" color={colors().accent} size={40} />
          <Text style={type(13)}>请在浏览器中确认登录，完成后会自动返回营地。</Text>
        </View>
        <Button label="重新打开浏览器" round primary testID="account-reopen" onPress={p.app.reopenAddAccount} />
        <Button label="取消" round testID="account-cancel" onPress={p.app.cancelAddAccount} />
      </FadeIn>
    </Dialog>
  </If>;
}

function MiniChart(p: { app: AppModel; user: User }) {
  const points = signal<number[]>([]);
  let live = true;
  cleanup(() => { live = false; });
  void p.app.discovery().notesChart(p.user.id, 17).then(data => {
    if (live && data.inc?.length > 2) points.set(data.inc.slice(1, 17).reverse());
  }).catch(() => {});
  return <If when={points().length}>
    <Canvas accessibilityElementsHidden testID={"account-chart-" + p.user.id} style={{ width: 30, height: 30 }} draw={(cx, size) => {
      const values = points();
      const peak = Math.max(...values) || 1;
      const y = (n: number) => size.height * (1 - n / peak);
      const gradient = cx.createLinearGradient(0, size.height, 0, 0);
      gradient.addColorStop(0, "transparent");
      gradient.addColorStop(1, colors().accent);
      cx.strokeStyle = colors().accent;
      cx.lineWidth = 1.2;
      cx.beginPath();
      cx.moveTo(0, y(values[0]));
      values.slice(1).forEach((n, i) => cx.lineTo((i + 1) * size.width / (values.length - 1), y(n)));
      cx.stroke();
      cx.lineTo(size.width, size.height);
      cx.lineTo(0, size.height);
      cx.fillStyle = gradient;
      cx.globalAlpha = 0.65;
      cx.fill();
      cx.globalAlpha = 1;
      cx.fillStyle = colors().accent;
      cx.beginPath();
      cx.arc(size.width, y(values[values.length - 1]), 1.8, 0, Math.PI * 2);
      cx.fill();
    }} />
  </If>;
}

export function Accounts(p: { app: AppModel }) {
  return <View style={{ gap: 16 }}>
    <View style={row}><AddAccount app={p.app} /></View>
    <Each of={p.app.accounts()} key={user => user.id}>{user =>
      <Popup trigger={toggle =>
        <View testID={"account-" + user().id} role="button" accessibilityLabel={"@" + user().username} onPress={toggle}
          style={[row, fade(), { padding: 16, cursor: "pointer", borderRadius: 8, backgroundColor: colors().panel }]}
          hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
          <Avatar user={user()} size={34} status />
          <View style={{ flex: 1, paddingLeft: 12, paddingRight: 8, pointerEvents: "none" }}>
            <View style={{ height: 18 }}><AccountName user={user()} app={p.app} size={12.6} /></View>
            <Text style={[type(12), { lineHeight: 16, opacity: 0.7, numberOfLines: 1 }]}>{"@" + user().username}</Text>
          </View>
          <MiniChart app={p.app} user={user()} />
        </View>
      }>
        {close => <View>
          <MenuAction label="切换" icon="switch-horizontal" testID={"account-switch-" + user().id}
            onPress={() => { const id = user().id; close(); p.app.switchAccount(id); }} />
          <MenuAction label="删除" icon="trash" testID={"account-remove-" + user().id}
            onPress={() => { const id = user().id; close(); p.app.removeAccount(id); }} />
        </View>}
      </Popup>
    }</Each>
  </View>;
}
