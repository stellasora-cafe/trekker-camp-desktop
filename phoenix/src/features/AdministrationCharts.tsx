// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import {
  Canvas, colorScheme, computed, createAnimatedValue, Easing, effect, keymap, signal, Text, View, type ViewRef,
} from "nsh";
import type { Retention } from "../camp/instance";
import { mediaHidden } from "../ui/media";
import { reduceMotion } from "../ui/preferences";
import { colors, fill, focus, font, sheet, type } from "../ui/theme";
import { Choice, dataset, Status } from "./AccountSettingsControls";
import type { Panel } from "./AdministrationControls";
import { Load } from "./InstanceControls";
import { visitorBars } from "./VisitorChart";

const short = (date: Date) => (date.getMonth() + 1) + "/" + date.getDate();
const dateLabel = (date: Date, separator: string) => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  .map(n => String(n).padStart(2, "0")).join(separator);
export const heatWeeks = (width: number) => width > 700 ? 50 : width < 400 ? 10 : 25;
export const retentionDays = (width: number) => width > 600 ? 10 : width < 400 ? 5 : 7;
type Cell = { col: number; row: number; date: string; text: string; value: number; alpha?: number; write?: number };
type Graph = {
  cells: Cell[]; cols: number; rows: number; left: number; right: number; top: number; bottom: number;
  ratio: number; x: string[]; y: string[]; max?: number; step?: number;
};

export function heatGraph(values: number[], weeks: number, today: Date): Graph {
  const data = values.slice(0, weeks * 7);
  const peak = data.slice().sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0) / 3;
  const min = Math.max(0, Math.min(...data) - 1);
  const day = (ago: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - ago);
  const cols = weeks + (today.getDay() === 6 ? 0 : 1);
  const cells = data.map((value, ago) => {
    const date = day(ago);
    return {
      col: cols - 1 + Math.floor((today.getDay() - ago) / 7), row: date.getDay(), date: dateLabel(date, "-"),
      text: String(value), value, alpha: value && peak ? Math.min(1, Math.max(0.05, (value - min) / peak)) : 0,
    };
  }).reverse();
  return { cells, cols, rows: 7, left: 8, right: 25, top: 0, bottom: 23,
    ratio: weeks === 50 ? 6 : weeks === 10 ? 1.8 : 3.2,
    x: Array.from({ length: cols }, (_, i) => short(day(today.getDay() + (cols - 1 - i) * 7))),
    y: ["", "Mon", "", "Wed", "", "Fri", ""] };
}

export function retentionGraph(records: Retention[], days: number): Graph {
  const rows = records.slice(0, days + 1).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const cells: Cell[] = [];
  for (const [row, cohort] of rows.entries()) {
    const dates = Object.keys(cohort.data).sort((a, b) => Date.parse(a) - Date.parse(b)).slice(0, days);
    const counts = [cohort.users, ...dates.map(key => cohort.data[key])];
    for (const [col, value] of counts.entries()) {
      const date = dateLabel(new Date(Date.parse(cohort.createdAt) + col * 86400000), "/");
      const alpha = cohort.users ? value / cohort.users : 0;
      const rate = cohort.users ? Math.round(100 * alpha) : "-";
      cells.push({ col, row, date, text: "Active: " + value + " (" + rate + "%)", value, alpha });
    }
  }
  return { cells, cols: days + 1, rows: rows.length, left: 40, right: 0, top: 40, bottom: 0, ratio: 2,
    x: Array.from({ length: days + 1 }, (_, i) => String(i)), y: rows.map(r => short(new Date(r.createdAt))) };
}

export function activeGraph(read: number[], write: number[], today: Date): Graph {
  const counts = read.slice(0, 7);
  const { days } = visitorBars(counts, today);
  const { max, step } = visitorBars(counts.map((v, i) => Math.max(v, write[i] ?? 0)), today);
  const cells = days.map(({ date, count }, col) => {
    const written = write[days.length - 1 - col] ?? 0;
    return { col, row: 0, date, value: count, write: written, text: "Read: " + count + "   Write: " + written };
  });
  return { cells, cols: cells.length, rows: 1, left: 14 + max.toLocaleString().length * 7, right: 8, top: 9,
    bottom: 26, ratio: 2.5, x: days.map(day => day.date), y: [], max, step };
}

