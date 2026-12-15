// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Canvas, cleanup, computed, createAnimatedValue, List, Scroll, signal, Text, View, windowSize } from "nsh";
import type { AppModel } from "../app/model";
import type { Note } from "../camp";
import type { NotesChart } from "../camp/discovery";
import type { DeckColumn } from "../app/interface";
import type { TimelineOptions, TimelineSource } from "../platform/widgets";
import { Button, ControlPrefix, Empty, Icon, Loading, MenuAction } from "../ui/control";
import { MediaActive } from "../ui/media";
import { Popup } from "../ui/Popup";
import { center, colors, fade, fill, focus, row, scrollbar, type } from "../ui/theme";
import { columnTargets, DeckFeed, type ColumnTarget } from "./DeckFeed";
import { NoteCard } from "./NoteCard";
import { NewNotes } from "./StreamingTimeline";
import { Retry, widgetQuery } from "./WidgetsData";

const basic: Record<TimelineSource, string> = { home: "首页", local: "本地", list: "列表", antenna: "天线" };
const icons = { home: "home", local: "world", list: "list", antenna: "antenna" } as const;
const timeline = (app: AppModel): TimelineOptions => app.widgetOptions().timeline ?? { src: "home", height: 300 };
const local = (app: AppModel) => app.account()?.policies?.ltlAvailable !== false;
const column = (src: TimelineSource, target = ""): DeckColumn => ({
  type: src === "list" || src === "antenna" ? src : "tl", target: target || src, id: "widget", width: 316,
});

function Targets(p: { app: AppModel; close(): void }) {
  const nested = signal<"list" | "antenna" | undefined>();
  const entries = signal<ColumnTarget[]>();
  const failed = signal(false);
  let disposed = false;
  cleanup(() => { disposed = true; });
  async function show(src: "list" | "antenna") {
    failed.set(false);
    entries.set(undefined);
    nested.set(src);
    try {
      const rows = await columnTargets(p.app, column(src));
      if (!disposed && src === nested()) entries.set(rows);
    } catch { if (!disposed && src === nested()) failed.set(true); }
  }
  function select(src: TimelineSource, item?: ColumnTarget) {
    const prefs = p.app.widgetOptions();
    p.app.setWidgetOptions({ ...prefs, timeline: { src, height: timeline(p.app).height, target: item?.id, name: item?.name } });
    p.close();
  }
  return (
    <Scroll scrollbar={scrollbar()} style={{ maxHeight: Math.min(360, windowSize().height - 140) }}>
      <If when={nested()} else={
        <Each of={Object.keys(basic) as TimelineSource[]} key={src => src}>{src => (
          <MenuAction label={basic[src()]} testID={"widget-source-" + src()} icon={icons[src()]}
            disabled={src() === "local" && !local(p.app)} active={timeline(p.app).src === src()} onPress={() => {
              const value = src();
              if (value === "list" || value === "antenna") void show(value);
              else select(value);
            }} />
        )}</Each>
      }>{src => (
        <View>
          <MenuAction label={basic[src()]} icon="arrow-left" onPress={() => nested.set(undefined)} />
          <If when={entries()} else={<Retry failed={failed()} retry={() => void show(src())} />}>
            <If when={entries()?.length === 0}><Text style={[type(13), { padding: 12 }]}>无</Text></If>
            <Each of={entries()} key={item => item.id}>{item => (
              <MenuAction label={item().name} testID={"widget-source-" + item().id} active={timeline(p.app).target === item().id}
                onPress={() => select(src(), item())} />
            )}</Each>
          </If>
        </View>
      )}</If>
    </Scroll>
  );
}

export function TimelinePicker(p: { app: AppModel }) {
  const source = () => timeline(p.app);
  const title = () => source().name || basic[source().src];
  return (
    <Popup trigger={toggle => (
      <View role="button" testID="widget-source" accessibilityLabel={title()} style={[row, fade(), { gap: 7, cursor: "pointer", height: 35 }]}
        onPress={toggle} focusVisibleStyle={focus()} hoverStyle={{ opacity: 0.7 }}>
        <Icon name={icons[source().src]} size={15} color={colors().title} />
        <Text style={[type(11.5, colors().title, 600), { numberOfLines: 1, flexShrink: 1 }]}>{title()}</Text>
        <Icon name="chevron-down" size={14} />
      </View>
    )}>{close => <Targets app={p.app} close={close} />}</Popup>
  );
}

function NoteRows(p: { app: AppModel; rows: Note[] }) {
  const app = p.app;
  const active = MediaActive();
  return (
    <ControlPrefix.Provider value={() => "widget-tl-"}>
      <List testID="widget-primary-feed" each={p.rows}
        keyExtractor={note => note.id} estimatedItemSize={170} style={{ flex: 1 }} scrollbar={scrollbar()} smoothWheel
        onLoadMore={() => { if (active() && app.ui().infiniteScroll && app.hasMore()) app.loadMore(); }}
        empty={() => <If when={app.loading()} else={<Empty icon="pencil" label="没有帖子" />}><Loading /></If>}
        footer={() => <If when={app.hasMore()}>
          <Button flat label="查看更多" busy={app.loadingMore()} onPress={app.loadMore} />
        </If>}>
        {note => <View style={{ borderBottomWidth: 0.5, borderBottomColor: colors().divider }}><NoteCard app={app} note={note()} compact /></View>}
      </List>
      <NewNotes count={app.pendingCount()} testID="widget-tl-new" onPress={app.revealNew} />
    </ControlPrefix.Provider>
  );
}

