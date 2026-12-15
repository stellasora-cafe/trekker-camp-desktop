// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Canvas, computed, createAnimatedValue, Easing, effect, keymap, reduceMotion, Scroll, signal, Text, View, windowSize } from "nsh";
import type { AppModel } from "../app/model";
import { chartNames, type ChartName, type Period, type Retention, type Series } from "../camp/instance";
import { Empty, Icon, MenuAction } from "../ui/control";
import { MediaActive, mediaHidden } from "../ui/media";
import { Popup } from "../ui/Popup";
import { colors, contentWidth, fade, fill, focus, font, row, scrollbar, sheet, type } from "../ui/theme";
import { Plot } from "./DiscoveryStats";
import { Fold, Load, Reader } from "./InstanceControls";
import { inset } from "./Reading";

function Select<T extends string>(p: { id: string; labels: Record<T, string>; selected: T; choose(key: T): void }) {
  return (
    <View style={{ flex: 1 }}>
      <Popup width={Math.min(248, windowSize().width - 44)} trigger={toggle => (
        <View role="button" testID={p.id} accessibilityLabel={p.labels[p.selected]} onPress={toggle}
          style={[row, fade(), { gap: 8, borderRadius: 8, paddingHorizontal: 14, height: 44, cursor: "pointer",
            backgroundColor: colors().panel, borderColor: colors().border, borderWidth: 1 }]}
          hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
          <Text style={[type(14), { flex: 1, numberOfLines: 1 }]}>{p.labels[p.selected]}</Text>
          <Icon name="chevron-down" size={16} />
        </View>
      )}>
        {close => (
          <Scroll scrollbar={scrollbar()} style={{ maxHeight: Math.min(400, windowSize().height - 180) }}>
            <Each of={Object.keys(p.labels) as T[]} key={key => key}>
              {key => <MenuAction icon="chart-line" testID={p.id + "-" + key()} label={p.labels[key()]}
                active={key() === p.selected} onPress={() => { const item = key(); close(); p.choose(item); }} />}
            </Each>
          </Scroll>
        )}
      </Popup>
    </View>
  );
}

const axisStart = 58;
const graphHeight = 258;
const periods = { hour: "每小时", day: "每天" };
const heatNames = { "active-users": "Active Users", notes: "Notes" };
const percent = (value: number) => Math.round(value * 10) / 10 + "%";

