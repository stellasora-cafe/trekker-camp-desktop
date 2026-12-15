// SPDX-License-Identifier: Apache-2.0
// Usage: node verify/report.mjs <endurance directory>. Can inspect an active run.
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";

const dir = resolve(process.argv[2]);
const read = path => existsSync(join(dir, path)) ? readFileSync(join(dir, path), "utf8")
  : gunzipSync(readFileSync(join(dir, path + ".gz"))).toString("utf8");
const lines = file => read(file).split(/\r?\n/).filter(Boolean);
const config = JSON.parse(read("scenario.json"));
const snapshots = lines("trace.jsonl").map(row => JSON.parse(row)).sort((a, b) => a.elapsedMs - b.elapsedMs);
const last = snapshots.at(-1);
const done = existsSync(join(dir, "result.json")) && JSON.parse(read("result.json")).event === "finished";
const event = name => snapshots.find(row => row.event === name);
const ready = event("ready"), layout = event("first-layout") ?? event("layout");
const stopped = event("last-scroll"), settled = event("settled");
const hidden = event("hidden"), restored = event("restored");
const scrolled = stopped || last;
const startScroll = event("pages-complete") ?? ready;
const full = config.rows >= 10000 && config.duration >= 8 * 3600000 && config.switches >= 100;
assert(ready && layout && last, "Wait for first visible notes");
const [columns, ...data] = lines("process.csv");
const keys = columns.split(",");
const samples = data.map(row => row.split(",")).filter(row => row.length === keys.length)
  .map(row => Object.fromEntries(keys.map((key, i) => [key, row[i] === "" ? NaN : Number(row[i])])));
assert(samples.length, "No process samples");
const processStart = samples[0].unix_ms - samples[0].elapsed_ms;
const round = value => Number.isFinite(value) ? Math.round(value * 1000) / 1000 : null;
const max = values => values.reduce((a, b) => Number.isFinite(b) ? Math.max(a, b) : a, -Infinity);
const gap = (rows, key) => round(max(rows.slice(1).map((r, i) => r[key] - rows[i][key])));
const linux = config.backend === "linux";
const fields = linux ? ["working_mb", "private_working_mb", "cpu_core_pct", "fds", "threads"] :
  ["private_mb", "working_mb", "private_working_mb", "cpu_core_pct", "gpu_pct",
  "gpu_dedicated_mb", "gpu_shared_mb", "handles", "gdi", "user"];

