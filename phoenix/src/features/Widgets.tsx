// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Canvas, colorScheme, computed, createAnimatedValue, effect, Scroll, signal, Text, View, WebView, windowSize, type Accessor, type JSX } from "nsh";
import { reduceMotion } from "../ui/preferences";
import type { AppModel } from "../app/model";
import type { Trend } from "../camp";
import { MediaActive, mediaHidden, MotionCovered } from "../ui/media";
import { defaultWidgets, type DesktopWidget } from "../platform";
import { clockDefaults, widgetNames, type WidgetOptions } from "../platform/widgets";
import { Button, Empty, Icon, Loading, MenuAction, Tool, type IconName } from "../ui/control";
import { Popup } from "../ui/Popup";
import { center, colors, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { Clock } from "../ui/time";
import { NotificationsPage } from "./Notifications";
import { Analog, Digital, panelClock } from "./WidgetsClock";
import { Memo, OnlineUsers, Photos, ProfileBadge, Retry, Rss } from "./WidgetsData";
import { Activity, TimelinePicker, TimelineWidget } from "./WidgetsFeed";
import { backgroundVisible, canConfigure, Configure, headerVisible, WidgetNotificationSelect } from "./WidgetsSettings";
import { Composer } from "./Composer";
import { Slideshow } from "./WidgetsSlides";
import { ServerMetric } from "./WidgetsMetric";
import { UserList, Birthdays, WidgetChat } from "./WidgetsSocial";
import { Clicker } from "./WidgetsClicker";
import { JobQueue } from "./WidgetsQueue";

function Meter(p: { label: string; ratio: number; color: string }) {
  return (
    <View style={{ gap: 2 }}>
      <View style={[row, { height: 18, opacity: 0.8 }]}>
        <Text style={[type(10.5), { flex: 1 }]}>{p.label}</Text>
        <Text style={type(10.5, colors().fg, 700)}>{(p.ratio * 100).toFixed(1) + "%"}</Text>
      </View>
      <View style={{ height: 4, backgroundColor: colorScheme() === "dark" ? "rgba(0,0,0,0.3)" : "rgba(0,0,0,0.1)", borderRadius: 3, overflow: "hidden" }}>
        <View style={{ height: 4, backgroundColor: p.color, scale: [p.ratio, 1],
          transformOrigin: "left center", transitionProperty: "scale", transitionDuration: reduceMotion() ? 0 : 300,
          transitionTimingFunction: "cubic-bezier(0.23,1,0.32,1)" }} />
      </View>
    </View>
  );
}

function Calendar() {
  const now = Clock();
  const date = () => new Date(now());
  const year = () => date().getFullYear();
  const month = () => date().getMonth();
  const day = () => date().getDate();
  const progress = (start: Date, end: Date) => (now() - +start) / (+end - +start);
  const ink = () => [0, 6].includes(date().getDay()) ? "#ef95a0" : colors().fg;
  return (
    <View style={[row, sheet(), { height: 104, paddingRight: 16 }]}>
      <View style={[center, { width: "63%", gap: 10 }]}>
        <Text style={[type(12.6), { lineHeight: 18 }]}>{year() + "年  " + (month() + 1) + "月"}</Text>
        <Text style={[type(24.5, ink()), { lineHeight: 32 }]}>{day() + "日"}</Text>
        <Text style={[type(12.6), { lineHeight: 18 }]}>{"星期" + "日一二三四五六"[date().getDay()]}</Text>
      </View>
      <View style={{ flex: 1, gap: 8, paddingBottom: 4 }}>
        <Meter label="今天" color="#f7796c" ratio={progress(new Date(year(), month(), day()), new Date(year(), month(), day() + 1))} />
        <Meter label="本月" color="#a1de41" ratio={progress(new Date(year(), month(), 1), new Date(year(), month() + 1, 1))} />
        <Meter label="今年" color="#41ddde" ratio={progress(new Date(year(), 0, 1), new Date(year() + 1, 0, 1))} />
      </View>
    </View>
  );
}

function Widget(p: { icon: IconName; title: string; height: number; children?: JSX.Element; hideHeader?: boolean; onPress?(): void; settings?(): void }) {
  return (
    <View style={{ ...sheet(), height: p.height, overflow: "hidden" }}>
      <If when={!p.hideHeader}>
        <View style={[row, { paddingHorizontal: 10, height: 37, borderBottomWidth: 1, borderBottomColor: colors().divider }]}>
          <View onPress={p.onPress} style={[row, { flex: 1, gap: 7, cursor: p.onPress ? "pointer" : "default" }]}>
            <Icon name={p.icon} color={colors().title} size={15} />
            <Text style={type(11.5, colors().title, 600)}>{p.title}</Text>
          </View>
          <If when={p.settings}><Tool icon="settings" label="通知设置" testID="widget-config-notifications" size={25} glyph={16} onPress={p.settings!} /></If>
        </View>
      </If>
      {p.children}
    </View>
  );
}

function NotificationWidget(p: { app: AppModel; height: number; close?: () => void }) {
  const selecting = signal(false);
  return <Widget icon="bell" title="通知" height={p.height} hideHeader={!headerVisible("notifications", p.app.widgetOptions())}
    onPress={() => { p.app.showNotifications(); p.close?.(); }} settings={() => selecting.set(true)}>
    <NotificationsPage app={p.app} widget excludeTypes={p.app.widgetOptions().notifications?.excludeTypes} />
    <If when={selecting()}><WidgetNotificationSelect app={p.app} close={() => selecting.set(false)} /></If>
  </Widget>;
}

const trendHeight = 63;
function TrendRow(p: { trend: Trend; index: number; app: AppModel }) {
  let previous = p.index;
  const offset = createAnimatedValue(0);
  effect(() => {
    const next = p.index;
    const distance = (previous - next) * trendHeight;
    previous = next;
    if (reduceMotion() || mediaHidden() || !distance) offset.set(0);
    else void offset.keyframes([distance, 0], { duration: 1000, easing: "ease" });
  });
  return (
    <View role="button" testID={"trend-" + p.trend.tag}
      accessibilityLabel={"#" + p.trend.tag + "，" + p.trend.usersCount + "人投稿"}
      onPress={() => p.app.openPage("/tags/" + encodeURIComponent(p.trend.tag))}
      style={[row, { height: trendHeight, translate: [0, offset], borderBottomWidth: 1, borderBottomColor: colors().divider,
        paddingHorizontal: 16, cursor: "pointer" }]} hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
      <View style={{ flex: 1 }}>
        <Text style={[type(12.6), { lineHeight: 18, numberOfLines: 1 }]}>{"#" + p.trend.tag}</Text>
        <Text style={[type(9.45), { lineHeight: 16, opacity: 0.7 }]}>{p.trend.usersCount + "人投稿"}</Text>
      </View>
      <Canvas accessibilityElementsHidden style={{ width: 34, height: 34, marginRight: -2 }} draw={(cx, box) => {
        const points = p.trend.chart;
        if (!points.length) return;
        const peak = Math.max(...points, 1);
        const accent = colors().accent;
        const fill = cx.createLinearGradient(0, box.height - 2, 0, 2);
        fill.addColorStop(0, accent + "00");
        fill.addColorStop(1, accent + "a6");
        cx.strokeStyle = accent;
        cx.lineWidth = 1.2;
        cx.beginPath();
        let x = 2;
        let y = 2;
        // hashtags/trend returns newest first. The latest point is on the right.
        for (let i = points.length - 1; i >= 0; i--) {
          x = box.width - 2 - i * (box.width - 4) / Math.max(1, points.length - 1);
          y = 2 + (box.height - 4) * (1 - points[i] / peak);
          if (i === points.length - 1) cx.moveTo(x, y);
          else cx.lineTo(x, y);
        }
        cx.stroke();
        cx.lineTo(x, box.height - 2);
        cx.lineTo(2, box.height - 2);
        cx.closePath();
        cx.fillStyle = fill;
        cx.fill();
        cx.beginPath();
        cx.arc(x, y, 1.8, 0, 2 * Math.PI);
        cx.fillStyle = accent;
        cx.fill();
      }} />
    </View>
  );
}

function Trends(p: { app: AppModel }) {
  const rows = signal<Trend[] | undefined>();
  const failed = signal(false);
  const retry = signal(0);
  effect(() => {
    retry();
    if (mediaHidden()) return;
    let mounted = true;
    let fetching = false;
    async function refresh() {
      if (fetching) return;
      fetching = true;
      failed.set(false);
      try {
        const trends = await p.app.loadTrends();
        if (mounted) rows.set(trends.slice(0, 5));
      } catch {
        if (mounted) failed.set(true);
      } finally { fetching = false; }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 60_000);
    return () => { mounted = false; clearInterval(timer); };
  });
  return (
    <View style={{ flex: 1, overflow: "hidden" }}>
      <If when={!rows() && !failed()}><Loading /></If>
      <If when={!rows() && failed()}>
        <Empty icon="hash" label="话题加载失败" action="重试" onPress={() => retry.update(n => n + 1)} />
      </If>
      <Each of={rows()} key={trend => trend.tag}>
        {(trend, index) => <TrendRow trend={trend()} index={index()} app={p.app} />}
      </Each>
    </View>
  );
}

export const labels: Record<DesktopWidget, string> = {
  calendar: "日历", notifications: "通知", trends: "趋势", profile: "个人资料", instanceInfo: "服务器信息", memo: "便签",
  timeline: "时间线", clock: "时钟", digitalClock: "数字时钟", unixClock: "UNIX 时钟", rss: "RSS 阅读器",
  rssTicker: "RSS Ticker", activity: "活动", photos: "照片", onlineUsers: "在线魔王数", serverMetric: "服务器指标",
  postForm: "发帖窗口", slideshow: "幻灯片展示", userList: "魔王列表", birthdayFollowings: "今天是他们的生日", chat: "心链",
  jobQueue: "作业队列", aichan: "小蓝", clicker: "点击器",
};
const heights: Record<DesktopWidget, number> = {
  calendar: 104, notifications: 300, trends: 350, profile: 88, instanceInfo: 88, memo: 201, timeline: 300,
  clock: 178, digitalClock: 96, unixClock: 96, rss: 300, rssTicker: 60, activity: 164, photos: 351,
  onlineUsers: 48, serverMetric: 143, postForm: 300, slideshow: 300, userList: 109, birthdayFollowings: 300, chat: 170,
  jobQueue: 179, aichan: 350, clicker: 156,
};
const gap = 10;
const baseWidget = (id: DesktopWidget) => defaultWidgets.some(item => item === id);
const isClock = (id: DesktopWidget) => id === "clock" || id === "digitalClock" || id === "unixClock";
const icons: Record<DesktopWidget, IconName> = {
  calendar: "calendar", notifications: "bell", trends: "hash", profile: "user", instanceInfo: "server", memo: "note",
  timeline: "home", clock: "clock", digitalClock: "clock", unixClock: "clock", rss: "rss", rssTicker: "rss",
  activity: "chart-line", photos: "camera", onlineUsers: "users", serverMetric: "server",
  postForm: "pencil", slideshow: "photo", userList: "users", birthdayFollowings: "cake", chat: "users",
  jobQueue: "clock-play", aichan: "robot", clicker: "cookie",
};

export function widgetHeight(id: DesktopWidget, prefs: WidgetOptions, width: number) {
  const bar = headerVisible(id, prefs) ? 37 : 0;
  switch (id) {
    case "clock": return { small: 124, medium: 178, large: 232 }[prefs.clock?.size ?? "medium"];
    case "digitalClock": return prefs.digitalClock?.showLabel === false ? 59 : 96;
    case "unixClock": return prefs.unixClock?.showLabel === false ? 59 : 96;
    case "timeline": return prefs.timeline?.height ?? 300;
    case "slideshow": return prefs.slideshow?.height ?? 300;
    case "birthdayFollowings": return prefs.birthdayFollowings?.height ?? 300;
    case "notifications": return prefs.notifications?.height ?? heights.notifications;
    case "memo": return (prefs.memo?.height ?? 100) + 63 + bar;
    case "activity": return bar + (prefs.activity?.view ? Math.round(width * 60 / 147) : Math.round((width - 32) / 3) + 32);
    case "serverMetric": return bar + ((prefs.serverMetric?.view ?? 0) < 2 ? Math.round((width - 30) * 0.3) + 20 : 114);
    case "photos": return width + bar;
    case "rssTicker": return 50 + bar;
    case "clicker": return heights.clicker + bar;
    default: return heights[id];
  }
}

const natural = (id: DesktopWidget) => id === "postForm" || id === "userList" || id === "chat";

// WidgetAichan uses an external viewer. It never receives the site's account,
// storage, messages, or a script injected by Phoenix.
const mascotOrigin = "https://misskey-dev.github.io";
function Aichan() {
  const active = MediaActive();
  const covered = MotionCovered();
  const attempt = signal(0);
  const ready = signal<boolean>();
  effect(() => {
    attempt();
    ready.set(undefined);
    if (!active() || mediaHidden() || covered()) return;
    let mounted = true;
    void WebView.available().catch(() => false).then(ok => { if (mounted) ready.set(ok); });
    return () => { mounted = false; };
  });
  return <View testID="mkw-aichan" style={{ flex: 1 }}>
    <If when={active() && !mediaHidden() && !covered()}>
      <If when={ready()} else={<Retry failed={ready() === false} retry={() => attempt.update(n => n + 1)} />}>
        <WebView testID="widget-aichan-view" accessibilityLabel="小蓝" incognito allowOrigin={mascotOrigin}
          src={mascotOrigin + "/mascot-web/?scale=1.5&y=1.1&eyeY=100"} scrollable={false} zoomable={false}
          onError={() => ready.set(false)} style={{ width: "100%", height: 350, pointerEvents: "none" }} />
      </If>
    </If>
  </View>;
}

function ExtraWidget(p: { app: AppModel; id: DesktopWidget; height: number; now: Accessor<number> }) {
  const id = p.id;
  const app = p.app;
  const prefs = app.widgetOptions;
  const title = signal<string>(id === "rss" || id === "rssTicker" ? "RSS" : id === "clicker" ? "Clicker" : labels[id]);
  const revision = signal(0);
  function content() {
    switch (id) {
      case "clock": return <Analog now={p.now} options={prefs().clock ?? clockDefaults} />;
      case "digitalClock": return <Digital now={p.now} options={prefs().digitalClock ?? { showMs: true, showLabel: true }} unix={false} />;
      case "unixClock": return <Digital now={p.now} options={prefs().unixClock ?? { showMs: true, showLabel: true }} unix />;
      case "profile": case "instanceInfo": return <ProfileBadge app={app} instance={id === "instanceInfo"} />;
      case "memo": return <Memo app={app} />;
      case "timeline": return <TimelineWidget app={app} />;
      case "photos": return <Photos app={app} />;
      case "activity": return <Activity app={app} />;
      case "onlineUsers": return <OnlineUsers app={app} />;
      case "serverMetric": return <ServerMetric app={app} />;
      case "jobQueue": return <JobQueue app={app} />;
      case "aichan": return <Aichan />;
      case "clicker": return <Clicker app={app} />;
      case "slideshow": return <Slideshow app={app} />;
      case "userList": return <UserList app={app} title={title.set} />;
      case "birthdayFollowings": return <Birthdays app={app} revision={revision()} />;
      case "chat": return <If when={app.account() && app.account()?.policies?.chatAvailability !== "unavailable"}>
        <WidgetChat app={app} />
      </If>;
      case "postForm": return <View testID="mkw-postForm">
        <If when={app.page() !== "compose"}><Composer app={app} fixed /></If>
      </View>;
      case "rss": case "rssTicker": return <Rss app={app} ticker={id === "rssTicker"} />;
      default: return null;
    }
  }
  return (
    <View style={[backgroundVisible(id, prefs()) && sheet(), { height: natural(id) ? undefined : p.height,
      overflow: id === "clicker" ? "visible" : "hidden" }]}>
      <If when={headerVisible(id, prefs())}>
        <View style={[row, { height: 37, gap: 7, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: colors().divider }]}>
          <If when={id === "timeline"} else={
            <View style={[row, { flex: 1, gap: 7 }]}>
              <Icon name={icons[id]} color={colors().title} size={15} />
              <Text style={[type(11.5, colors().title, 600), { flexShrink: 1, numberOfLines: 1 }]}>{title()}</Text>
            </View>
          }><TimelinePicker app={app} /></If>
          <If when={id === "rss" || id === "rssTicker" || id === "userList" || id === "chat"}>
            <Configure app={app} id={id} title={title()} small />
          </If>
          <If when={id === "birthdayFollowings"}>
            <Tool icon="refresh" label="刷新" size={25} glyph={16} testID="widget-birthday-refresh" onPress={() => revision.update(n => n + 1)} />
          </If>
          <If when={id === "activity"}>
            <Tool label="切换视图" icon="selector" size={25} glyph={16} testID="widget-activity-view"
              onPress={() => app.setWidgetOptions({ ...prefs(), activity: { view: prefs().activity?.view ? 0 : 1 } })} />
          </If>
          <If when={id === "serverMetric"}>
            <Tool label="切换视图" icon="selector" size={25} glyph={16} testID="widget-metric-view"
              onPress={() => app.setWidgetOptions({ ...prefs(), serverMetric: { view: ((prefs().serverMetric?.view ?? 0) + 1) % 5 } })} />
          </If>
        </View>
      </If>
      {content()}
    </View>
  );
}

function WidgetSlot(p: { app: AppModel; close?: () => void; name: DesktopWidget; editing: boolean;
  measure(id: DesktopWidget, height: number): void;
  height(id: DesktopWidget): number; visible(id: DesktopWidget): boolean; now: Accessor<number> }) {
  const app = p.app;
  const id = p.name;
  const page = MediaActive();
  const active = computed(() => page() && p.visible(id) &&
    !(p.editing && (id === "aichan" || id === "jobQueue" || id === "clicker")));
  const title = labels[id];
  const offset = createAnimatedValue(0);
  const dragging = signal(false);
  const index = () => app.widgets().indexOf(id);
  function move(to: number) {
    const order = app.widgets().slice();
    const current = order.indexOf(id);
    if (current < 0 || current === to || to < 0 || to >= order.length) return;
    order.splice(current, 1);
    order.splice(to, 0, id);
    app.setWidgets(order);
  }
  function drop(distance: number) {
    offset.set(0);
    dragging.set(false);
    const direction = Math.sign(distance);
    if (!direction) return;
    const order = app.widgets();
    let to = index();
    let travel = Math.abs(distance);
    while (to >= 0 && order[to + direction]) {
      const block = p.height(order[to + direction]) + gap;
      if (travel < block / 2) break;
      to += direction;
      travel -= block;
    }
    move(to);
  }
  return (
    <View testID={"widget-" + id} onLayout={e => { if (natural(id)) p.measure(id, e.bounds.size.height); }}
      style={{ zIndex: dragging() ? 1 : 0, translate: [0, offset], opacity: dragging() ? 0.8 : 1 }}>
      <View accessibilityElementsHidden={p.editing} style={{ pointerEvents: p.editing ? "none" : "auto" }}>
        <If when={id === "calendar"}><Calendar /></If>
        <If when={id === "notifications"}>
          <NotificationWidget app={app} height={p.height(id)} close={p.close} />
        </If>
        <If when={id === "trends"}>
          <Widget icon="hash" title="趋势" height={heights.trends}>
            <Trends app={app} />
          </Widget>
        </If>
        <If when={!baseWidget(id)}>
          <MediaActive.Provider value={active}>
            <ExtraWidget app={app} id={id} now={p.now} height={p.height(id)} />
          </MediaActive.Provider>
        </If>
      </View>
      <If when={p.editing}>
        <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors().modal, borderRadius: 12 }}>
          <View testID={"widget-drag-" + id} pan={{ y: offset }} onPanStart={() => dragging.set(true)}
            onPanEnd={event => drop(event.cancelled ? 0 : event.translation.y)}
            style={[center, { flex: 1, cursor: "move" }]}>
            <Text style={[type(14, "#ffffff", 700), { backgroundColor: "rgba(0,0,0,0.55)", padding: 6, borderRadius: 6 }]}>
              {title}
            </Text>
          </View>
          <View style={[row, sheet(), { position: "absolute", top: 6, right: 6 }]}>
            <If when={canConfigure(id)}><Configure app={app} id={id} title={title} /></If>
            <Tool icon="arrow-up" size={30} label={"上移" + title} testID={"widget-up-" + id}
              disabled={index() <= 0} onPress={() => move(index() - 1)} />
            <Tool icon="arrow-down" size={30} label={"下移" + title} testID={"widget-down-" + id}
              disabled={index() === app.widgets().length - 1} onPress={() => move(index() + 1)} />
            <Tool icon="x" size={30} label={"移除" + title} testID={"widget-remove-" + id} color={colors().error}
              onPress={() => app.setWidgets(app.widgets().filter(item => item !== id))} />
          </View>
        </View>
      </If>
    </View>
  );
}

