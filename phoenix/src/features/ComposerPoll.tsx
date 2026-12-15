// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import { pollError } from "../app/composer";
import type { AppModel } from "../app/model";
import type { CreatePoll } from "../camp";
import { Button, FadeIn, Switch, Tool } from "../ui/control";
import { colors, row, type } from "../ui/theme";

const modes = ["永久", "指定日期", "指定时长"] as const;
const intervals = [
  { label: "天", ms: 86400000 }, { label: "小时", ms: 3600000 },
  { label: "分钟", ms: 60000 }, { label: "秒", ms: 1000 },
];

export function dateParts(timestamp: number) {
  const d = new Date(timestamp);
  const two = (part: number) => String(part).padStart(2, "0");
  return { day: d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()), time: two(d.getHours()) + ":" + two(d.getMinutes()) };
}

export function pollDate(day: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) return 0;
  const ms = new Date(day + "T" + time + ":00").getTime();
  const parts = dateParts(ms);
  return parts.day === day && parts.time === time ? ms : 0;
}

export function PollEditor(p: { app: AppModel; locked: boolean; composition(e: { composing: boolean }): void }) {
  const poll = () => p.app.draft().poll!;
  const initial = poll();
  const date = dateParts(initial.expiresAt || Date.now() + 86400000);
  const day = signal(date.day);
  const time = signal(date.time);
  const unit = signal(intervals.find(it => initial.expiredAfter && initial.expiredAfter % it.ms === 0) ?? intervals[0]);
  const duration = signal(initial.expiredAfter ? String(initial.expiredAfter / unit().ms) : "1");
  const mode = () => poll().expiresAt != null ? modes[1] : poll().expiredAfter != null ? modes[2] : modes[0];
  const edit = (values: Partial<CreatePoll>) => { if (!p.locked) p.app.setPoll({ ...poll(), ...values }); };
  const expiry = (kind = mode()) => edit({
    expiresAt: kind === modes[1] ? pollDate(day(), time()) : null,
    expiredAfter: kind === modes[2] && /^\d+$/.test(duration()) ? Number(duration()) * unit().ms : kind === modes[2] ? 0 : null,
  });
  const input = () => ({
    ...type(), paddingHorizontal: 12, height: 36, backgroundColor: colors().bg, borderRadius: 7,
    caretColor: colors().accent, flex: 1,
  });
  const error = () => pollError(poll());
  return (
    <FadeIn style={{ paddingHorizontal: 20, paddingVertical: 12, gap: 8 }}>
      <Each of={poll().choices} key="index">
        {(choice, i) => <View style={[row, { gap: 8 }]}>
          <Input placeholder={"选项" + (i() + 1)} accessibilityLabel={"投票选项" + (i() + 1)}
            testID={"post-poll-choice-" + i()} value={choice()} readonly={p.locked}
            onCompositionChange={p.composition} onChange={e => edit({ choices: poll().choices.map((v, j) => i() === j ? e.value : v) })}
            style={input()} />
          <If when={poll().choices.length > 2}>
            <Tool icon="x" size={28} label={"移除选项 " + (i() + 1)} disabled={p.locked} testID={"post-poll-remove-" + i()}
              onPress={() => edit({ choices: poll().choices.filter((_, j) => i() !== j) })} />
          </If>
        </View>}
      </Each>
      <View style={[row, { gap: 12, flexWrap: "wrap" }]}>
        <Button icon="plus" label="添加选项" style={{ height: 34 }} testID="post-poll-add"
          disabled={p.locked || poll().choices.length >= 10} onPress={() => edit({ choices: [...poll().choices, ""] })} />
        <View style={{ flex: 1 }}><Switch label="允许多选" testID="post-poll-multiple" enabled={poll().multiple}
          disabled={p.locked} onPress={() => edit({ multiple: !poll().multiple })} /></View>
      </View>
      <View style={[row, { flexWrap: "wrap", gap: 6 }]}>
        <Text style={type(13)}>截止时间</Text>
        <Each of={modes}>
          {(item, i) => <Button label={item()} primary={mode() === item()} testID={"post-poll-expiry-" + i()}
            style={{ height: 32, paddingHorizontal: 10 }} disabled={p.locked} onPress={() => expiry(item())} />}
        </Each>
      </View>
      <If when={mode() === modes[1]}>
        <View style={[row, { gap: 8 }]}>
          <Input testID="post-poll-day" value={day()} readonly={p.locked} accessibilityLabel="截止日期" placeholder="YYYY-MM-DD"
            onCompositionChange={p.composition} style={input()} onChange={e => { day.set(e.value); expiry(); }} />
          <Input testID="post-poll-time" value={time()} readonly={p.locked} accessibilityLabel="截止时间" placeholder="HH:mm"
            onCompositionChange={p.composition} style={input()} onChange={e => { time.set(e.value); expiry(); }} />
        </View>
      </If>
      <If when={mode() === modes[2]}>
        <View style={[row, { gap: 6, flexWrap: "wrap" }]}>
          <Input value={duration()} readonly={p.locked} accessibilityLabel="期限" testID="post-poll-duration"
            onCompositionChange={p.composition} style={{ ...input(), minWidth: 70 }} onChange={e => { duration.set(e.value); expiry(); }} />
          <Each of={intervals}>
            {(item, i) => <Button label={item().label} primary={unit() === item()} testID={"post-poll-unit-" + i()}
              style={{ height: 32, paddingHorizontal: 9 }} disabled={p.locked} onPress={() => { unit.set(item()); expiry(); }} />}
          </Each>
        </View>
      </If>
      <If when={error() && poll().choices.every(choice => !!choice.trim())}>
        <Text accessibilityLiveRegion="polite" style={type(12, colors().error)}>{error()}</Text>
      </If>
    </FadeIn>
  );
}