// The sampler switches from 500 ms to 5 s. Weight each value by elapsed
// time, including at most the overlap with the requested interval.
const intervals = samples.map((r, i) => ({ row: r, from: i ? samples[i - 1].unix_ms : processStart, to: r.unix_ms }));
function summarize(begin, end) {
  const rows = intervals.filter(s => s.to > begin && s.from < end && (linux ? s.row.threads : s.row.user) > 0)
    .map(s => ({ row: s.row, weight: Math.min(s.to, end) - Math.max(s.from, begin) })).filter(s => s.weight > 0);
  const summary = { ms: round(Math.max(0, end - begin)), samples: rows.length };
  for (const key of fields) {
    const items = rows.filter(s => Number.isFinite(s.row[key])).sort((a, b) => a.row[key] - b.row[key]);
    if (!items.length) continue;
    const weight = items.reduce((total, s) => total + s.weight, 0);
    const mean = items.reduce((sum, it) => sum + it.weight * it.row[key], 0) / weight;
    const quantile = q => {
      let remaining = weight * q;
      for (const s of items) if ((remaining -= s.weight) <= 0) return round(s.row[key]);
    };
    summary[key] = { mean: round(mean), p50: quantile(0.5), p95: quantile(0.95), max: round(items.at(-1).row[key]) };
  }
  return summary;
}
function mfm(value, base) {
  const count = name => value[name] - (base?.[name] || 0);
  const parses = count("parses");
  return { parses, hits: count("hits"), nodes: count("nodes"), bytes: count("bytes"), fallbacks: count("fallbacks"),
    parseUs: round(count("parseUs") / parses), transferUs: round(count("transferUs") / parses),
    callUs: round(count("callUs") / parses), treesAtEnd: value.liveTrees };
}
const elapsed = last.elapsedMs - ready.elapsedMs;
const prefix = snapshots.filter(s => s.elapsedMs <= scrolled.elapsedMs);
const highest = (rows, fn) => max(rows.map(fn));
const phases = {};
const measure = (name, begin, end) => {
  if (begin && end > begin) phases[name] = summarize(begin, end);
};
measure("whole", ready.stamp, last.stamp);
measure("initial", ready.stamp, event("idle")?.stamp);
measure("navigation", event("idle")?.stamp, startScroll.stamp);
measure("scroll", startScroll.stamp, scrolled.stamp);
measure("settle", stopped?.stamp, settled?.stamp);
measure("background", settled?.stamp, hidden?.stamp);
measure("activeAfterRestore", restored?.stamp, last.stamp);
const steadyStart = restored?.stamp + 300000;
const steadyEnd = last.stamp;
measure("steady", steadyStart, steadyEnd);
const windows = [];
for (let i = 0; i < elapsed; i += 60000) {
  const begin = ready.stamp + i;
  const end = Math.min(begin + 60000, last.stamp);
  const rows = snapshots.filter(r => r.stamp >= begin && r.stamp < end);
  const value = rows.at(-1);
  const hiddenCount = rows.filter(r => r.lifecycle === "background").length;
  const visibility = !rows.length ? "gap" : !hiddenCount ? "visible" : hiddenCount === rows.length ? "background" : "mixed";
  const stats = summarize(begin, end);
  windows.push({ minute: i / 60000 + 1, seconds: round((end - begin) / 1000), observations: rows.length,
    phase: value?.phase ?? "gap", visibility, unique: value?.unique, pages: value?.pages, pending: value?.pending,
    inbox: value?.notifications, unread: value?.unread,
    fullWindows: rows.length > 0 && rows.every(r => r.size === 200 && r.pending === 80 && r.notifications === 120),
    notes: value?.size, trees: value?.mfm.liveTrees, animations: value?.mfm.activeAnimations,
    decoded_mib: round(value?.media.decodedBytes / 1048576), ...Object.fromEntries(fields.map(k => [k, stats[k]?.mean])) });
}
// Keep display idle time separate from interactive time. Aggregate complete
// minutes only and retain the real wall-clock distance between observations.
const steadyMinutes = windows.filter(w => ready.stamp + (w.minute - 1) * 60000 >= steadyStart && w.seconds === 60 && w.observations);
function trends(minutes) {
  const trend = {}, mean = {};
  const average = (rows, get) => rows.reduce((total, x) => total + get(x), 0) / rows.length;
  for (const key of [...fields, "decoded_mib", "trees"]) {
    const values = minutes.filter(w => Number.isFinite(w[key]));
    if (!values.length) continue;
    const x = v => v.minute / 60, y = v => v[key];
    const mx = average(values, x), my = average(values, y);
    mean[key] = round(my);
    if (values.length < 60) continue;
    const slope = average(values, v => (x(v) - mx) * (y(v) - my)) / average(values, v => (x(v) - mx) ** 2);
    const first = average(values.slice(0, 30), y), final = average(values.slice(-30), y);
    trend[key] = { first30: round(first), last30: round(final), difference: round(final - first), perHour: round(slope) };
  }
  return { minutes: minutes.length, mean, trend };
}
const { trend } = trends(steadyMinutes);
function byVisibility(minutes) {
  return Object.fromEntries(["visible", "background", "mixed"].map(state =>
    [state, trends(minutes.filter(m => m.visibility === state))]));
}
const steadyByVisibility = byVisibility(steadyMinutes);
// Allow notification history and pending posts to fill before attributing
// further growth to a fixed-size workload. Keep mixed minutes separate.
const saturated = config.liveNotifications ? byVisibility(steadyMinutes.filter(m => m.fullWindows)) : undefined;
const scrolling = snapshots.filter(r => r.phase === "scroll" && !r.media.hidden && r.lifecycle !== "background");
function sampledMean(get) {
  return round(scrolling.reduce((sum, row) => sum + get(row), 0) / scrolling.length);
}
const failure = snapshots.find(r => r.event.startsWith("failed") || r.error);
const wheel = existsSync(join(dir, "wheel.json")) ? JSON.parse(read("wheel.json")) : undefined;
const checks = {
  complete: done && elapsed >= config.duration,
  visible: !!stopped && stopped.unique >= config.rows && stopped.unique === stopped.highestId && stopped.discontinuities === 0,
  pages: startScroll.pages >= config.switches,
  wheel: config.driver !== "wheel" || (wheel?.events > 0 && (linux ? wheel.button === 5 : wheel.lines > 0) && (!full || scrolled.exposures >= scrolled.unique)),
  active: snapshots.every(r => r.auth === "signedIn" && !r.error),
  online: snapshots.every(r => r.connection === "online"),
  bounded: snapshots.every(r => r.size <= 200 && r.high <= 200 && r.pending <= 80 && r.replies <= 120 && r.notifications <= 120),
  font: scrolled.font === "MiSans",
  parsed: scrolled.mfm.parses > 0 && last.mfm.fallbacks === 0,
  media: scrolled.media.loads > 0 && !last.media.errors && !last.counts.unknown,
  readyImages: !config.fast || (scrolled.pictures?.ready > 0 && scrolled.pictures.ready + scrolled.pictures.folded === scrolled.pictures.entries),
  budgets: snapshots.every(({ media: m }) => m.decodedLimit === (m.hidden ? 0 : 24 * 1048576) &&
    m.encodedLimit === (m.hidden ? 0 : 4 * 1048576) && m.decoderThreads >= 1 && m.decoderThreads <= 4 &&
    m.prefetchRunning <= 2 && m.prefetchQueued <= 128),
  background: !!hidden && hidden.media.hidden && !hidden.media.active && !hidden.media.decodedBytes && !hidden.mfm.activeAnimations,
  resumed: !!hidden && !!restored && !restored.media.hidden && restored.media.active > 0 &&
    restored.media.decodedBytes > 0 && restored.media.loads > hidden.media.loads,
  activity: !full || (last.counts.live > 0 && last.pages > config.switches),
  inbox: !config.liveNotifications || !full || (last.notifications === 120 && last.unread <= last.counts.live &&
    last.unread >= last.counts.live - 1 && last.pending === 80),
  samples: !full || (gap(samples, "unix_ms") <= 30000 && gap(snapshots, "elapsedMs") <= 30000),
};
const status = failure || (done && !Object.values(checks).every(Boolean)) ? "failed" : done ? "passed" : "running";
const result = {
  status, full, config, checks, error: failure?.event, ready: new Date(ready.stamp).toISOString(),
  latest: new Date(last.stamp).toISOString(), elapsedMs: elapsed, snapshots: snapshots.length,
  samples: samples.length, maxSampleGapMs: gap(samples, "unix_ms"), maxAppGapMs: gap(snapshots, "elapsedMs"),
  startup: { event: layout.event, layoutSinceLaunchMs: round(layout.stamp - processStart), visibleSinceLaunchMs: round(ready.stamp - processStart),
    measuredViewport: layout.measured?.bounds?.size, fontAtLayout: layout.font },
  browse: { unique: scrolled.unique, exposures: scrolled.exposures, highestId: scrolled.highestId, discontinuities: scrolled.discontinuities, maxSkip: scrolled.maxSkip,
    firstSwitches: startScroll.pages, totalSwitches: last.pages, scrollViewUpdates: scrolled.viewUpdates - startScroll.viewUpdates,
    frames: { ...scrolled.frames, maxGap: round(scrolled.frames.maxGap) },
    badSampleFrames: prefix.filter(r => r.phase === "scroll" && r.perf?.dropped > 0).length,
    pictures: scrolled.pictures, visibleSamples: scrolling.length, meanMountedImages: sampledMean(r => r.media.mounted),
    meanActiveImages: sampledMean(r => r.media.active), meanAnimations: sampledMean(r => r.mfm.activeAnimations),
    imageLoads: scrolled.media.loads - startScroll.media.loads, mediaRequests: scrolled.counts.files - startScroll.counts.files,
    refreshRate: round(scrolled.perf?.refreshRate) },
  mfm: { whole: mfm(last.mfm), scroll: mfm(scrolled.mfm, startScroll.mfm), maxTrees: highest(snapshots, r => r.mfm.liveTrees) },
  budget: { maxTimeline: last.high, maxPending: highest(snapshots, r => r.pending), maxReplies: highest(snapshots, r => r.replies),
    maxNotifications: highest(snapshots, r => r.notifications), finalUnread: last.unread, maxMounted: highest(snapshots, r => r.media.mounted),
    maxDecodedBytes: highest(snapshots, r => r.media.decodedBytes), overBudgetSamples: snapshots.filter(r => r.media.decodedBytes > r.media.decodedLimit).length,
    maxDecoderThreads: highest(snapshots, r => r.media.decoderThreads),
    maxPrefetchRunning: highest(snapshots, r => r.media.prefetchRunning), maxPrefetchQueued: highest(snapshots, r => r.media.prefetchQueued),
    mediaLoads: last.media.loads, mediaErrors: last.media.errors },
  visibility: [settled, hidden, restored].filter(Boolean).map(r => ({ event: r.event, media: r.media.active, loads: r.media.loads, decoded: r.media.decodedBytes,
    animations: r.mfm.activeAnimations, decodedLimit: r.media.decodedLimit, encodedLimit: r.media.encodedLimit })),
  requests: last.counts, wheel, phases, trend, steadyByVisibility, saturated,
};
if (windows.length) {
  const columns = Object.keys(windows[0]);
  const rows = windows.map(w => columns.map(c => w[c] ?? "").join(","));
  writeFileSync(join(dir, "minute.csv"), [columns.join(","), ...rows].join("\n") + "\n");
}
writeFileSync(join(dir, "analysis.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ status, full, elapsed, unique: scrolled.unique, pages: last.pages, missed: scrolled.discontinuities,
  checks: Object.entries(checks).filter(([, ok]) => !ok).map(([n]) => n), mfm: result.mfm.scroll,
  privateMiB: phases.scroll?.private_mb, steadyMiB: phases.steady?.private_mb, trend: trend.private_mb,
  privateResidentMiB: phases.scroll?.private_working_mb, steadyResidentMiB: phases.steady?.private_working_mb }));
if (status === "failed") process.exitCode = 1;
