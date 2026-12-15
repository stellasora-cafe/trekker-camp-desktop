// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only


import { cleanup, computed, effect, network, signal, Text, untracked, View } from "nsh";
import { localQueues, type JobFilter, type QueueInfo, type QueueName } from "../camp/admin-queue";
import { Button, Icon } from "../ui/control";
import { mediaHidden } from "../ui/media";
import { colors, fade, focus, row, sheet, type } from "../ui/theme";
import { Entry, Folder, settingsError, Status } from "./AccountSettingsControls";
import type { AdminScope, Panel } from "./AdministrationControls";
import { QueueChart } from "./AdministrationQueueChart";
import { Field, QueueTabs, type Tab } from "./AdministrationQueueControls";
import { JobRow, jobTime } from "./AdministrationQueueJob";

const queues: Tab<QueueName | "overview">[] = [
  { id: "overview", title: "作业队列", icon: "list-check" },
  ...localQueues.map(name => ({ id: name, title: name })),
];
const filters: Tab<JobFilter>[] = [
  { id: "all", title: "All", icon: "code-asterisk" }, { id: "latest", title: "Latest", icon: "logs" },
  { id: "completed", title: "Completed", icon: "check" }, { id: "failed", title: "Failed", icon: "circle-x" },
  { id: "active", title: "Active", icon: "player-play" }, { id: "delayed", title: "Delayed", icon: "clock" },
  { id: "wait", title: "Waiting", icon: "hourglass-high" },
];
export function queueAmount(v: number | null, bytes = false) {
  if (v == null) return bytes ? "?" : "N/A";
  if (!v) return "0";
  const base = bytes ? 1024 : 1000;
  const i = Math.floor(Math.log(Math.abs(v)) / Math.log(base));
  const value = Number((v / base ** i).toFixed(bytes ? 1 : 2));
  return String(value) + (" KMGTPEZYRQ"[i]?.trim() ?? "e+" + i * 3) + (bytes ? "B" : "");
}
function Counts(p: { q: QueueInfo; small?: boolean }) {
  return <View style={[row, { gap: p.small ? 8 : 12, flexWrap: "wrap" }]}>
    <Field label="Active" width={p.small ? 80 : 200} value={queueAmount(p.q.counts.active)} />
    <Field label="Delayed" width={p.small ? 80 : 200} value={queueAmount(p.q.counts.delayed)} />
    <Field label="Waiting" width={p.small ? 80 : 200} value={queueAmount(p.q.counts.waiting)} />
  </View>;
}

// An automatic tick never overlaps a slow request. A new explicit action
// replaces the old read. Cleanup invalidates responses even after transport.
function source<T>(s: AdminScope, read: (signal: AbortSignal) => Promise<T>, poll: boolean) {
  const value = signal<T | null>(null);
  const pending = signal(false);
  const error = signal("");
  let control: AbortController | undefined;
  let mounted = true;
  function stop() { control?.abort(); control = undefined; }
  function active() { return mounted && s.current() && !mediaHidden() && network().online; }
  async function reload() {
    if (!active()) return;
    stop();
    const next = control = new AbortController();
    pending.set(!poll || !value());
    error.set("");
    try {
      const result = await read(next.signal);
      if (control === next && active()) value.set(result);
    } catch (e) {
      if (control === next && active()) error.set(settingsError(e));
    } finally {
      if (control === next) { control = undefined; pending.set(false); }
    }
  }
  cleanup(() => { mounted = false; stop(); });
  effect(() => {
    if (!active()) return;
    untracked(() => { void reload(); });
    const timer = poll ? setInterval(() => { if (!control) void reload(); }, 10000) : undefined;
    return () => { clearInterval(timer); stop(); };
  });
  return { pending, error, value, reload, active };
}

function Overview(p: Panel & { select(queue: QueueName): void }) {
  const items = source(p.s, p.s.admin.queue.queues, true);
  const width = signal(0);
  const cols = () => Math.max(1, Math.floor((width() + 14) / 334));
  return <View>
    <Status source={items} />
    <View onLayout={e => width.set(e.bounds.size.width)}
      style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
      <Each of={items.value() ?? []} key={q => q.name}>{q =>
        <View role="button" testID={"queue-card-" + q().name} accessibilityLabel={q().name}
          onPress={() => p.select(q().name)} focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().highlight }}
          style={[sheet(), fade(), { width: width() ? Math.floor((width() + 14) / cols()) - 14 : "100%",
            borderRadius: 8, paddingVertical: 14, paddingHorizontal: 18, gap: 6, cursor: "pointer" }]}>
          <View style={[row, { gap: 8 }]}>
            <Icon name="http-que" size={17} />
            <Text style={[type(15, colors().title, 700), { flex: 1 }]}>{q().name}</Text>
            <If when={!q().isPaused}><Icon name="player-play" color={colors().success} size={17} /></If>
          </View>
          <Counts q={q()} small />
          <QueueChart metrics={q().metrics} name={q().name} />
        </View>
      }</Each>
    </View>
  </View>;
}

