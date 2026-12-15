// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import {
  Canvas, colorScheme, createAnimatedValue, Easing, effect, keymap, resource, signal,
  Text, View, type ViewRef,
} from "nsh";
import { reduceMotion } from "../ui/preferences";
import type { AppModel } from "../app/model";
import { Button, Icon, Loading } from "../ui/control";
import { mediaHidden } from "../ui/media";
import { center, colors, fill, focus, font, row, sheet, type } from "../ui/theme";

// MkVisitorDashboard.ActiveUsersChart labels local calendar days. Subtracting
// fixed 24-hour intervals would duplicate or skip a date around a DST change.
export function visitorBars(read: number[], today: Date) {
  const days = read.slice(0, 30).map((count, ago) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ago);
    return { date: (date.getMonth() + 1) + "/" + date.getDate(), count };
  }).reverse();
  const goal = Math.max(10, ...days.map(day => day.count)) / 5;
  const unit = 10 ** Math.floor(Math.log10(goal));
  const step = (goal <= unit ? 1 : goal <= 2 * unit ? 2 : goal <= 5 * unit ? 5 : 10) * unit;
  const max = Math.ceil(goal * 5 / step) * step;
  return { days, step, max };
}

function Bars(p: { chart: ReturnType<typeof visitorBars> }) {
  const { days, step, max } = p.chart;
  const last = days.length - 1;
  const width = signal(390);
  // Reserve the Web chart's tick padding and half-pixel grid edges.
  const left = Math.min(64, 13.5 + max.toLocaleString().length * 7);
  const span = (w: number) => Math.max(1, w - left - 8) / days.length;
  const selected = signal(-1);
  const focused = signal(false);
  const current = () => selected() < 0 ? last : selected();
  const day = () => days[current()];
  const clamp = (i: number) => Math.max(0, Math.min(last, i));
  const point = (x: number) => selected.set(clamp(Math.floor((x - left) / span(width()))));
  const move = (delta: number) => selected.set(clamp(current() + delta));
  const hide = () => selected.set(-1);
  const tipX = () => Math.max(0, Math.min(width() - 144, left + span(width()) * (current() + 0.5) - 72));
  const growth = createAnimatedValue(0);
  let target: ViewRef;
  let shown = false;
  effect(() => {
    if (!focused() || mediaHidden()) return;
    const keys = [
      keymap.bind("left", () => move(-1), { forFocus: true, repeat: true }),
      keymap.bind("right", () => move(1), { forFocus: true, repeat: true }),
      keymap.bind("home", () => selected.set(0), { forFocus: true }),
      keymap.bind("end", () => selected.set(last), { forFocus: true }),
      keymap.bind("escape", hide, { forFocus: true }),
    ];
    return () => keys.forEach(release => release());
  });
  effect(() => {
    if (mediaHidden()) hide();
    if (mediaHidden() || reduceMotion() || shown) growth.set(1);
    else void growth.timing(1, { easing: Easing.out(Easing.poly(4)), duration: 1000 });
    shown = true;
    return () => { void growth.stop(); };
  });
  return (
    <View testID="guest-chart" role="adjustable" focusable ref={ref => { target = ref; }}
      accessibilityLabel={"最近 " + days.length + " 天活跃用户"}
      accessibilityHint="用左右方向键逐日查看人数"
      accessibilityValue={{ min: 1, max: days.length, now: current() + 1, text: day().date + "，" + day().count + " 人" }}
      accessibilityActions={[{ name: "decrement", label: "前一天" }, { name: "increment", label: "后一天" }]}
      onAccessibilityAction={e => move(e.actionName === "increment" ? 1 : -1)}
      onLayout={e => width.set(e.bounds.size.width)}
      onMouseMove={e => point(e.position.x)} onMouseLeave={hide}
      onPress={e => { target.focus(); if (e.clickCount) point(e.position.x); else selected.set(current()); }}
      onFocus={() => { focused.set(true); selected.set(current()); }}
      onBlur={() => { focused.set(false); hide(); }}
      focusVisibleStyle={focus()} style={[fill, { borderRadius: 4 }]}>
      <Canvas accessibilityElementsHidden style={[fill, { pointerEvents: "none" }]} draw={(cx, box) => {
        const bottom = box.height - 28.5;
        const height = Math.max(1, bottom - 10);
        const slot = span(box.width);
        const x = (index: number) => left + slot * (index + 0.5);
        const theme = colors();
        cx.font = "12px " + (font() || "sans-serif");
        cx.textAlign = "right";
        cx.textBaseline = "middle";
        cx.fillStyle = theme.navText;
        for (let value = 0; value <= max; value += step) {
          const y = bottom - height * value / max;
          cx.fillText(value.toLocaleString(), left - 8, y, left - 8);
          cx.fillStyle = theme.divider;
          cx.fillRect(left, Math.round(y), box.width - left - 8, 1);
          cx.fillStyle = theme.navText;
        }
        cx.textAlign = "center";
        const interval = Math.max(1, Math.ceil((cx.measureText("12/30").width + 8) / slot));
        for (let i = 0; i < days.length; i += interval) {
          cx.fillText(days[i].date, Math.min(x(i), box.width - 17), bottom + 15);
        }
        cx.save();
        cx.translate(0, bottom);
        cx.scale(1, growth);
        cx.fillStyle = theme.accent;
        for (let i = 0; i < days.length; i++) {
          const h = height * days[i].count / max;
          if (!h) continue;
          cx.beginPath();
          cx.roundRect(x(i) - slot / 4, -h, slot / 2, h, [4, 4, 0, 0]);
          cx.fill();
        }
        cx.restore();
        if (selected() >= 0) {
          cx.fillStyle = colorScheme() === "dark" ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.2)";
          cx.fillRect(x(selected()), 10, 1, height);
        }
      }} />
      <If when={selected() >= 0}>
        <View testID="guest-chart-value" accessibilityElementsHidden style={[row, center, {
          position: "absolute", left: tipX(), top: 0, width: 144, paddingVertical: 6, gap: 6,
          backgroundColor: colors().popup, borderRadius: 8, boxShadow: "0 2px 12px rgba(0,0,0,0.2)",
          pointerEvents: "none",
        }]}>
          <Icon name="users" size={14} color={colors().accent} />
          <Text style={type(12)}>{day().date + " · " + day().count.toLocaleString() + " 人"}</Text>
        </View>
      </If>
    </View>
  );
}

