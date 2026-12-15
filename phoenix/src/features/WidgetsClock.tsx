// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Canvas, colorScheme, computed, createAnimatedValue, effect, signal, Text, View, type Accessor } from "nsh";
import type { ClockOptions } from "../platform/widgets";
import { MediaActive, mediaHidden, MotionCovered } from "../ui/media";
import { reduceMotion } from "../ui/preferences";
import { center, colors, fill, font, row, type } from "../ui/theme";

// Each open panel shares one second boundary. The native compositor handles
// the sub-second digit strips, blinking colons and the analog tick.
export function panelClock(running: Accessor<boolean>) {
  const tick = signal(Date.now());
  const active = MediaActive();
  const covered = MotionCovered();
  effect(() => {
    if (!running() || !active() || covered() || mediaHidden()) return;
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      const time = Date.now();
      tick.set(time);
      timer = setTimeout(update, 1000 - time % 1000);
    }
    update();
    return () => clearTimeout(timer);
  });
  return tick;
}

export const clockSizes = { small: 100, medium: 150, large: 200 };
const pad = (n: number) => String(n).padStart(2, "0");
export function clockTime(now: number, minutes: number | null) {
  const zone = minutes ?? -new Date(now).getTimezoneOffset();
  const date = new Date(now + zone * 60_000);
  const h = date.getUTCHours();
  const m = date.getUTCMinutes();
  const s = date.getUTCSeconds();
  const offset = (zone < 0 ? "-" : "+") + pad(Math.floor(Math.abs(zone) / 60)) + ":" + pad(Math.abs(zone) % 60);
  const label = zone === 480 ? "CST" : zone === 540 ? "JST" : zone === 0 ? "UTC" : "UTC" + offset;
  return { h, m, s, offset, label, text: pad(h) + ":" + pad(m) + ":" + pad(s) };
}

function animated() {
  const active = MediaActive();
  const covered = MotionCovered();
  return () => active() && !covered() && !mediaHidden() && !reduceMotion();
}

