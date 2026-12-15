// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only


import { cleanup, Clipboard, computed, effect, signal, Text, View } from "nsh";
import { Editor } from "nsh/base";
import type { QueueJob, QueueName } from "../camp/admin-queue";
import { formatRegistryValue } from "../camp/registry";
import { Button, FadeIn, Icon, type IconName } from "../ui/control";
import { mediaHidden } from "../ui/media";
import { colors, fade, focus, row, type } from "../ui/theme";
import { absoluteTime, relativeTime } from "../ui/time";
import { Folder } from "./AccountSettingsControls";
import type { Panel } from "./AdministrationControls";
import { Dot, Field, Hour, QueueTabs, type Tab } from "./AdministrationQueueControls";

type Row = Panel & { queue: QueueName; job: QueueJob; previous?: number; replace(job: QueueJob): void; remove(): void };
const time = (ms: number) => absoluteTime(ms) + " (" + relativeTime(ms) + ")";
export const jobTime = (job: QueueJob) => job.finishedOn ?? job.processedOn ?? job.timestamp;
const progress = (job: QueueJob) => typeof job.progress === "number" && job.progress > 0 ? Math.floor(job.progress) + "%" : "";
function pill(job: QueueJob): { icon: IconName; color?: string } | null {
  if (job.isFailed) return job.finishedOn != null ? { icon: "circle-x", color: colors().error } : { icon: "alert-triangle", color: colors().warn };
  if (job.finishedOn != null) return { icon: "check", color: colors().success };
  if (job.delay) return { icon: "clock" };
  if (job.processedOn != null) return { icon: "player-play", color: colors().success };
  return null;
}

function interval(delta: number) {
  if (!delta) return "0";
  const i = Math.floor(Math.log(delta) / Math.log(1000));
  return (delta / 1000 ** i).toFixed(1) + ["ms", "s", "m", "h"][i];
}

type Event = { title: string; at: number; icon: IconName; tint?: "error" | "success" | "warn"; attempt?: boolean };
export function jobEvents(job: QueueJob) {
  const events: Event[] = [{ title: "Created", at: job.timestamp, icon: "plus" }];
  for (let i = 1; i < job.attempts; i++) {
    events.push({ title: "Attempt #" + i, at: job.timestamp + i, icon: "alert-triangle", tint: "warn", attempt: true });
  }
  if (job.processedOn != null) events.push({ title: "Processed", at: job.processedOn, icon: "player-play" });
  if (job.finishedOn != null) events.push({ title: "Finished", at: job.finishedOn,
    icon: job.isFailed ? "circle-x" : "check", tint: job.isFailed ? "error" : "success" });
  events.sort((a, b) => b.at - a.at);
  return events.map((event, i) => ({
    ...event, previous: events[i - 1]?.at, delta: event.at - (events[i + 1]?.at ?? event.at),
  }));
}

function Timeline(p: { job: QueueJob }) {
  const events = computed(() => jobEvents(p.job));
  return <View>
    <Each of={events()} key={e => e.title}>{e =>
      <View>
        <Hour previous={e().previous} time={e().at} />
        <View style={[row, { gap: 8 }]}>
          <View style={[row, { width: 126, justifyContent: "flex-end", gap: 6 }]}>
            <Text style={type(13, colors().fg, 700)}>{e().title}</Text>
            <Icon name={e().icon} color={e().tint ? colors()[e().tint!] : colors().fg} size={15} />
          </View>
          <Dot />
          <View style={{ flex: 1, paddingVertical: 8 }}>
            <Text style={type(13)}>{e().attempt ? "at ?" : "at " + time(e().at)}</Text>
            <If when={!e().attempt}><Text style={type(12, colors().navText)}>{e().at + " (+" + interval(e().delta) + ")"}</Text></If>
          </View>
        </View>
      </View>
    }</Each>
  </View>;
}