export function VisitorChart(p: { app: AppModel }) {
  // A visibility change does not start a second request. The resource drops
  // late completions on unmount and when another site replaces its source.
  const source = signal<string>();
  effect(() => {
    const origin = p.app.origin();
    if (mediaHidden() || source() === origin) return;
    const frame = requestAnimationFrame(() => source.set(origin));
    return () => cancelAnimationFrame(frame);
  });
  const activity = resource(source, async origin => {
    const today = new Date();
    const read = await p.app.loadVisitors();
    return { origin, chart: visitorBars(read, today) };
  });
  const data = () => activity()?.origin === p.app.origin() ? activity()?.chart : undefined;
  return (
    <View style={{ ...sheet(), padding: 20, boxShadow: "0 12px 32px rgba(0,0,0,0.25)" }}>
      <View style={[center, { width: "100%", aspectRatio: 2.5 }]}>
        <If when={data()} else={
          <If when={activity.state() === "errored"} else={<If when={!mediaHidden()}><Loading /></If>}>
            <Button flat round testID="guest-chart-retry" icon="refresh" label="重新加载活跃用户统计"
              onPress={() => { if (!mediaHidden() && !activity.loading()) activity.refetch(); }} />
          </If>
        }>
          {chart => (
            <If when={chart().days.length > 0} else={<Text style={type(13, colors().navText)}>暂无活跃用户数据</Text>}>
              <Bars chart={chart()} />
            </If>
          )}
        </If>
      </View>
    </View>
  );
}
