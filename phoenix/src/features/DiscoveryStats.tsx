// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import {
  Canvas, cleanup, colorScheme, createAnimatedValue, Easing, effect, keymap, List,
  Scroll, signal, Text, View, type ViewRef,
} from "nsh";
import { reduceMotion } from "../ui/preferences";
import type { AppModel } from "../app/model";
import type { Earned, FollowChart, NotesChart, PageViews, Profile } from "../camp/discovery";
import { Empty, Icon, Loading, type IconName } from "../ui/control";
import { ManagedImage } from "../ui/ManagedImage";
import { MediaActive, mediaHidden, MotionCovered } from "../ui/media";
import { asset, center, colors, contentWidth, fade, fill, focus, font, row, scrollbar, sheet, type } from "../ui/theme";
import { badges, gradients, type Frame } from "./achievements";
import { ProfileTabs } from "./DiscoveryProfile";
import { inset } from "./Reading";

type User = { id: string };
export type StatsPage = { kind: "stats"; section: "activity" | "achievements"; username?: string; host?: string };
type Medal = { name: string; unlockedAt?: number };

const rim: Record<Frame, string> = {
  bronze: "linear-gradient(0deg, #703827, #d37566)",
  silver: "linear-gradient(0deg, #7c7c7c, #e1e1e1)",
  gold: "linear-gradient(0deg, #ffb655 0%, #e98500 49%, #fff35d 51%, #ffbb19 100%)",
  platinum: "linear-gradient(0deg, #9a9a9a 0%, #e2e2e2 49%, #ffffff 51%, #c3c3c3 100%)",
};
const inner: Record<Frame, string> = {
  bronze: "linear-gradient(0deg, #d37566, #703827)",
  silver: "linear-gradient(0deg, #e1e1e1, #7c7c7c)",
  gold: "linear-gradient(0deg, #ffee20, #eb7018)",
  platinum: "linear-gradient(0deg, #e1e1e1, #7c7c7c)",
};

export function orderedMedals(earned: Earned[], showLocked: boolean) {
  const unlocked = new Map(earned.map(item => [item.name, item.unlockedAt]));
  const medals: Medal[] = [];
  const locked: Medal[] = [];
  for (const name of Object.keys(badges)) {
    if (unlocked.has(name)) medals.push({ name, unlockedAt: unlocked.get(name) });
    else if (showLocked) locked.push({ name });
  }
  return medals.concat(locked);
}

function Shine(p: { platinum: boolean }) {
  const active = MediaActive();
  const covered = MotionCovered();
  const x = createAnimatedValue(-30);
  const enabled = () => active() && !covered() && !mediaHidden() && !reduceMotion();
  effect(() => {
    if (!enabled()) return;
    void x.keyframes([-30, -130], { iterations: "infinite", duration: 2000, easing: "ease" });
    return () => { void x.stop(); };
  });
  return <View style={{ position: "absolute", top: 30, left: 6, width: 200, height: 8, opacity: enabled() ? 1 : 0,
    backgroundColor: p.platinum ? "#ffffffee" : "#ffffff88", rotate: -45, translate: [x, 0] }} />;
}

const awardDate = (timestamp: number) => {
  const dt = new Date(timestamp);
  return dt.getFullYear() + "/" + (dt.getMonth() + 1) + "/" + dt.getDate();
};