function Code(p: { label: string; text: string; id: string; edit?(value: string): void }) {
  return <Editor accessibilityLabel={p.label} testID={p.id} value={p.text} readOnly={!p.edit} onChange={e => p.edit?.(e.value)}
    language="json5" hardTabs lineNumbers={false} folding={false} autoClose={false} softWrap={false}
    indentGuides={false} activeLine={false} scrollBeyondLastLine={false}
    style={{ height: 180, backgroundColor: colors().panel, borderRadius: 6, borderWidth: 1, borderColor: colors().border }}
    styles={{ content: { padding: 12, color: colors().fg, backgroundColor: colors().panel } }} />;
}

function Info(p: { job: QueueJob; id: string }) {
  return <View style={{ gap: 12 }}>
    <View style={[row, { gap: 12, flexWrap: "wrap" }]}>
      <Field width={250} label="ID" value={p.job.id} />
      <Field width={250} label="Created at" value={time(p.job.timestamp)} />
      <If when={p.job.processedOn != null}><Field width={250} label="Processed at" value={time(p.job.processedOn!)} /></If>
      <If when={p.job.finishedOn != null}><Field width={250} label="Finished at" value={time(p.job.finishedOn!)} /></If>
      <If when={p.job.processedOn != null && p.job.finishedOn != null}>
        <Field width={250} label="Spent" value={p.job.finishedOn! - p.job.processedOn! + "ms"} />
      </If>
      <If when={p.job.failedReason != null}><Field width={250} label="Failed reason" error value={p.job.failedReason!} /></If>
      <If when={(p.job.opts.attempts ?? 0) > 0}><Field width={250} label="Attempts" value={p.job.attempts + " of " + p.job.opts.attempts} /></If>
      <If when={progress(p.job)}><Field width={250} label="Progress" value={progress(p.job)} /></If>
    </View>
    <Folder id={p.id + "-options"} label="Options">{() =>
      <Code id={p.id + "-opts"} label="Options" text={formatRegistryValue(p.job.opts)} />
    }</Folder>
  </View>;
}

type PanelId = "info" | "timeline" | "data" | "edit" | "result" | "error" | "logs";
function tabs(job: QueueJob) {
  const choices: Tab<PanelId>[] = [
    { id: "info", title: "Info", icon: "info-circle" }, { id: "timeline", title: "Timeline", icon: "timeline-event" },
    { id: "data", title: "Data", icon: "package" }, { id: "edit", title: "Data (edit)", icon: "package" },
  ];
  if (job.returnValue != null) choices.push({ id: "result", title: "Result", icon: "check" });
  if (job.stacktrace.length) choices.push({ id: "error", title: "Error", icon: "alert-triangle" });
  choices.push({ id: "logs", title: "Logs", icon: "logs" });
  return choices;
}

