// SPDX-License-Identifier: Apache-2.0
// Run verify/report.mjs on a completed private copy first. This report only
// writes numeric aggregates to that same trial; no fixture rows or URLs.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MiB = 1048576;
const rounded = v => Number.isFinite(v) ? Number(v.toFixed(3)) : null;
const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : NaN;
const available = xs => xs.filter(Number.isFinite);
const os = ["private_mb", "private_working_mb", "working_mb", "gpu_dedicated_mb", "gpu_shared_mb",
  "cpu_core_pct", "gpu_pct", "handles", "gdi", "user"];

// Same elapsed-time weighting as verify/report.mjs, even across the 500 ms
// to 5 s sampling transition. For marker rows always stay before the marker.
export function processStats(samples, start, end) {
  const out = {};
  if (start === end) {
    const last = samples.findLast(row => row.unix_ms <= end && row.user > 0);
    if (last && end - last.unix_ms <= 5500) {
      out.osLagMs = end - last.unix_ms;
      for (const key of os) out[key] = last[key];
    }
    return out;
  }
  const interval = samples.map((row, index) => ({
    row, duration: Math.min(row.unix_ms, end) -
      Math.max(index ? samples[index - 1].unix_ms : row.unix_ms - row.elapsed_ms, start),
  })).filter(({ row, duration }) => row.user > 0 && duration > 0);
  for (const key of os) {
    const selected = interval.filter(({ row }) => Number.isFinite(row[key]));
    const weight = selected.reduce((total, s) => total + s.duration, 0);
    out[key] = selected.reduce((total, s) => total + s.duration * s.row[key], 0) / weight;
  }
  return out;
}