function Chart(p: { id: string; name: string; graph: Graph }) {
  const width = signal(360);
  const selected = signal(-1);
  const focused = signal(false);
  const g = computed(() => p.graph);
  const last = () => g().cells.length - 1;
  const index = () => selected() < 0 ? last() : Math.min(last(), selected());
  const current = () => g().cells[index()];
  const dx = (w: number) => Math.max(1, w - g().left - g().right) / Math.max(1, g().cols);
  const dy = (h: number) => Math.max(1, h - g().top - g().bottom) / Math.max(1, g().rows);
  const move = (step: number) => selected.set(Math.max(0, Math.min(last(), index() + step)));
  const clear = () => selected.set(-1);
  function point(x: number, y: number) {
    const col = Math.floor((x - g().left) / dx(width()));
    const row = Math.floor((y - g().top) / dy(width() / g().ratio));
    selected.set(g().max ? Math.min(last(), Math.max(0, col)) : g().cells.findIndex(cell => cell.col === col && cell.row === row));
  }
  let target: ViewRef;
  effect(() => {
    if (!focused() || mediaHidden()) return;
    const bindings = [
      keymap.bind("left", () => move(-1), { forFocus: true, repeat: true }),
      keymap.bind("right", () => move(1), { forFocus: true, repeat: true }),
      keymap.bind("home", () => selected.set(0), { forFocus: true }),
      keymap.bind("end", () => selected.set(last()), { forFocus: true }),
      keymap.bind("escape", clear, { forFocus: true }),
    ];
    return () => bindings.forEach(unbind => unbind());
  });
  const growth = createAnimatedValue(0);
  let mounted = false;
  effect(() => {
    if (mediaHidden()) clear();
    if (mounted || mediaHidden() || reduceMotion()) growth.set(1);
    else void growth.timing(1, { duration: 1000, easing: Easing.out(Easing.poly(4)) });
    mounted = true;
    return () => { void growth.stop(); };
  });
  const retention = p.id === "admin-retention";
  return <View testID={p.id} role="adjustable" focusable ref={ref => { target = ref; }}
    accessibilityLabel={p.name} accessibilityValue={{ min: 1, max: Math.max(1, last() + 1), now: Math.max(1, index() + 1),
      text: current() ? current().date + " " + current().text : "" }}
    accessibilityActions={[{ name: "decrement", label: "上一个" }, { name: "increment", label: "下一个" }]}
    onAccessibilityAction={e => move(e.actionName === "increment" ? 1 : -1)}
    onLayout={e => width.set(e.bounds.size.width)} onMouseMove={e => point(e.position.x, e.position.y)}
    onPress={e => { target.focus(); if (e.clickCount) point(e.position.x, e.position.y); else selected.set(index()); }}
    onMouseLeave={clear} onFocus={() => { focused.set(true); selected.set(index()); }}
    onBlur={() => { focused.set(false); clear(); }} focusVisibleStyle={focus()}
    style={{ width: "100%", aspectRatio: g().ratio }}>
    <Canvas accessibilityElementsHidden style={[fill, { pointerEvents: "none" }]} draw={(cx, box) => {
      const graph = g();
      const w = dx(box.width);
      const h = dy(box.height);
      const bottom = box.height - graph.bottom;
      const x = (i: number) => graph.left + (i + 0.5) * w;
      const y = (i: number) => graph.top + (i + 0.5) * h;
      cx.font = "11px " + (font() || "sans-serif");
      cx.fillStyle = colors().navText;
      cx.textBaseline = "middle";
      cx.textAlign = "center";
      if (retention) cx.fillText("Days later", box.width / 2, 8);
      const interval = retention ? 1 : Math.max(1, Math.ceil(39 / w));
      for (let i = 0; i < graph.cols; i += interval) {
        cx.fillText(graph.x[i], Math.max(17, Math.min(x(i), box.width - 17)), retention ? 28 : bottom + 14);
      }
      if (graph.max && graph.step) {
        cx.textAlign = "right";
        for (let v = 0; v <= graph.max; v += graph.step) {
          const at = bottom - h * v / graph.max;
          cx.fillStyle = colors().navText;
          cx.fillText(v.toLocaleString(), graph.left - 8, at);
          cx.fillStyle = colors().divider;
          cx.fillRect(graph.left, Math.round(at), box.width - graph.left - graph.right, 1);
        }
        cx.save();
        cx.translate(0, bottom);
        cx.scale(1, growth);
        for (const cell of graph.cells) {
          for (const side of [-1, 1]) {
            const height = h * (side < 0 ? cell.value : cell.write ?? 0) / graph.max;
            if (!height) continue;
            cx.fillStyle = side < 0 ? "#3498db" : "#2ecc71";
            cx.beginPath();
            cx.roundRect(x(cell.col) + w * (side / 8 - 0.0875), -height, w * 0.175, height, [4, 4, 0, 0]);
            cx.fill();
          }
        }
        cx.restore();
        if (selected() >= 0 && current()) {
          cx.fillStyle = colorScheme() === "dark" ? "#ffffff33" : "#00000033";
          cx.fillRect(x(current().col), graph.top, 1, h);
        }
      } else {
        cx.font = "9px " + (font() || "sans-serif");
        graph.y.forEach((label, i) => { if (label) cx.fillText(label, retention ? 17 : box.width - 11, y(i)); });
        cx.fillStyle = colorScheme() === "dark" ? "#b4e900" : "#86b300";
        const cw = Math.max(1, w - (retention ? 12 : 4));
        const ch = Math.max(1, h - (retention ? 8 : 4));
        for (const cell of graph.cells) {
          if (!cell.alpha) continue;
          cx.save();
          cx.globalAlpha = Math.min(1, cell.alpha);
          cx.translate(x(cell.col), y(cell.row));
          cx.scale(growth, growth);
          cx.beginPath();
          cx.roundRect(-cw / 2, -ch / 2, cw, ch, 3);
          cx.fill();
          cx.restore();
        }
      }
    }} />
    <If when={selected() >= 0 ? current() : undefined}>{item =>
      <View testID={p.id + "-value"} accessibilityElementsHidden style={{ position: "absolute", pointerEvents: "none",
        top: item().row > g().rows / 2 ? 0 : Math.max(0, width() / g().ratio - 48),
        left: Math.max(0, Math.min(width() - 166, g().left + dx(width()) * (item().col + 0.5) - 83)),
        width: 166, backgroundColor: colors().popup, borderRadius: 8, alignItems: "center", paddingVertical: 5,
        boxShadow: "0 2px 12px rgba(0,0,0,0.2)" }}>
        <Text style={type(12, colors().title, 700)}>{item().date}</Text>
        <Text style={type(12)}>{item().text}</Text>
      </View>
    }</If>
  </View>;
}