export function JobRow(p: Row) {
  const s = p.s;
  const api = s.admin.queue;
  const id = "queue-job-" + p.job.id;
  const expanded = signal(false);
  const selected = signal<PanelId>("info");
  const choices = computed(() => tabs(p.job));
  const tab = () => choices().some(t => t.id === selected()) ? selected() : "info";
  const edit = signal<string | null>(null);
  const logs = signal<string[]>([]);
  const name = () => (p.job.opts.repeat != null ? "<repeat>" : "#" + p.job.id) + "   " + p.job.name;
  let read: AbortController | undefined;
  let alive = true;
  cleanup(() => { alive = false; read?.abort(); });
  effect(() => { if (mediaHidden()) read?.abort(); });
  function active() { return alive && s.current() && !mediaHidden(); }
  function get<T>(work: (signal: AbortSignal) => Promise<T>, done: (value: T) => void, dialog = false) {
    if (!active() || s.busy()) return;
    const request = read = new AbortController();
    void s.change(() => work(request.signal), result => {
      if (active() && !request.signal.aborted) done(result);
    }, dialog).finally(() => { if (read === request) read = undefined; });
  }
  function confirm(action: "remove" | "retry") {
    s.ask(id + "-" + action, "你确定吗？", () => {
      if (active()) void s.change(() => api[action](p.queue, p.job.id), () => {
        if (alive && action === "remove") p.remove();
      }, true);
    });
  }
  async function copy() {
    if (!active()) return;
    const result = await Clipboard.writeText(JSON.stringify(p.job, null, "\t"));
    if (active() && result === "written") s.app.inform("已复制到剪贴板");
  }
  return <View>
    <Hour previous={p.previous} time={jobTime(p.job)} />
    <View style={[row, { gap: 8 }]}>
      <Dot />
      <View style={{ flex: 1, borderRadius: 9, marginVertical: 4, borderWidth: 1, borderColor: colors().divider, overflow: "hidden" }}>
        <View role="button" testID={id} accessibilityLabel={name()} accessibilityState={{ expanded: expanded() }}
          style={[row, fade(), { gap: 10, padding: 12, cursor: "pointer" }]} onPress={() => expanded.update(v => !v)}
          hoverStyle={{ backgroundColor: colors().tinted }} focusVisibleStyle={focus()}>
          <Text style={[type(14, colors().title, 600), { flex: 1 }]}>{name()}</Text>
          <Text style={type(12, colors().navText)}>{relativeTime(jobTime(p.job))}</Text>
          <If when={progress(p.job)}><Text style={type(12)}>{progress(p.job)}</Text></If>
          <If when={(p.job.opts.attempts ?? 0) > 0 && p.job.attempts > 1}>
            <Text style={type(12, colors().warn)}>{p.job.attempts + "/" + p.job.opts.attempts}</Text>
          </If>
          <If when={pill(p.job)}>{badge => <Icon name={badge().icon} color={badge().color} size={16} />}</If>
          <Icon name={expanded() ? "chevron-up" : "chevron-down"} size={16} />
        </View>
        <If when={expanded()}>
          <FadeIn style={{ padding: 12, paddingTop: 0, gap: 12 }}>
            <QueueTabs id={id + "-tab"} tabs={choices()} current={tab()} select={selected.set} />
            <If when={tab() === "info"}><Info id={id} job={p.job} /></If>
            <If when={tab() === "timeline"}><Timeline job={p.job} /></If>
            <If when={tab() === "data"}><Code label="Data" id={id + "-data"} text={formatRegistryValue(p.job.data ?? null)} /></If>
            <If when={tab() === "edit"}>
              <Code label="Data (edit)" id={id + "-editor"} text={edit() ?? formatRegistryValue(p.job.data ?? null)} edit={edit.set} />
              <Button icon="device-floppy" testID={id + "-update"} label="Update" disabled onPress={() => {}} />
            </If>
            <If when={tab() === "result"}><Code label="Result" id={id + "-result"} text={formatRegistryValue(p.job.returnValue ?? null)} /></If>
            <If when={tab() === "error"}>
              <View selectable style={{ gap: 8 }}>
                <Each of={p.job.stacktrace}>{line => <Text style={type(13)}>{line()}</Text>}</Each>
              </View>
            </If>
            <If when={tab() === "logs"}>
              <Button label="Load logs" icon="refresh" primary round disabled={s.busy()} testID={id + "-load"}
                onPress={() => get(signal => api.logs(p.queue, p.job.id, signal), logs.set, true)} />
              <View selectable><Each of={logs()}>{line => <Text style={type(13)}>{line()}</Text>}</Each></View>
            </If>
            <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
              <Button label="Copy raw" icon="copy" round testID={id + "-copy"} onPress={() => { void copy(); }} />
              <Button label="Refresh view" icon="reload" round disabled={s.busy()} testID={id + "-refresh"}
                onPress={() => get(signal => api.job(p.queue, p.job.id, signal), p.replace)} />
              <Button label="Promote" icon="player-track-next" round disabled={s.busy()} testID={id + "-retry"} onPress={() => confirm("retry")} />
              <Button label="Remove" icon="trash" danger round disabled={s.busy()} testID={id + "-remove"} onPress={() => confirm("remove")} />
            </View>
          </FadeIn>
        </If>
      </View>
    </View>
  </View>;
}