function Lines(p: { series: Series[]; span: Period | "cohort"; heading: string; bytes?: boolean }) {
  const current = new Date();
  const data = p.series.filter(item => item.values.length);
  if (!data.length) return <Empty icon="chart-dots" label="无" />;
  const length = Math.max(...data.map(item => item.values.length));
  const hidden = signal(new Set<string>());
  const showing = computed(() => data.filter(entry => !hidden().has(entry.label)));
  const index = signal(-1);
  const width = signal(450);
  const spacing = (w: number) => Math.max(1, w - axisStart - 18) / Math.max(1, length - 1);
  const point = (x: number) => index.set(Math.max(0, Math.min(length - 1, Math.round((x - axisStart) / spacing(width())))));
  const position = () => index() < 0 ? length - 1 : index();
  const stamp = (i: number) => {
    if (p.span === "cohort") return "+" + i;
    const ago = length - 1 - i;
    const d = p.span === "day" ? new Date(current.getFullYear(), current.getMonth(), current.getDate() - ago) :
      new Date(current.getTime() - ago * 3600000);
    return (d.getMonth() + 1) + "/" + d.getDate() + (p.span === "hour" ? " " + d.getHours() + ":00" : "");
  };
  function display(value: number) {
    if (p.span === "cohort") return percent(value);
    if (!p.bytes) return value.toLocaleString();
    const unit = value === 0 ? 0 : Math.max(0, Math.min(4, Math.floor(Math.log(Math.abs(value)) / Math.log(1024))));
    return Math.round(value * 10 / 1024 ** unit) / 10 + ["B", "K", "M", "G", "T"][unit];
  }
  function label() {
    const i = position();
    const details = showing().map(s => {
      const value = s.values[p.span === "cohort" ? i : length - i - 1];
      return value == null ? "" : s.label + " " + display(value);
    });
    return stamp(i) + "  " + details.filter(Boolean).join("  ");
  }
  function toggle(name: string) {
    const set = new Set(hidden());
    if (set.has(name)) set.delete(name);
    else set.add(name);
    hidden.set(set);
  }
  const active = MediaActive();
  const focused = signal(false);
  const growth = createAnimatedValue(0);
  let seen = false;
  effect(() => {
    if (reduceMotion() || !active() || mediaHidden() || seen) growth.set(1);
    else void growth.timing(1, { duration: 1000, easing: Easing.out(Easing.poly(4)) });
    seen = true;
    return () => { void growth.stop(); };
  });
  const move = (step: number) => index.set(Math.min(length - 1, Math.max(0, position() + step)));
  effect(() => {
    if (!focused() || !active() || mediaHidden()) return;
    const keys = [
      keymap.bind("left", () => move(-1), { forFocus: true, repeat: true }),
      keymap.bind("right", () => move(1), { forFocus: true, repeat: true }),
      keymap.bind("home", () => index.set(0), { forFocus: true }),
      keymap.bind("end", () => index.set(length - 1), { forFocus: true }),
    ];
    return () => keys.forEach(remove => remove());
  });
  return (
    <View style={[sheet(), { gap: 10, padding: 10 }]}>
      <If when={p.span !== "cohort"}>
        <View style={[row, { gap: 8, flexWrap: "wrap", justifyContent: "center" }]}>
          <Each of={data} key={entry => entry.label}>
            {entry => (
              <View role="button" accessibilityLabel={entry().label} accessibilityState={{ selected: !hidden().has(entry().label) }}
                testID={"series-" + entry().label} onPress={() => toggle(entry().label)}
                style={[row, fade(), { gap: 6, cursor: "pointer", opacity: hidden().has(entry().label) ? 0.35 : 1 }]}
                focusVisibleStyle={focus()}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: entry().color }} />
                <Text style={type(12)}>{entry().label}</Text>
              </View>
            )}
          </Each>
        </View>
      </If>
      <View testID={p.span === "cohort" ? "retention-lines" : "instance-chart"} role="adjustable" focusable
        accessibilityLabel={p.heading} accessibilityValue={{ min: 1, max: length, now: position() + 1, text: label() }}
        accessibilityActions={[{ name: "decrement", label: "上一个" }, { name: "increment", label: "下一个" }]}
        onAccessibilityAction={e => move(e.actionName === "increment" ? 1 : -1)}
        onLayout={e => width.set(e.bounds.size.width)} onMouseMove={e => point(e.position.x)} onMouseLeave={() => index.set(-1)}
        onFocus={() => { focused.set(true); index.set(position()); }} onBlur={() => { focused.set(false); index.set(-1); }}
        onPress={e => { if (e.clickCount) point(e.position.x); }} focusVisibleStyle={focus()}
        style={{ height: graphHeight, overflow: "hidden" }}>
        <Canvas accessibilityElementsHidden style={[fill, { pointerEvents: "none" }]} draw={(cx, box) => {
          const items = showing();
          const top = Math.max(1, ...items.map(s => Math.max(...s.values)));
          const low = Math.min(0, ...items.map(s => Math.min(...s.values)));
          const target = (top - low) / 5;
          const unit = 10 ** Math.max(0, Math.floor(Math.log10(target)));
          const step = Math.ceil(target / unit) * unit;
          const high = Math.ceil(top / step) * step;
          const bottom = Math.floor(low / step) * step;
          const size = graphHeight - 42;
          const y = (v: number) => 10 + size * (high - v) / (high - bottom);
          const x = (i: number) => axisStart + spacing(box.width) * i;
          cx.font = "11px " + (font() || "sans-serif");
          cx.textBaseline = "middle";
          cx.textAlign = "right";
          for (let v = bottom; v <= high; v += step) {
            cx.fillStyle = colors().divider;
            cx.fillRect(axisStart, Math.round(y(v)), Math.max(1, box.width - axisStart - 12), 1);
            cx.fillStyle = colors().navText;
            cx.fillText(display(v), axisStart - 6, y(v), axisStart - 6);
          }
          cx.textAlign = "center";
          const tick = Math.max(1, Math.ceil((p.span === "hour" ? 88 : 52) / spacing(box.width)));
          for (let i = 0; i < length; i += tick) cx.fillText(stamp(i), Math.min(x(i), box.width - 36), graphHeight - 14);
          cx.save();
          cx.translate(0, y(0));
          cx.scale(1, growth);
          for (const item of items) {
            const series = p.span === "cohort" ? item.values : item.values.slice().reverse();
            const start = p.span === "cohort" ? 0 : length - series.length;
            cx.beginPath();
            cx.moveTo(x(start), y(series[0]) - y(0));
            for (let j = 1; j < series.length; j++) cx.lineTo(x(start + j), y(series[j]) - y(0));
            cx.strokeStyle = item.color;
            cx.lineWidth = 2;
            cx.lineJoin = "round";
            cx.stroke();
            if (!item.line) {
              cx.lineTo(x(start + series.length - 1), 0);
              cx.lineTo(x(start), 0);
              cx.fillStyle = item.color + "19";
              cx.fill();
            }
          }
          cx.restore();
        }} />
        <If when={index() >= 0}>
          <View accessibilityElementsHidden style={{ ...fill, pointerEvents: "none" }}>
            <View style={{ position: "absolute", left: axisStart + spacing(width()) * position(), top: 8, bottom: 28, width: 1,
              backgroundColor: colors().navText }} />
            <View style={{ position: "absolute", top: 8, left: 32, right: 12, padding: 10, borderRadius: 8,
              backgroundColor: colors().popup, boxShadow: "0 2px 12px rgba(0,0,0,0.2)" }}>
              <Text style={[type(12), { numberOfLines: 10 }]}>{label()}</Text>
            </View>
          </View>
        </If>
      </View>
    </View>
  );
}