function Award(p: { origin: string; medal: Medal; own: boolean; onClick(): void }) {
  const info = () => badges[p.medal.name];
  const frame = () => info()[4];
  const locked = () => p.medal.unlockedAt == null;
  const clickable = () => locked() && p.medal.name === "clickedClickHere";
  return (
    <View style={{ padding: 6, flex: 1 }}>
      <View testID={"award-" + p.medal.name} role={clickable() ? "button" : undefined}
        onPress={clickable() ? p.onClick : undefined} focusVisibleStyle={focus()}
        style={[sheet(), { flexDirection: "row", flex: 1, padding: 16, opacity: locked() ? 0.5 : 1, gap: 12,
          cursor: clickable() ? "pointer" : "default" }]}>
        <If when={!locked()} else={<View style={{ width: 58, height: 58 }} />}>
          <View style={{ width: 58, height: 58, backgroundImage: rim[frame()], borderRadius: 29, overflow: "hidden",
            padding: 6, boxShadow: "0 2px 2px #00000044" }}>
            <If when={frame() === "gold" || frame() === "platinum"}><Shine platinum={frame() === "platinum"} /></If>
            <View style={[center, { width: 46, height: 46, borderRadius: 23, backgroundImage: gradients[info()[5] ?? -1] ?? inner[frame()] }]}>
              <ManagedImage src={asset(p.origin + info()[3])} accessibilityElementsHidden style={{ width: 34, height: 34, objectFit: "contain" }} />
            </View>
          </View>
        </If>
        <View style={{ flex: 1, gap: 6 }}>
          <View style={[row, { gap: 4, flexWrap: "wrap" }]}>
            <Text style={[type(15, colors().title, 700), { flexGrow: 1 }]}>{locked() ? "???" : info()[0]}</Text>
            <If when={!locked()}><Text style={type(11, colors().navText)}>{awardDate(p.medal.unlockedAt!)}</Text></If>
          </View>
          <Text style={type(13)}>{!locked() && p.own ? info()[1] : "???"}</Text>
          <If when={!locked() && p.own && !!info()[2]}><Text style={type(12, colors().navText)}>{info()[2]}</Text></If>
        </View>
      </View>
    </View>
  );
}

function Achievements(p: { app: AppModel; user: User; showLocked: boolean }) {
  const api = p.app.discovery();
  const own = p.user.id === p.app.account()?.id;
  const data = signal<Medal[]>();
  const error = signal("");
  const visible = signal<Set<string> | null>(null);
  const active = MediaActive();
  const columns = () => Math.max(1, Math.floor((Math.min(contentWidth() - 24, 1200) + 12) / 392));
  const claiming = new Set<string>();
  let disposed = false;
  let revision = 0;
  cleanup(() => { disposed = true; });
  async function read() {
    const token = ++revision;
    error.set("");
    try {
      const earned = await api.achievements(p.user.id);
      if (!disposed && token === revision) data.set(orderedMedals(earned, own && p.showLocked));
    } catch (e) {
      if (!disposed && token === revision) error.set(e instanceof Error ? e.message : "加载失败");
    }
  }
  void read();
  async function claim(name: "viewAchievements3min" | "clickedClickHere") {
    if (disposed || !own || claiming.has(name) || data()?.some(item => item.name === name && item.unlockedAt != null)) return;
    claiming.add(name);
    try {
      await api.claim(name);
      if (!disposed) await read();
    } catch (e) {
      if (!disposed) error.set(e instanceof Error ? e.message : "加载失败");
    } finally {
      claiming.delete(name);
    }
  }
  effect(() => {
    if (!own || !active() || p.app.page() !== "browse" || mediaHidden()) return;
    const timer = setTimeout(() => void claim("viewAchievements3min"), 180000);
    return () => clearTimeout(timer);
  });
  return (
    <If when={!error()} else={<Empty icon="cloud-off" label={error()} action="重试" onPress={read} />}>
      <If when={data()} else={<Loading />}>
        {items => (
          <List testID="achievements" each={items()} keyExtractor={item => item.name} numColumns={columns()}
            style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()} estimatedItemSize={126}
            onViewableItemsChange={e => visible.set(new Set(e.viewableItems.map(row => row.item.name)))}
            contentStyle={{ paddingVertical: 18, paddingHorizontal: Math.max(6, (contentWidth() - columns() * 392) / 2) }}
            empty={() => <Empty icon="medal" label="无" />}>
            {medal => (
              <MediaActive.Provider value={() => active() && (visible()?.has(medal().name) ?? true)}>
                <Award origin={p.app.origin()} medal={medal()} own={own} onClick={() => void claim("clickedClickHere")} />
              </MediaActive.Provider>
            )}
          </List>
        )}
      </If>
    </If>
  );
}

