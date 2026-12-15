// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Scroll, signal, Text, View, windowSize } from "nsh";
import { navItem, type MenuKey } from "../app/interface";
import { allowed, hasMenu, Lookup, navigate, NavMenu } from "./NavMenu";
import type { AppModel } from "../app/model";
import { Avatar, CampMark } from "../ui/Avatar";
import { Icon, Tip, Tool, type IconName } from "../ui/control";
import { Popup } from "../ui/Popup";
import { Widgets } from "./Widgets";
import { AccountAuthorization, AccountMenu } from "./Accounts";
import { accent, center, colors, fade, focus, hasWidgets, narrowNav, navWidth, row, scrollbar, type } from "../ui/theme";

function Divider() {
  return <View style={{ marginVertical: narrowNav() ? 8 : 16, height: 1,
    marginHorizontal: 16, backgroundColor: colors().divider }} />;
}

function Item(p: {
  label: string;
  testID?: string;
  icon: IconName;
  active?: boolean;
  indicator?: number;
  onPress(): void;
}) {
  const over = signal(false);
  const fg = () => p.active || over() ? colors().accent : colors().navText;
  return (
    <View testID={p.testID} role="button" accessibilityLabel={p.label} accessibilityState={{ selected: p.active }}
      tooltip={narrowNav() ? <Tip text={p.label} /> : undefined} onPress={p.onPress}
      onMouseEnter={() => over.set(true)} onMouseLeave={() => over.set(false)}
      style={[row, fade(170), { height: narrowNav() ? 50 : 40.7, borderRadius: 26, marginHorizontal: narrowNav() ? 15 : 17,
        paddingHorizontal: narrowNav() ? 0 : 13, justifyContent: narrowNav() ? "center" : "flex-start", gap: 8,
        backgroundColor: p.active ? colors().tinted : "transparent", cursor: "pointer" }]}
      hoverStyle={{ backgroundColor: colors().tinted }} focusVisibleStyle={focus()} activeStyle={{ scale: 0.96 }}>
      <View style={[center, { width: 32 }]}>
        <Icon name={p.icon} color={fg()} size={16} />
      </View>
      <If when={!narrowNav()}><Text style={type(12.6, fg())}>{p.label}</Text></If>
      <If when={(p.indicator ?? 0) > 0}>
        <View style={[center, { position: "absolute", minWidth: 25, paddingHorizontal: 5, height: 21,
          borderRadius: 11, right: narrowNav() ? -11 : 23, top: narrowNav() ? 4 : 9.5,
          backgroundColor: colors().indicator, pointerEvents: "none" }]}>
          <Text style={type(10, colors().onAccent, 700)}>{p.indicator! > 99 ? "99+" : p.indicator}</Text>
        </View>
      </If>
    </View>
  );
}