export function Analog(p: { now: Accessor<number>; options: ClockOptions }) {
  const time = computed(() => clockTime(p.now(), p.options.timezone));
  const dial = () => clockSizes[p.options.size];
  const hours = () => p.options.twentyFour ? 24 : 12;
  const angle = () => (time().h % hours() + (time().m + time().s / 60) / 60) * 360 / hours();
  const second = createAnimatedValue(0);
  const animate = animated();
  let previous = -1;
  effect(() => {
    const next = time().s;
    const from = previous;
    previous = next;
    const mode = p.options.sAnimation;
    if (animate() && mode !== "none" && from >= 0 && (from + 1) % 60 === next) {
      second.set((next - 1) * 6);
      void second.timing(next * 6, mode === "elastic"
        ? { duration: 200, easing: [0.4, 2.08, 0.55, 0.44] }
        : { duration: 700, easing: [0, 0.7, 0.3, 1] });
      return () => { void second.stop(); };
    }
    second.set(next * 6);
  });
  const zone = () => p.options.label === "tz" || p.options.label === "timeAndTz";
  return (
    <View testID="analog-clock" role="image" accessibilityLabel={time().text + " UTC" + time().offset} style={[center, { flex: 1 }]}>
      <View style={{ width: dial(), height: dial() }} accessibilityElementsHidden>
        <Canvas style={fill} draw={(cx, size) => {
          const count = hours();
          const unit = size.width / 10;
          const mid = unit * 5;
          cx.textAlign = "center";
          cx.textBaseline = "middle";
          for (let i = 0; i < count && p.options.graduations !== "none"; i++) {
            const current = i === time().h % count;
            const dot = p.options.graduations === "dots";
            const r = (dot ? 4.5 : 4.4) * unit;
            const a = i * 2 * Math.PI / count;
            const diff = Math.abs(a - angle() * Math.PI / 180);
            const x = mid + Math.sin(a) * r;
            const y = mid - Math.cos(a) * r;
            cx.globalAlpha = current || !p.options.fadeGraduations ? 1 : Math.max(0, 0.65 - Math.min(diff, 2 * Math.PI - diff) / Math.PI);
            cx.fillStyle = current ? colors().accent : dot ? colors().navText : colors().fg;
            if (dot) {
              cx.beginPath();
              cx.arc(x, y, unit * 0.125, 0, 2 * Math.PI);
              cx.fill();
            } else {
              cx.font = (current ? "bold " : "") + unit * (current ? 1 : 0.7) + "px " + (font() || "sans-serif");
              cx.fillText(String(i || count), x, y);
            }
          }
        }} />
        <View style={{ ...fill, rotate: second }}>
          <View style={{ alignSelf: "center", marginTop: dial() * 0.1, height: dial() * 0.47, borderRadius: 6,
            width: dial() * p.options.thickness / 20,
            backgroundColor: colorScheme() === "dark" ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.3)" }} />
        </View>
        <View style={{ ...fill, rotate: (time().m + time().s / 60) * 6 }}>
          <View style={{ alignSelf: "center", marginTop: dial() * 0.1, height: dial() * 0.47, borderRadius: 6,
            width: dial() * p.options.thickness / 10, backgroundColor: colors().fg }} />
        </View>
        <View style={{ ...fill, rotate: angle() }}>
          <View style={{ alignSelf: "center", marginTop: dial() * 0.225, height: dial() * 0.3275, borderRadius: 6,
            width: dial() * p.options.thickness / 10, backgroundColor: colors().accent }} />
        </View>
      </View>
      <If when={zone()}>
        <Text style={[type(13), { position: "absolute", left: 14, top: 14, opacity: 0.7 }]}>{time().label}</Text>
        <Text style={[type(13), { position: "absolute", right: 14, bottom: 14, opacity: 0.7 }]}>{time().offset}</Text>
      </If>
      <If when={p.options.label === "time" || p.options.label === "timeAndTz"}>
        <Text style={[type(13), { position: "absolute", left: 14, bottom: 14, opacity: 0.7 }]}>{time().text.slice(0, 5)}</Text>
      </If>
    </View>
  );
}

const digits = "0\n1\n2\n3\n4\n5\n6\n7\n8\n9";
const strip = () => ({ ...type(21), lineHeight: 27, textAlign: "center" as const, width: 14, height: 270, flexShrink: 0 });
export function Digital(p: {
  now: Accessor<number>; unix: boolean; options: { showMs: boolean; showLabel: boolean; timezone?: number | null };
}) {
  const time = computed(() => clockTime(p.now(), p.options.timezone ?? null));
  const blink = createAnimatedValue(1);
  const tens = createAnimatedValue(0);
  const units = createAnimatedValue(0);
  const animate = animated();
  const base = () => p.unix ? String(Math.floor(p.now() / 1000)) : time().text;
  const parts = computed(() => base().split(":"));
  effect(() => {
    const initial = Math.floor((p.now() % 1000) / 10);
    if (!animate()) {
      blink.set(1);
      tens.set(-27 * Math.floor(initial / 10));
      units.set(-27 * (initial % 10));
      return;
    }
    void blink.keyframes([1, 0], { duration: 1000, easing: "ease" });
    if (p.options.showMs) {
      void tens.keyframes([0, -270], { duration: 1000, easing: { steps: 10 } });
      void units.keyframes([0, -270], { duration: 100, iterations: 10, easing: { steps: 10 } });
    }
    return () => { void blink.stop(); void tens.stop(); void units.stop(); };
  });
  return (
    <View testID={p.unix ? "unix-clock" : "digital-clock"} accessibilityLabel={base()} style={[center, { flex: 1, gap: 2 }]}>
      <If when={p.options.showLabel}><Text style={[type(13.65), { opacity: 0.7 }]}>{p.unix ? "UNIX Epoch" : time().label}</Text></If>
      <View style={[row, center]} accessibilityElementsHidden>
        <Each of={parts()} key={(_, i) => String(i)}>
          {(value, i) => (
            <View style={row}>
              <If when={i() > 0}><Text style={[type(21), { opacity: blink }]}>:</Text></If>
              <Text style={[type(21), { lineHeight: 27, textAlign: "center", minWidth: 27 }]}>{value()}</Text>
            </View>
          )}
        </Each>
        <If when={p.options.showMs}>
          <Text style={[type(21), { opacity: blink }]}>:</Text>
          <View style={[row, { height: 27, alignItems: "flex-start", overflow: "hidden" }]}>
            <Text style={[strip(), { translate: [0, tens] }]}>{digits}</Text>
            <Text style={[strip(), { translate: [0, units] }]}>{digits}</Text>
          </View>
        </If>
      </View>
      <If when={p.options.showLabel}><Text style={[type(13.65), { opacity: 0.7 }]}>{p.unix ? "UTC" : time().offset}</Text></If>
    </View>
  );
}
