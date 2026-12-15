// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only


import { Canvas, computed, createAnimatedValue, effect, signal, Text, View } from "nsh";
import type { AppModel } from "../app/model";
import type { ServerInfo } from "../camp/widgets";
import { Icon } from "../ui/control";
import { MediaActive, mediaHidden, MotionCovered } from "../ui/media";
import { reduceMotion } from "../ui/preferences";
import { center, colors, fill, row, type } from "../ui/theme";
import { Retry, widgetQuery } from "./WidgetsData";

type Sample = { cpu: number; mem: { active: number }; net: { rx: number; tx: number } };
function valid(value: unknown): value is Sample {
  const sample = value as Sample;
  return [sample?.cpu, sample?.mem?.active, sample?.net?.rx, sample?.net?.tx].every(n => Number.isFinite(n) && n >= 0);
}

// The daemon sends the newest historical point first. A reconnect replaces
// the previous window instead of appending a second copy of those 50 points.
export function metricSamples(current: Sample[], event: "stats" | "statsLog", body: unknown) {
  if (event === "statsLog") return Array.isArray(body) ? body.slice(0, 50).filter(valid).reverse() : current;
  return valid(body) ? [...current.slice(-49), body] : current;
}

function bytes(v: number | undefined, digits = 0) {
  if (v === undefined) return "?";
  if (v === 0) return "0";
  const unit = Math.min(8, Math.max(0, Math.floor(Math.log(Math.abs(v)) / Math.log(1024))));
  return Number((v / 1024 ** unit).toFixed(digits)) + ["B", "KB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB"][unit];
}

const percent = (fraction: number | undefined) => fraction === undefined ? "?" : (fraction * 100).toFixed(0) + "%";
const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function metricLine(samples: Sample[], field: "cpu" | "mem" | "rx" | "tx", total: number) {
  const network = field === "rx" || field === "tx";
  const values = samples.map(s => field === "cpu" ? s.cpu : field === "mem" ? s.mem.active : s.net[field]);
  const peak = network ? Math.max(65536, ...values) : field === "cpu" ? 1 : total;
  const current = values.at(-1);
  const label = network ? "NET " + field : field.toUpperCase();
  const text = network ? bytes(current) : percent(current === undefined || !peak ? undefined : current / peak);
  return {
    label, text, color: field === "rx" ? "#94a029" : field === "tx" ? "#ff9156" : undefined,
    points: peak ? values.map(value => 30 * (1 - clamp(value / peak))) : [],
  };
}

function Graph(p: { data: ReturnType<typeof metricLine> }) {
  const width = signal(144);
  return (
    <View style={{ flex: 1, height: "100%", overflow: "hidden" }} onLayout={e => width.set(e.bounds.size.width)}
      role="image" testID={"widget-metric-" + p.data.label.replace("NET ", "").toLowerCase()}
      accessibilityLabel={p.data.label + " " + p.data.text}>
      <Canvas style={fill} draw={(cx, size) => {
        const { points, color } = p.data;
        if (!points.length || !size.width || !size.height) return;
        const x = size.width / 50;
        const y = size.height / 30;
        const start = 51 - points.length;
        const gradient = cx.createLinearGradient(0, size.height, 0, 0);
        gradient.addColorStop(0, "#75f0f0");
        gradient.addColorStop(1, "#f07575");
        cx.strokeStyle = color ?? gradient;
        cx.fillStyle = color ?? gradient;
        cx.lineWidth = x;
        cx.beginPath();
        cx.moveTo(start * x, points[0] * y);
        for (let i = 1; i < points.length; i++) cx.lineTo((start + i) * x, points[i] * y);
        cx.stroke();
        cx.lineTo(size.width, size.height);
        cx.lineTo(start * x, size.height);
        cx.closePath();
        cx.globalAlpha = 0.5;
        cx.fill();
        cx.globalAlpha = 1;
        cx.beginPath();
        cx.arc(size.width, points[points.length - 1] * y, 1.5 * x, 0, 2 * Math.PI);
        cx.fill();
      }} />
      <Text style={[type(width() * 0.09), { paddingLeft: width() / 50, numberOfLines: 1 }]}>
        {p.data.label + " "}<Text style={{ opacity: 0.5 }}>{p.data.text}</Text>
      </Text>
    </View>
  );
}

