// SPDX-License-Identifier: Apache-2.0
// Executed inside linux-endurance.sh's dedicated, disposable Xvfb session.
import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { appendFileSync, existsSync, openSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { promisify } from "node:util";

assert.equal(process.platform, "linux");
assert(existsSync("/.dockerenv") && /^:\d+$/.test(process.env.DISPLAY) &&
  process.env.XAUTHORITY?.includes("/xvfb-run."), "Private test display required");
const exe = resolve(process.argv[2]);
const read = file => readFileSync(file, "utf8");
assert.equal(JSON.parse(read(join(dirname(exe), "nsh/app.json"))).id, "cafe.stellasora.camp.phoenix.endurance30284");
const config = JSON.parse(read("scenario.json"));
const tickRate = Number(execFileSync("getconf", ["CLK_TCK"]));
const log = "/results/process.csv";
writeFileSync(log, "elapsed_ms,unix_ms,working_mb,private_working_mb,cpu_core_pct,fds,threads\n");
const output = openSync("/results/client.log", "w");
const start = performance.now();
const child = spawn(exe, [], { stdio: ["ignore", output, output] });
const exit = once(child, "exit");
const proc = "/proc/" + child.pid;
const xdo = (...args) => execFileSync("xdotool", args, { encoding: "utf8", timeout: 5000 }).trim();
const run = promisify(execFile);
let sampleTime = start, ticks = 0, events = 0, windowId;
function sample() {
  const stat = read(proc + "/stat").split(") ").at(-1).split(" ");
  const total = Number(stat[11]) + Number(stat[12]);
  const now = performance.now();
  const cpu = (total - ticks) / tickRate * 100000 / (now - sampleTime);
  ticks = total;
  sampleTime = now;
  const smaps = read(proc + "/smaps_rollup");
  const mib = key => Number(smaps.match(new RegExp("^" + key + ":\\s+(\\d+)", "m"))[1]) / 1024;
  const row = [now - start, Date.now(), mib("Rss"), mib("Private_Clean") + mib("Private_Dirty"),
    cpu, readdirSync(proc + "/fd").length, Number(stat[17])];
  assert(row.every(Number.isFinite));
  appendFileSync(log, row.map(n => +n.toFixed(4)).join(",") + "\n");
}

try {
  const deadline = start + Math.max(config.duration + 600000, config.rows * 2500 + 120000);
  while (child.exitCode === null && child.signalCode === null) {
    const now = performance.now();
    assert(now < deadline, "Linux client timeout");
    if (now - sampleTime >= (now - start < 180000 ? 500 : 5000)) {
      try { sample(); } catch (error) {
        if (existsSync("result.json") || !existsSync(proc)) break;
        throw error;
      }
    }
    if (!existsSync("scroll-start") || existsSync("scroll-end") || existsSync("scroll-paused")) {
      await wait(100);
      continue;
    }
    if (!windowId) {
      windowId = xdo("search", "--onlyvisible", "--pid", String(child.pid), "--name", "Phoenix").split("\n")[0];
      assert(windowId && Number(xdo("getwindowpid", windowId)) === child.pid);
      xdo("windowactivate", "--sync", windowId, "mousemove", "--window", windowId, "720", "450");
      execFileSync("import", ["-silent", "-window", windowId, "/results/first.png"], { timeout: 8000 });
    }
    assert.equal(xdo("getactivewindow"), windowId);
    await run("xdotool", ["click", "--repeat", "5", "--delay", "70", "5"], { timeout: 3000 });
    events += 5;
  }
  const [code] = await exit;
  assert.equal(code, 0);
  assert(events > 0);
  writeFileSync("/results/wheel.json", JSON.stringify({ events, button: 5, display: "Xvfb" }) + "\n");
} finally {
  if (child.exitCode === null && child.signalCode === null) child.kill();
}