function Detail(p: Panel & { queue: QueueName; filter: JobFilter; query: string; choose(f: JobFilter): void; input(text: string): void }) {
  const s = p.s;
  const api = s.admin.queue;
  const name = p.queue;
  const stats = source(s, abort => api.stats(name, abort), true);
  const jobs = source(s, abort => api.jobs(name, p.filter, p.query, abort), false);
  const rows = computed(() => (jobs.value() ?? []).slice().sort((a, b) => jobTime(b) - jobTime(a)));
  const count = () => stats.value()!.counts;
  const db = () => stats.value()!.db;
  let timer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => clearTimeout(timer));
  function refresh() { clearTimeout(timer); void jobs.reload(); }
  function search(text: string) {
    p.input(text);
    clearTimeout(timer);
    timer = setTimeout(refresh, 1000);
  }
  function perform(id: string, work: () => Promise<void>, confirm = true) {
    const run = () => {
      if (stats.active()) void s.change(work, () => { void stats.reload(); refresh(); }, true);
    };
    if (confirm) s.ask(id, "你确定吗？", run);
    else run();
  }
  function clear() {
    const state = p.filter;
    if (state !== "latest") perform("queue-clear", () => api.clear(name, state === "all" ? "*" : state));
  }
  return <View style={{ gap: 12 }}>
    <Status source={stats} />
    <If when={stats.value()}>{q =>
      <View style={{ gap: 14 }}>
        <Folder id="queue-overview" icon="http-que" label={"Overview: " + name} open
          hint={"#" + db().processId + ":" + db().port + " / " + db().runId}>{() =>
          <View style={{ gap: 14 }}>
            <Text style={type(12, colors().navText)}>{q().qualifiedName}</Text>
            <QueueChart name={name} metrics={q().metrics} large />
            <Counts q={q()} />
            <View style={{ height: 1, backgroundColor: colors().divider }} />
            <View style={[row, { gap: 12, flexWrap: "wrap" }]}>
              <Field label="Clients: Connected" value={db().clients.connected} />
              <Field label="Clients: Blocked" value={db().clients.blocked} />
              <Field label="Memory: Peak" value={queueAmount(db().memory.peak, true)} />
              <Field label="Memory: Total" value={queueAmount(db().memory.total, true)} />
              <Field label="Memory: Used" value={queueAmount(db().memory.used, true)} />
              <Field label="Uptime" value={db().uptime} />
            </View>
            <View style={[row, { flexWrap: "wrap", gap: 8 }]}>
              <Button testID="queue-promote" icon="player-track-next" round disabled={s.busy()} label="Promote all jobs"
                onPress={() => perform("queue-promote", () => api.promote(name))} />
              <If when={!q().isPaused}>
                <Button testID="queue-pause" icon="player-pause" round danger disabled={s.busy()} label="Pause queue"
                  onPress={() => perform("queue-pause", () => api.pause(name))} />
              </If>
              <If when={q().isPaused}>
                <Button testID="queue-resume" icon="player-play" round disabled={s.busy()} label="Resume queue"
                  onPress={() => perform("queue-resume", () => api.resume(name), false)} />
              </If>
              <Button testID="queue-empty" icon="trash" round danger disabled={s.busy()} label="Empty queue"
                onPress={() => perform("queue-empty", () => api.clear(name, "*"))} />
            </View>
          </View>
        }</Folder>
        <Folder id="queue-jobs" icon="list-check" label={"Jobs: " + name} open
          hint={"<A:" + queueAmount(count().active) + "> <D:" + queueAmount(count().delayed) + "> <W:" + queueAmount(count().waiting) + ">"}>{() =>
          <View style={{ gap: 12 }}>
            <QueueTabs id="queue-filter" tabs={filters} current={p.filter} select={value => { p.choose(value); refresh(); }} />
            <View style={[row, { gap: 10 }]}>
              <Icon name="search" color={colors().navText} size={17} />
              <View style={{ flex: 1 }}><Entry id="queue-search" label="搜索" placeholder="搜索" value={p.query} set={search} /></View>
            </View>
            <Status source={jobs} />
            <If when={!jobs.pending()}>
              <View>
                <Each of={rows()} key={job => job.id}>{(job, i) =>
                  <JobRow s={s} queue={name} job={job()} previous={i() ? jobTime(rows()[i() - 1]) : undefined}
                    replace={next => jobs.value.update(items => items?.map(item => item.id === next.id ? next : item) ?? null)}
                    remove={() => jobs.value.update(items => items?.filter(item => item.id !== job().id) ?? null)} />
                }</Each>
              </View>
            </If>
            <View style={[row, { gap: 8, flexWrap: "wrap", justifyContent: "space-between" }]}>
              <Button testID="queue-refresh" icon="reload" label="Refresh view" round onPress={refresh} />
              <Button testID="queue-clear" icon="trash" label="Remove jobs" round danger
                disabled={s.busy() || p.filter === "latest"} onPress={clear} />
            </View>
          </View>
        }</Folder>
      </View>
    }</If>
  </View>;
}

export function JobQueue(p: Panel) {
  const tab = signal<QueueName | "overview">("overview");
  const filter = signal<JobFilter>("all");
  const query = signal("");
  const detail = (): QueueName[] => { const q = tab(); return q === "overview" ? [] : [q]; };
  return <View style={{ gap: 14 }}>
    <QueueTabs id="queue-tab" tabs={queues} current={tab()} select={tab.set} />
    <If when={tab() === "overview"}><Overview s={p.s} select={tab.set} /></If>
    <Each of={detail()} key={name => name}>{name =>
      <Detail s={p.s} queue={name()} filter={filter()} query={query()} choose={filter.set} input={query.set} />
    }</Each>
  </View>;
}