function Ring(p: { value?: number }) {
  const active = MediaActive();
  const covered = MotionCovered();
  const start = -Math.PI / 2;
  const end = createAnimatedValue(start);
  effect(() => {
    const target = start + clamp(p.value ?? 0) * Math.PI * 2;
    if (p.value == null || reduceMotion() || mediaHidden() || covered() || !active()) {
      end.set(target);
      return;
    }
    void end.timing(target, { duration: 500, easing: "ease" });
    return () => { void end.stop(); };
  });
  return <View style={[center, { width: 82, height: 82, flexShrink: 0 }]}>
    <Canvas style={fill} draw={cx => {
      cx.lineWidth = 8.2;
      cx.strokeStyle = "rgba(0,0,0,0.05)";
      cx.beginPath();
      cx.arc(41, 41, 36.9, 0, Math.PI * 2);
      cx.stroke();
      cx.strokeStyle = "hsl(" + (180 - clamp(p.value ?? 0) * 180) + ",80%,70%)";
      cx.beginPath();
      cx.arc(41, 41, 36.9, start, end);
      cx.stroke();
    }} />
    <Text testID="widget-metric-percent" style={type(12.3)}>{percent(p.value)}</Text>
  </View>;
}

function Detail(p: { view: number; meta: ServerInfo; sample?: Sample }) {
  const cpu = () => p.view === 2;
  const disk = () => p.view === 4;
  const total = () => disk() ? p.meta.fs.total : p.meta.mem.total;
  const used = () => disk() ? p.meta.fs.used : p.sample?.mem.active;
  const ratio = () => cpu() ? p.sample?.cpu : total() && used() != null ? used()! / total() : undefined;
  const usedText = () => "Used: " + bytes(total() ? used() : undefined, 1);
  const freeText = () => "Free: " + bytes(total() && used() != null ? total() - used()! : undefined, 1);
  return (
    <View testID={"widget-metric-detail-" + p.view} style={{ flexDirection: "row", padding: 16, gap: 16 }}>
      <Ring value={ratio()} />
      <View style={{ flex: 1 }}>
        <View style={[row, { gap: 4, marginBottom: 4 }]}>
          <Icon name={cpu() ? "cpu" : disk() ? "database" : "section"} size={12} />
          <Text style={type(11.2, colors().fg, 700)}>{cpu() ? "CPU" : disk() ? "Disk" : "RAM"}</Text>
        </View>
        <If when={cpu()} else={
          <View>
            <Text style={type(11.2)}>{"Total: " + bytes(total() || undefined, 1)}</Text>
            <Text style={type(11.2)}>{disk() ? freeText() : usedText()}</Text>
            <Text style={type(11.2)}>{disk() ? usedText() : freeText()}</Text>
          </View>
        }>
          <Text style={type(11.2)}>{(p.meta.cpu.cores || "?") + " Logical cores"}</Text>
          <Text style={[type(11.2), { numberOfLines: 3 }]}>{p.meta.cpu.model}</Text>
        </If>
      </View>
    </View>
  );
}

export function ServerMetric(p: { app: AppModel }) {
  const active = MediaActive();
  const meta = widgetQuery(() => p.app.widgetData().serverInfo());
  const view = computed(() => p.app.widgetOptions().serverMetric?.view ?? 0);
  const samples = signal<Sample[]>([]);
  effect(() => {
    const info = meta.value();
    const mode = view();
    if (!info?.mem.total || mode === 4 || !active() || mediaHidden()) return;
    const history = mode < 2;
    return p.app.watchServerStats((event, body) => {
      if (history || event === "stats") samples.update(previous => metricSamples(history ? previous : [], event, body));
    }, history);
  });
  return <If when={meta.value()} else={<Retry failed={meta.failed()} retry={meta.retry} />}>{info =>
    <View testID="mkw-serverMetric" style={{ flex: 1 }}>
      <If when={view() < 2} else={<Detail meta={info()} view={view()} sample={samples().at(-1)} />}>
        <View style={[row, { flex: 1, padding: 10, gap: 10 }]}>
          <Graph data={metricLine(samples(), view() === 0 ? "cpu" : "rx", info().mem.total)} />
          <Graph data={metricLine(samples(), view() === 0 ? "mem" : "tx", info().mem.total)} />
        </View>
      </If>
    </View>
  }</If>;
}
