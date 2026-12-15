// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only


import { Canvas, colorScheme, computed, createAnimatedValue, Easing, effect, keymap, signal, Text, View } from "nsh";
import type { QueueMetrics } from "../camp/admin-queue";
import { mediaHidden } from "../ui/media";
import { reduceMotion } from "../ui/preferences";
import { colors, fill, focus, font, row, type } from "../ui/theme";

// Retain narrow spikes when a week's worth of samples shares a small card.
// The tooltip always indexes the unmodified server series.
export function queueSamples(data: number[], columns: number) {
  const step = Math.max(1, Math.ceil(data.length / Math.max(1, columns)));
  const indices: number[] = [];
  for (let i = 0; i < data.length; i += step) {
    const end = Math.min(i + step, data.length);
    let min = i, max = i;
    for (let j = i + 1; j < end; j++) {
      if (data[j] < data[min]) min = j;
      if (data[j] > data[max]) max = j;
    }
    if (i === 0 && min && max) indices.push(0);
    indices.push(Math.min(min, max));
    if (min !== max) indices.push(Math.max(min, max));
    if (end === data.length && Math.max(min, max) < end - 1) indices.push(end - 1);
  }
  return indices;
}

export function QueueChart(p: { metrics: QueueMetrics; name: string; large?: boolean }) {
  const width = signal(300);
  const selected = signal(-1);
  const focused = signal(false);
  const left = 44;
  const space = (w: number) => Math.max(w - left - 4, 1);
  const lines = computed(() => [
    { name: "Completed", color: "#4caf50", data: p.metrics.completed.data },
    { name: "Failed", color: "#ff0000", data: p.metrics.failed.data },
  ].map(s => ({ ...s, points: queueSamples(s.data, Math.floor(space(width()))) })));
  const length = () => Math.max(...lines().map(line => line.data.length));
  const last = () => Math.max(0, length() - 1);
  const index = () => selected() < 0 ? last() : Math.min(last(), selected());
  const move = (target: number) => selected.set(Math.max(0, Math.min(last(), target)));
  const point = (x: number) => move(Math.round((x - left) * last() / space(width())));
  const clear = () => selected.set(-1);
  const at = (i: number) => left + space(width()) * i / Math.max(1, last());
  const reading = () => lines().filter(line => line.data.length > index()).map(line => ({
    color: line.color, text: line.name + ": " + line.data[index()].toLocaleString(),
  }));
  effect(() => {
    if (mediaHidden() || !focused()) return;
    const bindings = [
      keymap.bind("left", () => move(index() - 1), { forFocus: true, repeat: true }),
      keymap.bind("right", () => move(index() + 1), { forFocus: true, repeat: true }),
      keymap.bind("home", () => move(0), { forFocus: true }),
      keymap.bind("end", () => move(last()), { forFocus: true }),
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
  return <View role="adjustable" focusable testID={"queue-chart-" + p.name}
    accessibilityLabel={p.name} accessibilityValue={{ min: 1, max: last() + 1, now: index() + 1,
      text: reading().map(l => l.text).join(", ") }}
    accessibilityActions={[{ name: "decrement", label: "上一个" }, { name: "increment", label: "下一个" }]}
    onAccessibilityAction={e => move(index() + (e.actionName === "increment" ? 1 : -1))}
    onLayout={e => width.set(e.bounds.size.width)} onMouseMove={e => point(e.position.x)} onMouseLeave={clear}
    onFocus={() => { focused.set(true); move(index()); }} onBlur={() => { focused.set(false); clear(); }}
    focusVisibleStyle={focus()} style={{ width: "100%", aspectRatio: p.large ? 5 : 2.5 }}>
    <Canvas accessibilityElementsHidden style={[fill, { pointerEvents: "none" }]} draw={(cx, box) => {
      const series = lines();
      const w = space(box.width);
      const bottom = box.height - 8;
      const h = Math.max(1, bottom - 9);
      let max = 1;
      for (const line of series) for (const i of line.points) max = Math.max(max, line.data[i]);
      const target = max / Math.max(1, Math.floor(h / 24));
      const unit = 10 ** Math.floor(Math.log10(target));
      const step = Math.ceil(target / unit) * unit;
      const ceiling = Math.ceil(max / step) * step;
      const y = (v: number) => bottom - h * v / ceiling;
      const x = (i: number) => left + w * i / Math.max(1, last());
      cx.font = "11px " + (font() || "sans-serif");
      cx.textAlign = "right";
      cx.textBaseline = "middle";
      for (let i = 0; i <= Math.round(ceiling / step); i++) {
        const value = i * step;
        cx.fillStyle = colors().divider;
        cx.fillRect(left, Math.round(y(value)), w, 1);
        cx.fillStyle = colors().navText;
        cx.fillText(value.toLocaleString(), left - 6, y(value), left - 6);
      }
      cx.fillStyle = colors().divider;
      for (let i = 0; i <= last(); i += Math.max(1, Math.ceil(last() / 9))) cx.fillRect(Math.round(x(i)), 9, 1, h);
      cx.save();
      cx.translate(0, bottom);
      cx.scale(1, growth);
      cx.lineWidth = 2;
      cx.lineJoin = "round";
      for (const line of series) {
        if (line.points.length < 2) continue;
        cx.beginPath();
        let px = x(0), py = y(line.data[0]) - bottom;
        cx.moveTo(px, py);
        for (let j = 1; j < line.points.length; j++) {
          const i = line.points[j];
          const nx = x(i), ny = y(line.data[i]) - bottom;
          const dx = (nx - px) * 0.3;
          cx.bezierCurveTo(px + dx, py, nx - dx, ny, nx, ny);
          px = nx; py = ny;
        }
        cx.strokeStyle = line.color;
        cx.stroke();
        cx.lineTo(px, 0);
        cx.lineTo(left, 0);
        cx.closePath();
        cx.fillStyle = line.color + "33";
        cx.fill();
      }
      cx.restore();
    }} />
    <If when={selected() >= 0 && length() > 0}>
      <View style={{ position: "absolute", pointerEvents: "none", top: 9, bottom: 8, left: at(index()), width: 1,
        backgroundColor: colorScheme() === "dark" ? "#ffffff33" : "#00000033" }} />
      <View style={{ position: "absolute", pointerEvents: "none", top: 6, padding: 8, gap: 4, borderRadius: 6,
        left: Math.max(0, Math.min(width() - 148, at(index()) + (at(index()) > width() / 2 ? -154 : 8))),
        backgroundColor: colors().panel, borderWidth: 1, borderColor: colors().border }}>
        <Each of={reading()} key={l => l.color}>{l => <View style={[row, { gap: 6 }]}>
          <View style={{ backgroundColor: l().color, width: 9, height: 9, borderRadius: 5 }} />
          <Text style={type(12)}>{l().text}</Text>
        </View>}</Each>
      </View>
    </If>
  </View>;
}
