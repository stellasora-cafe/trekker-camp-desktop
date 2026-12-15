// SPDX-License-Identifier: Apache-2.0
// Injected into an isolated copy by endurance.mjs. Absent from the distributed application.
import { effect, lifecycle, perfStats, setFpsEnabled, type ListRef, type ViewToken } from "nsh";
import { Application, Window } from "nsh/desktop";
import type { AppModel } from "../src/app/model";
import { LOCAL } from "../src/app/resources";
import { WINDOWS } from "../src/app/window";
import type { Note } from "../src/camp";
import { mfmStats } from "../src/ui/mfm";
import { mediaStats } from "../src/ui/media";

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
const start = performance.now();
const visited = new Uint8Array(20000);
const exposed = new Uint8Array(20000);
let exposures = 0;
let list: ListRef | undefined;
let visible: string[] = [];
let viewUpdates = 0;
let lastView = "";
let measured: unknown;
let dwell: ReturnType<typeof setTimeout>;
let unique = 0;
let pages = 0;
let phase = "boot";
let high = 0;
let discontinuities = 0;
let maxSkip = 0;
let highestId = 0;
let changedAt = 0;
let maxGap = 0;
let current: AppModel;
let posting = false;
let watchdog: ReturnType<typeof setInterval>;
const span = new Uint32Array(5001);
let ticks = 0;
let late = 0;
let offset = 0;

export function bindList(value: ListRef) { list = value; }
export function observeOffset(y: number) { offset = y; }
export function observeRows(rows: ViewToken<Note>[]) {
  viewUpdates++;
  lastView = [rows.length, rows[0]?.key, current?.page(), lifecycle()].join("/");
  clearTimeout(dwell);
  if (!current || current.page() !== "timeline" || lifecycle() === "background" || !rows.length) return;
  const next = rows.map(row => row.item.id);
  for (const id of next) {
    const index = Number(id.slice(1)) - 1;
    if (id.startsWith("p") && index >= 0 && index < exposed.length && !exposed[index]) {
      exposed[index] = 1;
      exposures++;
    }
  }
  if (phase === "scroll" && visible.length) {
    const gap = Number(next[0].slice(1)) - Number(visible[visible.length - 1].slice(1)) - 1;
    if (gap > 0) {
      discontinuities++;
      maxSkip = Math.max(maxSkip, gap);
      if (discontinuities <= 24) void send("jump " + visible.at(-1) + " to " + next[0]).catch(() => {});
    }
  }
  visible = next;
  dwell = setTimeout(countVisible, 40);
}
function countVisible() {
  if (current.page() !== "timeline" || lifecycle() === "background") return;
  for (const id of visible) {
    const index = Number(id.slice(1));
    if (id[0] !== "p" || !Number.isInteger(index) || index < 1 || index > visited.length) throw Error("Unexpected row ID");
    highestId = Math.max(highestId, index);
    if (visited[index - 1]) continue;
    visited[index - 1] = 1;
    unique++;
    changedAt = performance.now();
  }
}

function reportFrame(ms: number) {
  ticks++;
  if (ms > 16.67) late++;
  span[Math.min(5000, Math.round(ms * 10))]++;
  maxGap = Math.max(maxGap, ms);
}
function percentile(q: number) {
  let left = ticks * q;
  for (let i = 0; i < span.length; i++) if ((left -= span[i]) <= 0) return i / 10;
  return 500;
}
function snapshot(event: string) {
  const m = mfmStats();
  const media = mediaStats();
  const size = current.notes().length;
  high = Math.max(high, size);
  return {
    event, phase, elapsedMs: Math.round(performance.now() - start), stamp: Date.now(),
    page: current.page(), auth: current.auth(), connection: current.connection(), error: !!current.error(),
    font: current.fontFamily(), size, high, visible, highestId, unique, exposures, pages, offset, viewUpdates, discontinuities, maxSkip, lastView, measured, list: !!list,
    replies: current.replies().length, notifications: current.notifications().length,
    unread: current.unread(), pending: current.pendingCount(), lifecycle: lifecycle(), media, mfm: m,
    frames: { ticks, p50: percentile(.5), p95: percentile(.95), p99: percentile(.99), late, maxGap }, perf: perfStats(),
  };
}
async function send(event: string) {
  const report = snapshot(event);
  const result = await fetch(LOCAL + "/evidence", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(report) });
  if (!result.ok) throw Error("evidence unavailable");
  await result.text();
}
async function until(predicate: () => boolean, label: string, timeout = 15000) {
  const deadline = performance.now() + timeout;
  while (!predicate()) {
    if (performance.now() > deadline) throw Error("timeout " + label);
    await sleep(40);
  }
}
async function switchPages(count: number) {
  phase = "navigation";
  for (let i = 0; i < count / 2; i++) {
    const id = visible[0] ?? current.notes()[0].id;
    const action = Math.floor(pages / 2) % 4;
    if (action === 0) current.showDetail(id);
    else if (action === 1) current.showNotifications();
    else if (action === 2) current.showSettings();
    else current.showComposer();
    await until(() => current.page() !== "timeline" && (action !== 0 || current.detail()?.id === id && !current.detailLoading()), "page");
    await frame();
    await sleep(200);
    pages++;
    if (i % 10 === 0) await send("page");
    current.back();
    await until(() => current.page() === "timeline", "back");
    await frame();
    await sleep(150);
    pages++;
    if (current.replies().length || current.detail()) throw Error("detail retained after return");
  }
  await send("pages-complete");
}