function readTrial(path) {
  const dir = resolve(path);
  assert.match(basename(dir), /^endurance-[AB]-\d+$/);
  assert.match(basename(dirname(dir)), /^endurance-media-\d+$/);
  const read = file => readFileSync(join(dir, file), "utf8").trim();
  const scenario = JSON.parse(read("scenario.json"));
  const result = JSON.parse(read("analysis.json"));
  const app = JSON.parse(read("nsh.json"));
  assert.match(app.id, /^cafe\.stellasora\.camp\.phoenix\.endurance\d+$/);
  const { rows, switches, variant } = scenario;
  assert.match(variant, /^[AB]$/);
  assert.equal(result.status, "passed");
  assert.equal(scenario.fonts, "4 WOFF2");
  assert.equal(scenario.driver, "wheel");
  assert.ok(result.maxAppGapMs <= 30000 && result.maxSampleGapMs <= 30000);
  const trace = read("trace.jsonl").split(/\r?\n/).map(row => JSON.parse(row)).sort((a, b) => a.stamp - b.stamp);
  const [header, ...lines] = read("process.csv").split(/\r?\n/);
  const columns = header.split(",");
  const samples = lines.map(line => {
    const values = line.split(",");
    return Object.fromEntries(columns.map((key, i) => [key, values[i] ? Number(values[i]) : NaN]));
  });
  const marker = event => {
    const record = trace.find(r => r.event === event);
    assert.ok(record, "Missing " + event);
    return record;
  };
  const start = marker("pages-complete");
  const end = marker("last-scroll");
  const after = marker("hidden");
  assert.ok(start.pages === switches && end.unique >= rows && end.exposures >= end.unique);
  assert.ok(start.stamp < end.stamp && after.stamp > end.stamp);
  assert.ok(end.memory.jsHeap > 0 && end.memory.decodes > 0 && end.memory.heapAllocated > 0);
  assert.ok(end.counts.mediaRequests > 0 && end.counts.mediaFiles > 0);
  if (variant === "B") assert.equal(end.counts.mediaUrls, end.counts.mediaFiles);
  if (variant === "A" && rows >= 1000) assert.ok(end.counts.mediaUrls > end.counts.mediaFiles);
  for (const r of trace) {
    const m = r.memory;
    assert.ok(m.heapCommitted >= m.heapAllocated && m.privateBytes > 0 && m.privateWorking > 0);
    assert.ok(m.encodedBytes <= 4 * MiB && m.encodedCount >= 0 && m.evictions >= 0 && m.sources >= 0);
    assert.ok(r.pending === 0 && r.notifications === 0 && !r.counts.live);
  }
  assert.equal(marker("unbound").media.active, 0);
  assert.equal(marker("no-encoded").memory.encodedBytes, 0);
  assert.equal(after.memory.encodedBytes, 0);
  assert.ok(marker("resume-stable").media.active > 0 && marker("resume-stable").media.decodedBytes > 0);
  const rowsOut = [];

  function measure(stage, a, b = a) {
    const point = a === b;
    const app = point ? [a] : trace.filter(r => r.stamp >= a.stamp && r.stamp < b.stamp && r.event === "sample" && r.page === "timeline");
    assert.ok(app.length, "No heartbeats in " + stage);
    const avg = fn => mean(available(app.map(fn)));
    const sampled = app.filter(r => r.memory.jsStamp > 0 && Math.abs(r.stamp - r.memory.jsStamp) <= 7500);
    if (!point && rows === 10000) assert.ok(sampled.length >= app.length * 0.85, "Stale JS samples in " + stage);
    const js = fn => mean(available(sampled.map(r => fn(r.memory))));
    const fields = {
      seconds: (b.stamp - a.stamp) / 1000, beats: app.length,
      first: a.unique, last: b.unique, ...processStats(samples, a.stamp, b.stamp),
      privateAtProbe: avg(r => r.memory.privateBytes / MiB),
      residentAtProbe: avg(r => r.memory.privateWorking / MiB),
      heapAllocated: avg(r => r.memory.heapAllocated / MiB),
      heapCommitted: avg(r => r.memory.heapCommitted / MiB),
      heapReserved: avg(r => r.memory.heapReserved / MiB),
      heapUnused: avg(r => (r.memory.heapCommitted - r.memory.heapAllocated) / MiB),
      jsSamples: sampled.length, jsAgeMs: mean(sampled.map(r => r.stamp - r.memory.jsStamp)),
      jsHeap: js(m => m.jsHeap / MiB), jsObjects: js(m => m.jsObjects),
      nodes: js(m => m.nodes), nodeSlots: js(m => m.nodeSlots),
      afterGc: js(m => Number(m.afterGc)), gcTotal: b.memory.gcCount,
      notes: avg(r => r.size), trees: avg(r => r.mfm.liveTrees), active: avg(r => r.media.active),
      encoded: avg(r => r.memory.encodedBytes / MiB), encodedKeys: avg(r => r.memory.encodedCount),
      decoded: avg(r => r.media.decodedBytes / MiB),
      decodedPeak: Math.max(...app.map(r => r.media.decodedBytes / MiB)),
      overBudget: app.filter(r => r.media.decodedBytes > r.media.decodedLimit).length,
      entries: avg(r => r.memory.decodes - r.memory.evictions), sourceKeys: avg(r => r.memory.sources),
      loadTotal: b.media.loads, decodeTotal: b.memory.decodes, evictionTotal: b.memory.evictions,
      requestTotal: b.counts.mediaRequests ?? 0, requestedUrls: b.counts.mediaUrls ?? 0,
      requestedFiles: b.counts.mediaFiles ?? 0,
    };
    if (point && fields.osLagMs > (a.stamp - (trace.findLast(r => r.stamp < a.stamp && r.event !== "sample")?.stamp ?? a.stamp))) {
      for (const key of os) fields[key] = NaN;
    }
    rowsOut.push({ variant, stage, ...Object.fromEntries(Object.entries(fields).map(([key, n]) => [key, rounded(n)])) });
  }

  measure("scroll", start, end);
  if (rows === 10000) {
    const reached = n => trace.find(r => r.unique >= n && r.stamp >= start.stamp);
    measure("1k-3k", reached(1000), reached(3000));
    measure("8k-10k", reached(8000), end);
    for (let i = 0; i < 10; i++) measure("k" + (i + 1), i ? reached(i * 1000) : start, i === 9 ? end : reached((i + 1) * 1000));
  }
  for (const name of ["pages-complete", "last-scroll", "settled", "unbound", "no-encoded", "no-decoded", "hidden", "restored", "resume-stable"]) {
    measure(name, marker(name));
  }
  const table = rowsOut.map(r => ({ ...r, osLagMs: r.osLagMs ?? null }));
  const keys = Object.keys(table[0]);
  writeFileSync(join(dir, "wheel-memory.csv"), [keys.join(","), ...table.map(row => keys.map(k => row[k] ?? "").join(","))].join("\n") + "\n");
  const scroll = table[0];
  const early = table.find(row => row.stage === "1k-3k");
  const late = table.find(row => row.stage === "8k-10k");
  const growth = {};
  if (early && late) {
    for (const k of ["private_mb", "private_working_mb", "gpu_dedicated_mb", "gpu_shared_mb", "heapAllocated", "heapCommitted",
      "heapUnused", "jsHeap", "jsObjects", "nodes", "nodeSlots", "trees", "encoded", "encodedKeys", "decoded", "entries", "sourceKeys"]) {
      if (early[k] !== null && late[k] !== null) growth[k] = rounded(late[k] - early[k]);
    }
  }
  // Inspect only the completed trial's own disk cache. These bytes are
  // independent of the in-process L3/L4 counters.
  const disk = join(dir, "local", app.id, "images");
  const images = readdirSync(disk, { withFileTypes: true }).filter(entry => entry.isFile());
  const diskBytes = images.reduce((n, entry) => n + statSync(join(disk, entry.name)).size, 0);
  const info = {
    variant, rows, switches, seconds: scroll.seconds, requestedUrls: scroll.requestedUrls, requestedFiles: scroll.requestedFiles,
    diskEntries: images.length, diskBytes,
    requests: end.counts.mediaRequests - (start.counts.mediaRequests ?? 0), loads: end.media.loads - start.media.loads,
    decodes: end.memory.decodes - start.memory.decodes, evictions: end.memory.evictions - start.memory.evictions,
    decodedPeak: scroll.decodedPeak, overBudget: scroll.overBudget, beats: scroll.beats,
    p95: result.browse.frames.p95, p99: result.browse.frames.p99, growth,
  };
  console.log(JSON.stringify(info));
  return { dir, info, conditions: { ...scenario, variant: undefined, id: app.id, viewport: result.startup.measuredViewport, wheelLines: JSON.parse(read("wheel.json")).lines } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const trials = process.argv.slice(2).map(readTrial);
  assert.ok(trials.length === 1 || trials.length === 2);
  if (trials.length === 2) {
    const [a, b] = trials.sort((x, y) => x.info.variant.localeCompare(y.info.variant));
    assert.equal(dirname(a.dir), dirname(b.dir));
    assert.equal(a.info.variant + b.info.variant, "AB");
    assert.deepEqual(a.conditions, b.conditions);
    if (a.info.rows === 10000) {
      assert.equal(a.info.requestedFiles, b.info.requestedFiles);
      assert.ok(a.info.requestedUrls > b.info.requestedUrls);
    }
  }
}