export function Active(p: Panel) {
  const source = dataset(p.s, p.s.admin.active);
  return <View style={{ ...sheet(), padding: 20 }}>
    <Status source={source} />
    <If when={source.value()}>{data =>
      <Chart id="admin-active" name="Active users" graph={activeGraph(data().read, data().write ?? [], new Date())} />
    }</If>
  </View>;
}

export function Heatmap(p: Panel) {
  const source = signal<"active-users" | "notes">("active-users");
  const weeks = signal(0);
  const api = p.s.app.instance();
  return <View style={{ ...sheet(), padding: 20, gap: 12 }}>
    <Choice id="admin-heat-source" hiddenLabel label="Heatmap" value={source()}
      options={{ "active-users": "Active users", notes: "Notes" }}
      change={value => source.set(value === "notes" ? value : "active-users")} />
    <View onLayout={e => weeks.set(heatWeeks(e.bounds.size.width))} style={{ minHeight: 50 }}>
      <Each of={weeks() ? [{ kind: source(), count: weeks() }] : []} key={item => item.kind + item.count}>{item =>
        <Load read={() => api.heatmap(item().kind, item().count)}>{values =>
          <Chart id="admin-heat" name="Heatmap" graph={heatGraph(values, item().count, new Date())} />
        }</Load>
      }</Each>
    </View>
  </View>;
}

export function Retained(p: Panel) {
  const days = signal(7);
  const data = dataset(p.s, p.s.app.instance().retention);
  const graph = computed(() => retentionGraph(data.value() ?? [], days()));
  return <View style={{ ...sheet(), padding: 20 }}>
    <Status source={data} />
    <View onLayout={e => days.set(retentionDays(e.bounds.size.width))}>
      <If when={data.value()}><Chart id="admin-retention" name="Retention rate" graph={graph()} /></If>
    </View>
  </View>;
}