export function cohortData(records: Retention[]) {
  return records.filter(record => record.users > 0).map(record => {
    const values = Object.keys(record.data).sort().map(day => record.data[day]);
    return { label: record.createdAt.slice(0, 10), users: record.users, counts: [record.users, ...values],
      rates: [100, ...values.map(n => n * 100 / record.users)] };
  });
}

function Retained(p: { records: Retention[] }) {
  const data = cohortData(p.records);
  if (!data.length) return <Empty icon="chart-dots" label="无" />;
  const width = () => contentWidth() - inset() * 2;
  const days = () => width() > 700 ? 10 : width() < 400 ? 5 : 7;
  const size = () => Math.min(days() + 1, data.length);
  const current = signal("");
  const lines = data.map((item, index) => ({
    label: item.label, values: item.rates, line: true,
    color: colors().accent.slice(0, 7) + Math.max(25, Math.round(255 - 255 * index / data.length)).toString(16).padStart(2, "0"),
  }));
  function inspect(x: number, y: number) {
    const i = Math.floor((y - 22) / 23);
    const step = Math.floor((x - 82) / Math.max(1, (width() - 110) / (days() + 1)));
    const item = data[i];
    current.set(item && item.rates[step] != null ? item.label + "  +" + step + "  " + item.counts[step] + "  " + percent(item.rates[step]) : "");
  }
  return (
    <View style={{ gap: 12 }}>
      <View style={[sheet(), { padding: 10 }]}>
        <View testID="retention-heat" role="image" accessibilityLabel="Retention rate"
          onMouseMove={e => inspect(e.position.x, e.position.y)} onMouseLeave={() => current.set("")}
          style={{ height: size() * 23 + 22 }}>
          <Canvas style={[fill, { pointerEvents: "none" }]} draw={(cx, box) => {
            const dx = Math.max(1, (box.width - 86) / (days() + 1));
            const tint = colors().accent.slice(0, 7);
            cx.font = "11px " + (font() || "sans-serif");
            cx.textBaseline = "middle";
            cx.textAlign = "center";
            cx.fillStyle = colors().navText;
            for (let k = 0; k <= days(); k++) cx.fillText("+" + k, 82 + (k + 0.5) * dx, 10);
            for (let i = 0; i < size(); i++) {
              const row = data[i];
              cx.fillStyle = colors().navText;
              cx.fillText(row.label, 40, 33 + i * 23, 78);
              for (let k = 0; k <= days() && k < row.rates.length; k++) {
                const alpha = Math.max(0, Math.min(255, Math.round(255 * row.rates[k] / 100)));
                cx.fillStyle = tint + alpha.toString(16).padStart(2, "0");
                cx.beginPath();
                cx.roundRect(84 + k * dx, 24 + i * 23, Math.max(1, dx - 4), 19, 3);
                cx.fill();
              }
            }
          }} />
        </View>
        <Text style={[type(12, colors().navText), { textAlign: "center" }]}>{current() || " "}</Text>
      </View>
      <Lines series={lines} heading="Retention rate" span="cohort" />
    </View>
  );
}

export function Charts(p: { app: AppModel }) {
  const api = p.app.instance();
  const src = signal<ChartName>("active-users");
  const span = signal<Period>("hour");
  const heat = signal<keyof typeof heatNames>("active-users");
  const weeks = () => {
    const w = contentWidth() - inset() * 2;
    return w > 700 ? 50 : w < 400 ? 10 : 25;
  };
  return (
    <Reader id="instance-charts-view">
      <Fold id="chart-main" label="Chart">
        <View style={[row, { gap: 10 }]}>
          <Select id="chart-src" labels={chartNames} selected={src()} choose={value => src.set(value)} />
          <View style={{ width: 118, height: 44 }}>
            <Select id="chart-span" labels={periods} selected={span()} choose={value => span.set(value)} />
          </View>
        </View>
        <Each of={[{ src: src(), span: span() }]} key={item => item.src + item.span}>
          {option => (
            <Load read={() => api.chart(option().src, option().span)}>
              {items => <Lines series={items} heading={chartNames[option().src]} span={option().span} bytes={option().src === "drive"} />}
            </Load>
          )}
        </Each>
      </Fold>
      <Fold id="chart-heatmap" label="Active users heatmap">
        <View style={{ height: 44 }}>
          <Select id="heatmap-src" labels={heatNames} selected={heat()} choose={value => heat.set(value)} />
        </View>
        <Each of={[{ source: heat(), weeks: weeks() }]} key={item => item.source + item.weeks}>
          {request => (
            <Load read={() => api.heatmap(request().source, request().weeks)}>
              {values => (
                <View style={[sheet(), { padding: 12 }]}>
                  <Plot chart={{ name: "Heatmap", icon: "activity", series: [{ name: "Read & Write", values, color: "#86b300" }] }} />
                </View>
              )}
            </Load>
          )}
        </Each>
      </Fold>
      <Fold id="chart-retention" label="Retention rate">
        <Load read={api.retention}>{data => <Retained records={data} />}</Load>
      </Fold>
    </Reader>
  );
}