type Series = { name: string; color: string; values: number[]; stack?: number };
type Chart = { name: "Heatmap" | "Notes" | "Following" | "PV"; icon: IconName; series: Series[] };

function activityCharts(notes: NotesChart, following: FollowChart, views: PageViews): Chart[] {
  return [
    { name: "Heatmap", icon: "activity", series: [{ name: "Notes", color: "#86b300", values: notes.inc }] },
    { name: "Notes", icon: "pencil", series: [
      { name: "File", color: "#e300db", values: notes.diffs.withFile.slice(0, 50) },
      { name: "Renote", color: "#00E396", values: notes.diffs.renote.slice(0, 50) },
      { name: "Reply", color: "#FEB019", values: notes.diffs.reply.slice(0, 50) },
      { name: "Normal", color: "#008FFB", values: notes.diffs.normal.slice(0, 50) },
    ] },
    { name: "Following", icon: "users", series: [
      { name: "Follow (local)", color: "#008FFB", values: following.local.followings.inc },
      { name: "Followed (local)", color: "#2ecc71", values: following.local.followers.inc, stack: 1 },
    ] },
    { name: "PV", icon: "eye", series: [
      { name: "UPV (user)", color: "#3498db", values: views.upv.user },
      { name: "UPV (visitor)", color: "#2ecc71", values: views.upv.visitor },
      { name: "NPV (user)", color: "#3498db88", values: views.pv.user, stack: 1 },
      { name: "NPV (visitor)", color: "#2ecc7188", values: views.pv.visitor, stack: 1 },
    ] },
  ];
}