async function browse(goal: number, driver: "wheel" | "offset") {
  phase = "scroll";
  let previous = performance.now();
  let boundary = current.notes()[0]?.id;
  changedAt = previous;
  let lastMilestone = unique;
  while (unique < goal) {
    await frame();
    const now = performance.now();
    if (lifecycle() === "background") {
      changedAt = previous = now;
      await sleep(200);
      continue;
    }
    if (current.page() !== "timeline" || !list || !current.account()) throw Error("timeline closed");
    const dt = now - previous;
    previous = now;
    reportFrame(dt);
    if (now - changedAt > 25000) throw Error("no new visible rows");
    // Wheel mode receives native WM_MOUSEWHEEL deltas from our test runner.
    // Offset mode replays the original absolute-position driver as a control.
    if (driver === "offset") {
      const head = current.notes()[0]?.id;
      if (boundary !== head || current.loadingMore()) {
        boundary = head;
        continue;
      }
      list.scrollToOffset({ offset: offset + Math.min(dt, 50) * 1.15, animated: false });
    }
    high = Math.max(high, current.notes().length);
    if (high > WINDOWS.timeline) throw Error("timeline overflow");
    if (unique - lastMilestone >= 500) {
      lastMilestone = unique;
      void send("milestone").catch(() => {});
    }
  }
  phase = "settle";
  await send("last-scroll");
  await sleep(6000);
  await send("settled");
}

async function exercise() {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(LOCAL)) throw Error("Local test site required");
  const config = await (await fetch(LOCAL + "/scenario")).json() as { rows: number; switches: number; duration: number; driver: "wheel" | "offset" };
  setFpsEnabled(true);
  await until(() => current.auth() === "guest" && current.origin() === LOCAL, "startup");
  await until(() => lifecycle() !== "background", "visible window");
  await current.login();
  await until(() => !!current.account() && !!list && !!current.notes().length, "timeline");
  await frame();
  measured = await list!.measure();
  await send("first-layout");
  if (!visible.length) {
    list!.scrollToOffset({ offset: 670, animated: false });
    await sleep(350);
    list!.scrollToOffset({ offset: 0, animated: false });
    await sleep(350);
  }
  await until(() => unique > 0, "first visible post");
  await send("ready");
  const ready = performance.now();
  watchdog = setInterval(() => {
    if (posting) return;
    posting = true;
    void send("sample").catch(() => {}).finally(() => { posting = false; });
  }, 5000);
  await sleep(4000);
  await send("idle");
  await switchPages(config.switches);
  await browse(config.rows, config.driver);
  phase = "hidden";
  const main = Window.get("main");
  main?.hide();
  await sleep(5000);
  await send("hidden");
  if (!mediaStats().hidden || mediaStats().active || mediaStats().decodedBytes || mfmStats().activeAnimations) throw Error("hidden resources retained");
  main?.show();
  await until(() => lifecycle() !== "background", "restore window");
  await sleep(2500);
  await send("restored");
  if (!mediaStats().active || mediaStats().hidden) throw Error("media did not resume");
  phase = "long-run";
  const due = ready + config.duration;
  while (performance.now() < due) {
    await sleep(Math.min(60000, due - performance.now()));
    if (performance.now() >= due) break;
    if (current.auth() !== "signedIn" || current.error()) throw Error("session lost or page error");
    if (lifecycle() === "background") continue;
    const target = Math.min(current.notes().length - 2, 40 + Math.floor((performance.now() - ready) / 60000) % 100);
    list!.scrollToIndex({ index: target, animated: true });
    await sleep(1100);
    await switchPages(2);
    phase = "long-run";
  }
  if (current.auth() !== "signedIn" || current.error() || current.pendingCount() > WINDOWS.pending) throw Error("invalid session after soak");
  await send("finished");
}
export function drive(app: AppModel) {
  current = app;
  // Native wheel messages go straight to the test window. Stop them even if
  // a session lock or display transition suspends animation-frame callbacks.
  let last = Promise.resolve();
  effect(() => {
    const hidden = lifecycle() === "background";
    last = last.then(async () => {
      const result = await fetch(LOCAL + "/visibility", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hidden }) });
      await result.text();
    }).catch(() => {});
  });
  void exercise().catch(error => send("failed " + String(error))).finally(() => {
    clearInterval(watchdog);
    clearTimeout(dwell);
    Application.quit();
  });
}
