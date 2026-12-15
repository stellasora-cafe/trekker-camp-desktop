// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { AudioPlayer, createAnimatedValue, effect, signal, Text, View } from "nsh";
import type { AppModel } from "../app/model";
import { Icon, Tip } from "../ui/control";
import { MediaActive, mediaHidden, MotionCovered } from "../ui/media";
import { reduceMotion } from "../ui/preferences";
import { colors, row, type } from "../ui/theme";

const columns = [
  ["activeSincePrevTick", "Process"], ["active", "Active"], ["delayed", "Delayed"], ["waiting", "Waiting"],
] as const;
type Counts = Record<typeof columns[number][0], number>;
type Sample = { inbox: Counts; deliver: Counts };
const zero: Counts = { activeSincePrevTick: 0, active: 0, delayed: 0, waiting: 0 };
const initial: Sample = { inbox: zero, deliver: zero };

export function queueCount(value: number) {
  if (!value) return "0";
  const scale = Math.floor(Math.log(value) / Math.log(1000));
  const unit = ["", "K", "M", "G", "T", "P", "E", "Z", "Y", "R", "Q"][scale] ?? "e+" + scale * 3;
  return (value / 1000 ** scale).toFixed(2).replace(/(\.[1-9]*)0+$/, "$1").replace(/\.$/, "") + unit;
}

export function queueSample(event: "stats" | "statsLog", body: unknown): Sample | undefined {
  // requestLog asks for one sample. QueueStatsService keeps the newest at index 0.
  const value = (event === "statsLog" ? Array.isArray(body) ? body[0] : null : body) as Sample | null;
  if (!value) return;
  for (const counts of [value.inbox, value.deliver]) {
    if (!counts || !columns.every(([key]) => Number.isSafeInteger(counts[key]) && counts[key] >= 0)) return;
  }
  return value;
}

function Warning() {
  const opacity = createAnimatedValue(1);
  const active = MediaActive();
  const covered = MotionCovered();
  effect(() => {
    if (reduceMotion() || mediaHidden() || !active() || covered()) { opacity.set(1); return; }
    void opacity.keyframes([1, 0, 1], { duration: 1000, iterations: "infinite", easing: "ease" });
    return () => { void opacity.stop(); };
  });
  return <View accessibilityElementsHidden style={{ opacity }}>
    <Icon name="alert-triangle" color={colors().warn} size={14} />
  </View>;
}

function Table(p: { title: string; now: Counts; prev: Counts; divider?: boolean }) {
  const mono = (color?: string) => ({ ...type(12.6, color), fontFamily: "monospace", lineHeight: 19 });
  return <View style={{ padding: 16, borderTopWidth: p.divider ? 0.5 : 0, borderColor: colors().divider }}>
    <View style={row}>
      <Text style={[mono(), { flex: 1 }]}>{p.title}</Text>
      <If when={p.now.waiting > 0}><Warning /></If>
    </View>
    <View style={row}>
      <Each of={columns} key={item => item[0]}>{column => {
        const value = () => p.now[column()[0]];
        const delta = () => value() - p.prev[column()[0]];
        return <View style={{ flex: 1 }} tooltip={<Tip text={String(value())} />}
          accessibilityLabel={column()[1] + " " + value()}>
          <Text style={[mono(), { opacity: 0.7, numberOfLines: 1 }]}>{column()[1]}</Text>
          <Text style={[mono(delta() > 0 ? colors().warn : delta() < 0 ? colors().success : undefined),
            { numberOfLines: 1 }]}>{queueCount(value())}</Text>
        </View>;
      }}</Each>
    </View>
  </View>;
}

export function JobQueue(p: { app: AppModel }) {
  const active = MediaActive();
  const covered = MotionCovered();
  const visible = () => active() && !mediaHidden() && !covered();
  const samples = signal({ now: initial, prev: initial });
  const gain = () => p.app.widgetOptions().jobQueue?.sound && !p.app.ui().sounds.notUseSound ?
    p.app.ui().sounds.masterVolume : 0;
  let playing: AudioPlayer | undefined;
  function stop() {
    const previous = playing;
    playing = undefined;
    previous?.dispose();
  }
  function alarm() {
    if (playing || !visible() || !gain()) return;
    const src = p.app.asset("/client-assets/sounds/syuilo/queue-jammed.mp3");
    if (!src) return;
    try {
      const player = playing = new AudioPlayer(src, { volume: gain() });
      const done = () => { if (player === playing) stop(); };
      player.on("end", done);
      player.on("error", done);
      void player.play().catch(done);
    } catch { stop(); }
  }
  effect(() => {
    const volume = gain();
    if (!volume) stop();
    else if (playing) playing.volume = volume;
  });
  effect(() => {
    if (!visible()) return;
    const dispose = p.app.watchQueueStats((event, body) => {
      const next = queueSample(event, body);
      if (!next) return;
      samples.update(previous => ({ prev: previous.now, now: next }));
      if (next.inbox.waiting || next.deliver.waiting) alarm();
    });
    return () => { dispose(); stop(); };
  });
  return <View testID="mkw-jobQueue">
    <Table title="Inbox queue" now={samples().now.inbox} prev={samples().prev.inbox} />
    <Table title="Deliver queue" now={samples().now.deliver} prev={samples().prev.deliver} divider />
  </View>;
}