export function Plot(p: { chart: Chart }) {
  const { name, series } = p.chart;
  const days = series[0].values.length;
  if (!days) return <Empty icon="activity" label="无" />;
  const today = new Date();
  const heat = name === "Heatmap";
  const weeks = Math.ceil((days + 6 - today.getDay()) / 7);
  const stacks = series.some(s => s.stack) ? 2 : 1;
  const cells = series[0].values;
  const peak = Math.max(1, cells.slice().sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0) / 3);
  const floor = Math.max(0, Math.min(...cells) - 1);
  const high = Math.max(1, ...cells.map((_, day) => {
    const totals = [0, 0];
    for (const item of series) totals[item.stack ?? 0] += item.values[day] || 0;
    return Math.max(...totals);
  }));
  const maximum = 4 * Math.ceil(high / 4);
  const selected = signal(-1);
  const width = signal(380);
  const focused = signal(false);
  const growth = createAnimatedValue(0);
  const height = heat ? 138 : 206;
  const left = heat ? 22 : Math.max(26, String(maximum).length * 8 + 7);
  const span = (w: number) => Math.max(1, w - left - 6) / (heat ? weeks : days);
  const current = () => Math.max(selected(), 0);
  const pick = (day: number) => selected.set(Math.max(0, Math.min(days - 1, day)));
  const move = (delta: number) => pick(current() + delta);
  const select = (x: number, y: number) => {
    const column = Math.floor((x - left) / span(width()));
    if (heat) {
      const row = Math.max(0, Math.min(6, Math.floor(y / (height / 7))));
      const day = (weeks - 1 - column) * 7 + today.getDay() - row;
      selected.set(day >= 0 && day < days ? day : -1);
    } else pick(days - column - 1);
  };
  const date = (ago: number) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ago);
    return (d.getMonth() + 1) + "/" + d.getDate();
  };
  const label = () => date(current()) + "  " + series.map(s => s.name + " " + s.values[current()]).join("  ");
  const active = MediaActive();
  let target: ViewRef;
  let shown = false;
  effect(() => {
    if (!focused() || !active() || mediaHidden()) return;
    const bindings = [
      keymap.bind("left", () => move(1), { forFocus: true, repeat: true }),
      keymap.bind("right", () => move(-1), { forFocus: true, repeat: true }),
      keymap.bind("home", () => pick(days - 1), { forFocus: true }),
      keymap.bind("end", () => pick(0), { forFocus: true }),
    ];
    return () => bindings.forEach(remove => remove());
  });
  effect(() => {
    if (heat || mediaHidden() || !active() || reduceMotion() || shown) growth.set(1);
    else void growth.timing(1, { duration: 1000, easing: Easing.out(Easing.poly(4)) });
    shown = true;
    return () => { void growth.stop(); };
  });
  return (
    <View testID={"plot-" + name} role="adjustable" focusable ref={ref => { target = ref; }}
      accessibilityLabel={name} accessibilityHint="用左右方向键逐日查看"
      accessibilityValue={{ min: 1, max: days, now: days - current(), text: label() }}
      accessibilityActions={[{ name: "decrement", label: "前一天" }, { name: "increment", label: "后一天" }]}
      onAccessibilityAction={e => move(e.actionName === "increment" ? -1 : 1)}
      onLayout={e => width.set(e.bounds.size.width)}
      onMouseMove={e => select(e.position.x, e.position.y)} onMouseLeave={() => selected.set(-1)}
      onPress={e => { target.focus(); if (e.clickCount) select(e.position.x, e.position.y); }}
      onFocus={() => { focused.set(true); pick(current()); }} onBlur={() => { focused.set(false); selected.set(-1); }}
      style={{ height, borderRadius: 4 }} focusVisibleStyle={focus()}>
      <Canvas accessibilityElementsHidden style={[fill, { pointerEvents: "none" }]} draw={(cx, box) => {
        const slot = span(box.width);
        const theme = colors();
        cx.font = "11px " + (font() || "sans-serif");
        cx.textBaseline = "middle";
        cx.textAlign = "center";
        if (heat) {
          const line = height / 7;
          cx.fillStyle = theme.navText;
          for (let d = 0; d < 7; d++) cx.fillText("日一二三四五六"[d], 10, line * (d + 0.5));
          const tint = colorScheme() === "dark" ? "#b4e900" : "#86b300";
          for (let i = 0; i < days; i++) {
            const weekday = (today.getDay() - i % 7 + 7) % 7;
            const col = weeks - 1 - Math.floor((i + 6 - today.getDay()) / 7);
            const alpha = cells[i] ? Math.min(1, Math.max(0.05, (cells[i] - floor) / peak)) : 0;
            cx.fillStyle = selected() === i ? theme.accent : tint + Math.round(alpha * 255).toString(16).padStart(2, "0");
            cx.beginPath();
            cx.roundRect(left + col * slot + 2, weekday * line + 2, Math.max(slot - 4, 1), line - 4, 3);
            cx.fill();
          }
          return;
        }
        const bottom = height - 25;
        const spanY = bottom - 10;
        cx.textAlign = "right";
        for (let k = 0; k <= 4; k++) {
          const y = bottom - spanY * k / 4;
          cx.fillStyle = theme.navText;
          cx.fillText(String(k * maximum / 4), left - 5, y);
          cx.fillStyle = theme.divider;
          cx.fillRect(left, Math.round(y), box.width - left - 6, 1);
        }
        const tick = Math.max(1, Math.ceil(44 / slot));
        cx.textAlign = "center";
        cx.fillStyle = theme.navText;
        for (let i = 0; i < days; i += tick) {
          cx.fillText(date(days - 1 - i), Math.min(box.width - 16, left + (i + 0.5) * slot), bottom + 13);
        }
        cx.save();
        cx.translate(0, bottom);
        cx.scale(1, growth);
        for (let day = 0; day < days; day++) {
          const totals = [0, 0];
          const x = left + (days - 1 - day + 0.1) * slot;
          const bar = slot * 0.8 / stacks;
          for (const s of series) {
            const stack = s.stack ?? 0;
            const h = spanY * (s.values[day] || 0) / maximum;
            totals[stack] += h;
            cx.fillStyle = s.color;
            cx.fillRect(x + bar * stack, -totals[stack], bar * 0.9, h);
          }
        }
        cx.restore();
        if (selected() >= 0) {
          cx.fillStyle = theme.navText;
          cx.fillRect(left + (days - 0.5 - selected()) * slot, 10, 1, spanY);
        }
      }} />
      <If when={selected() >= 0}>
        <View accessibilityElementsHidden style={{ position: "absolute", top: 4, left: 20, right: 6, padding: 8,
          borderRadius: 8, backgroundColor: colors().popup, boxShadow: "0 2px 12px rgba(0,0,0,0.2)", pointerEvents: "none" }}>
          <Text style={type(12)}>{label()}</Text>
        </View>
      </If>
    </View>
  );
}