export function TimelineWidget(p: { app: AppModel }) {
  const src = () => timeline(p.app);
  return (
    <If when={src().src !== "local" || local(p.app)} else={
      <View style={[center, { flex: 1, gap: 8 }]}>
        <Text style={type(14, colors().title, 700)}>时间线已禁用</Text>
        <Text style={type(13)}>您不能在当前角色使用时间线。</Text>
      </View>
    }>
      <If when={src().src === p.app.timeline()} else={
        <Each of={[src()]} key={v => v.src + ":" + v.target}>{item => <DeckFeed app={p.app} column={column(item().src, item().target)} />}</Each>
      }>
        <NoteRows app={p.app} rows={p.app.notes()} />
      </If>
    </If>
  );
}

export function activityDays(data: NotesChart, date: Date) {
  const { normal, reply, renote } = data.diffs;
  const totals = normal.map((item, i) => item + (reply[i] || 0) + (renote[i] || 0));
  const peak = Math.max(1, ...totals);
  let week = 20;
  const days = totals.map((total, i) => {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() - i);
    const weekday = d.getDay();
    const size = Math.min(1, total * 2 / peak);
    const hue = weekday === 0 || weekday === 6 ? 275 : 170;
    const day = { week, weekday, size, total, label: d.getFullYear() + "/" + (d.getMonth() + 1) + "/" + d.getDate(),
      color: "hsl(" + hue + "," + size * 100 + "%," + (15 + (1 - size) * 80) + "%)" };
    if (weekday === 0) week--;
    return day;
  });
  return { days, peak, series: [normal, reply, renote, totals] };
}

function Graph(p: { data: NotesChart; line: boolean }) {
  const data = activityDays(p.data, new Date());
  const x = createAnimatedValue(0);
  const y = createAnimatedValue(0);
  const zoom = signal(1);
  const start = signal(0);
  const width = signal(286);
  const hover = signal("");
  const date = () => hover() || data.days[0]?.label || "活动";
  const palette = ["#41ddde", "#f7796c", "#a1de41", "#555555"];
  return (
    <View role="image" accessibilityLabel={date()} testID={p.line ? "widget-activity-chart" : "widget-activity-calendar"}
      style={{ flex: 1, margin: p.line ? 0 : 16, overflow: "hidden", cursor: p.line ? "move" : "default" }}
      onLayout={e => width.set(e.bounds.size.width)} tooltip={<Text style={[type(12), { padding: 6, backgroundColor: colors().popup }]}>{date()}</Text>}
      onMouseMove={e => {
        if (p.line) return;
        const week = Math.floor(e.position.x * 21 / width());
        const weekday = Math.floor(e.position.y * 21 / width());
        const day = data.days.find(d => d.week === week && d.weekday === weekday);
        hover.set(day ? day.label + " · " + day.total : "");
      }} onMouseLeave={() => hover.set("")} pan={p.line ? { x, y } : undefined}
      onPanEnd={e => {
        x.set(0); y.set(0);
        if (e.cancelled || !p.line) return;
        const next = Math.max(1, zoom() - e.translation.y / 20);
        zoom.set(next);
        start.set(Math.max(0, Math.min(data.days.length * (next - 1), start() - e.translation.x * 147 / width())));
      }}>
      <Canvas style={fill} draw={(cx, size) => {
        if (p.line) {
          cx.lineWidth = size.width / 147;
          data.series.forEach((values, series) => {
            cx.beginPath();
            cx.strokeStyle = palette[series];
            if (series === 3) cx.setLineDash([size.width / 73.5, size.width / 73.5]);
            for (let i = 0; i < values.length; i++) {
              const at = (i * zoom() - start()) / 147 * size.width;
              const h = (1 - values[values.length - 1 - i] / data.peak) * size.height;
              if (i) cx.lineTo(at, h);
              else cx.moveTo(at, h);
            }
            cx.stroke();
          });
        } else {
          const d = Math.min(size.width / 21, size.height / 7);
          data.days.forEach((day, i) => {
            if (day.week < 0) return;
            const x = (day.week + 0.5) * d;
            const y = (day.weekday + 0.5) * d;
            if (day.size) {
              cx.beginPath();
              cx.arc(x, y, day.size * d / 2, 0, Math.PI * 2);
              cx.fillStyle = day.color;
              cx.fill();
            }
            if (!i) {
              cx.beginPath();
              cx.arc(x, y, d * 0.45, 0, Math.PI * 2);
              cx.strokeStyle = "#f73520";
              cx.lineWidth = d * 0.1;
              cx.stroke();
            }
          });
        }
      }} />
    </View>
  );
}

export function Activity(p: { app: AppModel }) {
  const { value, failed, retry } = widgetQuery(() => p.app.discovery().notesChart(p.app.account()!.id, 7 * 21));
  const chart = computed(() => p.app.widgetOptions().activity?.view === 1);
  return (
    <If when={value()} else={<Retry failed={failed()} retry={retry} />}>{rows => (
      <Graph data={rows()} line={chart()} />
    )}</If>
  );
}