export function Widgets(p: { app: AppModel; close?: () => void; deck?: boolean }) {
  const app = p.app;
  const editing = signal(false);
  const width = signal(317);
  const viewport = signal(0);
  const offset = signal(0);
  const sizes = signal<Partial<Record<DesktopWidget, number>>>({});
  function measure(id: DesktopWidget, value: number) {
    if (value > 0 && sizes()[id] !== value) sizes.set({ ...sizes(), [id]: value });
  }
  const height = (id: DesktopWidget) => sizes()[id] ?? widgetHeight(id, app.widgetOptions(), width());
  const visible = computed(() => {
    const shown = new Set<DesktopWidget>();
    let top = editing() ? 76 : 0;
    const from = offset();
    const to = from + viewport();
    for (const id of app.widgets()) {
      const bottom = top + height(id);
      if (bottom > from && top < to) shown.add(id);
      top = bottom + gap;
    }
    return shown;
  });
  const now = panelClock(() => app.widgets().some(id => isClock(id) && visible().has(id)));
  if (p.close) {
    const previous = app.page();
    effect(() => { if (app.page() !== previous) p.close?.(); });
  }
  return (
    <View style={{ width: p.deck ? "100%" : 350, flexGrow: p.close || p.deck ? 1 : 0, backgroundColor: colors().bg,
      borderLeftWidth: p.deck ? 0 : 1, borderLeftColor: colors().divider }}>
      <If when={p.close} else={<If when={!p.deck}><View desktop={{ windowDrag: true }} style={{ height: 36 }} /></If>}>
        <View style={[row, { height: 40, paddingHorizontal: 12 }]}>
          <Text style={[type(14, colors().title, 600), { flex: 1 }]}>小工具</Text>
          <Tool icon="x" label="关闭小工具" size={32} testID="widgets-close" onPress={() => p.close?.()} />
        </View>
      </If>
      <Scroll testID="widgets-scroll" smoothWheel scrollbar={scrollbar()} style={{ flex: 1 }}
        onLayout={e => { width.set(Math.max(100, Math.floor(e.bounds.size.width - 32))); viewport.set(e.bounds.size.height); }}
        onScroll={e => offset.set(e.offset.y)}
        contentStyle={{ paddingHorizontal: 16, gap, paddingBottom: 18 }}>
        <If when={editing()}>
          <View style={{ gap: 8 }}>
            <View style={[row, { gap: 6, flexWrap: "wrap" }]}>
              <Popup width={Math.min(windowSize().width - 40, 250)} trigger={toggle => (
                <Button label="添加" testID="widget-picker" icon="plus" primary onPress={toggle}
                  disabled={app.widgets().length === widgetNames.length} />
              )}>
                {close => (
                  <Scroll testID="widget-choices" scrollbar={scrollbar()} style={{ maxHeight: Math.min(450, windowSize().height - 150) }}>
                    <Each of={widgetNames.filter(id => !app.widgets().includes(id))} key={id => id}>
                      {id => <MenuAction icon={icons[id()]} label={labels[id()]} testID={(baseWidget(id()) ? "widget-restore-" : "widget-add-") + id()}
                        onPress={() => { const item = id(); close(); app.setWidgets([item, ...app.widgets()]); }} />}
                    </Each>
                  </Scroll>
                )}
              </Popup>
              <Each of={defaultWidgets.filter(id => !app.widgets().includes(id))} key={id => id}>
                {id => <Button label={labels[id()]} primary icon="plus" testID={"widget-add-" + id()}
                  onPress={() => app.setWidgets([id(), ...app.widgets()])} />}
              </Each>
              <Button label="完成编辑" testID="widget-finish" onPress={() => editing.set(false)} />
            </View>
          </View>
        </If>
        <Each of={app.widgets()} key={id => id}>
          {id => <WidgetSlot app={app} close={p.close} name={id()} editing={editing()} now={now} measure={measure} height={height} visible={name => visible().has(name)} />}
        </Each>
        <View role="button" testID="widget-edit" accessibilityLabel={editing() ? "完成编辑" : "编辑小工具"}
          onPress={() => editing.update(value => !value)} focusVisibleStyle={focus()} activeStyle={{ opacity: 0.7 }}
          style={[row, center, fade(), { height: 24, marginTop: 2, gap: 4, cursor: "pointer" }]}>
          <Icon name={editing() ? "check" : "pencil"} size={14} color={colors().accent} />
          <Text style={type(12.6, colors().accent)} hoverStyle={{ textDecorationLine: "underline" }}>
            {editing() ? "完成编辑" : "编辑小工具"}
          </Text>
        </View>
      </Scroll>
    </View>
  );
}