function ChartSection(p: { chart: Chart }) {
  const folded = signal(false);
  return (
    <View style={{ gap: 10 }}>
      <View role="button" testID={"activity-" + p.chart.name} accessibilityLabel={p.chart.name}
        accessibilityState={{ expanded: !folded() }} onPress={() => folded.set(!folded())}
        style={[row, fade(), { minHeight: 40, cursor: "pointer", gap: 8, borderRadius: 8, paddingHorizontal: 8 }]}
        hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
        <Icon name={p.chart.icon} />
        <Text style={[type(15, colors().title, 700), { flex: 1 }]}>{p.chart.name}</Text>
        <Icon name={folded() ? "chevron-down" : "chevron-up"} />
      </View>
      <If when={!folded()}><Plot chart={p.chart} /></If>
    </View>
  );
}

function Activity(p: { app: AppModel; user: User }) {
  const api = p.app.discovery();
  const data = signal<Chart[]>();
  const error = signal("");
  let disposed = false;
  cleanup(() => { disposed = true; });
  async function read() {
    error.set("");
    const width = contentWidth() - 2 * inset();
    const days = width > 700 ? 350 : width < 400 ? 70 : 175;
    const id = p.user.id;
    try {
      const [notes, following, pv] = await Promise.all([api.notesChart(id, days), api.followChart(id), api.views(id)]);
      if (!disposed) data.set(activityCharts(notes, following, pv));
    } catch (e) {
      if (!disposed) error.set(e instanceof Error ? e.message : "加载失败");
    }
  }
  void read();
  return (
    <If when={!error()} else={<Empty icon="cloud-off" label={error()} action="重试" onPress={read} />}>
      <If when={data()} else={<Loading />}>
        {charts => (
          <Scroll testID="user-activity" smoothWheel scrollbar={scrollbar()} style={{ flex: 1 }}
            contentStyle={{ gap: 16, paddingVertical: 24, paddingHorizontal: inset() }}>
            <Each of={charts()} key={chart => chart.name}>{chart => <ChartSection chart={chart()} />}</Each>
          </Scroll>
        )}
      </If>
    </If>
  );
}

export function Stats(p: { app: AppModel; page: StatsPage }) {
  const user = signal<Profile>();
  const error = signal("");
  let disposed = false;
  cleanup(() => { disposed = true; });
  async function load() {
    error.set("");
    try {
      const current = p.page.username ? await p.app.discovery().profile(p.page.username, p.page.host) : p.app.account();
      if (!disposed && current) user.set(current);
      else if (!disposed) error.set("请先登录");
    } catch (e) {
      if (!disposed) error.set(e instanceof Error ? e.message : "加载失败");
    }
  }
  void load();
  return (
    <If when={!error()} else={<Empty icon="cloud-off" label={error()} action="重试" onPress={load} />}>
      <If when={user()} else={<Loading />}>
        {profile => (
          <View style={{ flex: 1 }}>
            <If when={p.page.username}><ProfileTabs app={p.app} user={profile()} section={p.page.section} /></If>
            <If when={p.page.section === "activity"} else={
              <Achievements app={p.app} user={profile()} showLocked={!p.page.username} />
            }>
              <Activity app={p.app} user={profile()} />
            </If>
          </View>
        )}
      </If>
    </If>
  );
}