export function Navigation(p: { app: AppModel; toggle(): void }) {
  const app = p.app;
  const me = () => app.account()!;
  const open = app.openPage;
  const lookup = signal(false);
  const showLookup = () => lookup.set(true);
  const active = (path: string) => app.page() === "browse" &&
    (app.browsePath() === path || app.browsePath().startsWith(path + "/") || app.browsePath().startsWith(path + "?") ||
      app.browsePath().startsWith(path + "#"));
  function entry(key: MenuKey) {
    if (key === "-") return <Divider />;
    const item = navItem(key);
    const id = "nav-" + (item.id ?? key);
    if (hasMenu(key)) return (
      <NavMenu app={app} page={key} lookup={showLookup} trigger={toggle =>
        <Item icon={item.icon} label={item.label} testID={id} onPress={toggle} />} />
    );
    const indicator = () => key === "notifications" ? app.unread()
      : key === "followRequests" && me().hasPendingReceivedFollowRequest ? 1
      : key === "chat" && me().hasUnreadChatMessages ? 1
      : key === "announcements" && me().hasUnreadAnnouncement ? 1 : 0;
    const current = () => key === "notifications" ? app.page() === "notifications"
      : key === "profile" ? active("/@" + me().username) : !!item.path && active(item.path);
    return (
      <If when={allowed(app, key)}>
        <Item icon={item.icon} label={item.label} testID={id} active={current()} indicator={indicator()}
          onPress={() => navigate(app, key, showLookup)} />
      </If>
    );
  }
  return (
    <View style={{ width: navWidth(), backgroundColor: colors().nav, flexShrink: 0 }}>
      <View desktop={{ windowDrag: true }} style={{ height: narrowNav() ? 75 : 80,
        alignItems: narrowNav() ? "center" : "flex-start", paddingTop: narrowNav() ? 20 : 19, paddingLeft: narrowNav() ? 0 : 27 }}>
        <NavMenu app={app} page="about" lookup={showLookup} trigger={toggle => (
          <View role="button" testID="nav-instance" accessibilityLabel="旅人营地" onPress={toggle} style={[fade(), { cursor: "pointer" }]}
            hoverStyle={{ scale: 1.08 }} activeStyle={{ scale: 0.95 }}>
            <CampMark src={app.site().iconUrl} size={narrowNav() ? 30 : 38} radius={8} />
          </View>
        )} />
      </View>
      <Scroll testID="navbar-scroll" style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()}>
        <Item icon="home" label="时间线" testID="nav-timeline" active={app.page() === "timeline"}
          onPress={() => app.showTimeline(app.timeline())} />
        <Each of={app.ui().menu.map((key, index) => ({ key, index }))} key={row => row.index + "-" + row.key}>
          {row => entry(row().key)}
        </Each>
        <Divider />
        <If when={me().isAdmin || me().isModerator}>
          <Item icon="dashboard" label="控制面板" testID="nav-admin" onPress={() => open("/admin")} />
        </If>
        <NavMenu app={app} page="more" lookup={showLookup}
          trigger={toggle => <Item icon="grid-dots" label="更多！" testID="nav-more" onPress={toggle} />} />
        <Item icon="settings" label="设置" testID="nav-settings" active={app.page() === "settings" || active("/settings")} onPress={app.showSettings} />
      </Scroll>
      <If when={lookup()}><Lookup app={app} close={() => lookup.set(false)} /></If>
      <If when={!hasWidgets()}>
        <Popup placement="right" width={362} trigger={toggle =>
          <Item icon="apps" label="小工具" testID="nav-widgets" onPress={toggle} />}>
          {close => (
            <View testID="widget-panel" style={{ height: Math.min(840, windowSize().height - 48), borderRadius: 8, overflow: "hidden" }}>
              <Widgets app={app} close={close} />
            </View>
          )}
        </Popup>
      </If>
      <View style={{ paddingTop: hasWidgets() ? 20 : 2 }}>
        <View role="button" accessibilityLabel="发帖" testID="nav-compose" onPress={() => app.showComposer()}
          tooltip={narrowNav() ? <Tip text="发帖" /> : undefined}
          style={[row, accent(), fade(), { height: narrowNav() ? 52 : 40, marginHorizontal: narrowNav() ? 14 : 19,
            borderRadius: 30, paddingHorizontal: narrowNav() ? 0 : 18, gap: 17,
            justifyContent: narrowNav() ? "center" : "flex-start", cursor: "pointer" }]}
          hoverStyle={{ opacity: 0.88 }} activeStyle={{ scale: 0.96 }} focusVisibleStyle={focus()}>
          <Icon name="pencil" color={colors().onAccent} size={17} stroke={2.5} />
          <If when={!narrowNav()}><Text style={type(14, colors().onAccent, 700)}>发帖</Text></If>
        </View>
        <Popup placement="right" trigger={toggle => (
          <View role="button" testID="nav-profile" onPress={toggle} accessibilityLabel={"@" + me().username}
            style={[row, { height: narrowNav() ? 78 : 72, gap: 8, paddingLeft: narrowNav() ? 0 : 30,
              justifyContent: narrowNav() ? "center" : "flex-start", cursor: "pointer" }]} hoverStyle={{ opacity: 0.8 }}>
            <Avatar size={narrowNav() ? 38 : 32} user={me()} />
            <If when={!narrowNav()}><Text style={[type(14), { numberOfLines: 1, flexShrink: 1 }]}>{"@" + me().username}</Text></If>
          </View>
        )}>
          {close => <AccountMenu app={app} close={close} />}
        </Popup>
      </View>
      <AccountAuthorization app={app} />
    </View>
  );
}

export function NavigationGrip(p: { toggle(): void; app: AppModel }) {
  return (
    <If when={windowSize().width >= 1280 && p.app.ui().showNavbarSubButtons}>
      <View style={{ position: "absolute", left: navWidth() - 2, bottom: 80, width: 22, height: 102, gap: 6,
        justifyContent: "center", backgroundColor: colors().nav, borderTopRightRadius: 18, borderBottomRightRadius: 18 }}>
        <Tool icon="settings" size={21} glyph={12} label="设置" color={colors().navText} onPress={p.app.showSettings} />
        <View style={{ marginVertical: 7, height: 1, width: 14, backgroundColor: colors().divider }} />
        <Tool icon={narrowNav() ? "chevron-right" : "chevron-left"} size={21} glyph={12}
          label={narrowNav() ? "展开导航栏" : "折叠导航栏"} color={colors().navText} onPress={p.toggle} />
      </View>
    </If>
  );
}
