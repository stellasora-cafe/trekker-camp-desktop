// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

// The 500 ms samples straddle the scroll boundary. Exclude teardown after window destruction.
const root = process.argv[2] || fileURLToPath(new URL("../archive/2026-12-14/bench/runs/", import.meta.url));
const series = process.argv[3] ?? "retain1";
const runs = ["input", "static", "repeat", "clear", "idle", "revisit"].map(key => series + "-" + key);
if (!process.argv[2]) runs.unshift("quick-1-tsx", "quick-2-tsx", "quick-3-tsx");
const fmt = value => Number(value.toFixed(2));
const summary = [];
for (const name of runs) {
  const read = file => readFileSync(join(root, name, file), "utf8").trim();
  const run = JSON.parse(read("run.json"));
  const ready = JSON.parse(read("ready.json"));
  const done = JSON.parse(read("done.json"));
  assert.equal(ready.rows, 1000);
  assert.equal(ready.font, "MiSans");
  assert.equal(done.image_errors, 0);
  const [head, ...data] = read("samples.csv").split(/\r?\n/);
  const keys = head.split(",");
  const rows = data.map(line => Object.fromEntries(line.split(",").map((v, i) => [keys[i], Number(v)])))
    .filter(r => r.gdi > 0 && r.user > 0);
  const start = ready.ready_ms + run.idle_ms;
  const stop = start + run.scroll_ms;
  const before = t => rows.findLast(s => s.unix_ms <= t);
  const idle = before(start);
  // As in the comparison, omit the interval spanning the beginning of movement.
  const moving = rows.filter(s => s.unix_ms > start + run.sample_ms && s.unix_ms <= stop);
  const last = before(stop);
  const first = rows.find(s => s.unix_ms > stop);
  const end = rows.at(-1);
  assert.ok(idle && first && last && end && moving.length);
  const delta = key => fmt(end[key] - idle[key]);
  summary.push({
    run: name, idle: fmt(idle.private_mb),
    mean: fmt(moving.reduce((sum, s) => sum + s.private_mb, 0) / moving.length),
    before: fmt(last.private_mb), after: fmt(first.private_mb), end: fmt(end.private_mb),
    boundary: fmt(first.private_mb - last.private_mb), total: delta("private_mb"),
    resident: delta("private_working_mb"), vram: delta("gpu_dedicated_mb"),
  });
  if (run.scroll_ms > 12500) {
    const passes = Array.from({ length: run.scroll_ms / 12500 }, (_, i) => fmt(before(start + 12500 * (i + 1)).private_mb));
    console.log(name + " last sample per pass (MiB)", passes.join(", "));
  }
}
console.table(summary);
