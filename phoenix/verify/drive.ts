// SPDX-License-Identifier: Apache-2.0
// Connected only in a temporary copy of the DrivePicker test window.
import { lifecycle, pixelRatio, windowSize, type ListRef, type ViewToken } from "nsh";
import { Application, Window } from "nsh/desktop";
import { PhoenixMedia } from "phoenix-native";
import type { DriveFile } from "../src/camp/types";
import { mediaStats, setMediaBackground } from "../src/ui/media";

const origin = "http://127.0.0.1:0";
export const thumbnail = (n: number) => origin + "/thumbnail/" + n + ".png";
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let list: ListRef | undefined;
let rows: (() => DriveFile[]) | undefined;
let visible: number[] = [];
let next: number[] = [];
let queued = false;
const sources = new Map<object, string>();
const loaded = new Map<object, string>();
const exposed = [new Set<number>(), new Set<number>()];
const samples: ReturnType<typeof sample>[] = [];
let pass = 0;
let moving = false;
let entries = 0;
let pendingOnEntry = 0;
let started = 0;

export function bind(ref: ListRef, files: () => DriveFile[]) {
  list = ref;
  rows = files;
}

export function thumbnailSource(cell: object, url?: unknown) {
  if (typeof url === "string") sources.set(cell, url);
  else {
    sources.delete(cell);
    loaded.delete(cell);
  }
}

export function thumbnailReady(cell: object, url: unknown) {
  if (typeof url === "string") loaded.set(cell, url);
}

export function viewed(tokens: ViewToken<DriveFile>[]) {
  // A window change can report both the old indices and their corrected
  // positions in a single turn. Record the range at the next display tick.
  next = tokens.map(({ item }) => Number(item.id.slice(1)));
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    if (!list) return;
    const ready = new Set(loaded.values());
    for (const n of next) {
      exposed[pass].add(n);
      if (moving && !visible.includes(n)) {
        entries++;
        if (!ready.has(thumbnail(n))) pendingOnEntry++;
      }
    }
    visible = next;
  });
}

function sample(event: string) {
  const bound = new Set(sources.values()), ready = new Set(loaded.values());
  return { event, ms: Math.round(performance.now() - started), rows: rows?.().length ?? 0,
    first: visible[0], last: visible.at(-1), visible: visible.length,
    unbound: visible.filter(n => !bound.has(thumbnail(n))),
    waiting: visible.filter(n => !ready.has(thumbnail(n))), ...mediaStats() };
}

async function waitFor(ok: () => boolean, label: string) {
  const end = performance.now() + 5000;
  while (!ok()) {
    if (performance.now() >= end) throw Error("Timeout at " + label);
    await pause(35);
  }
}

async function stage(name: string, ms: number) {
  await pause(ms);
  samples.push(sample(name));
}

// Seek to the next row by the file's current position in the window. A page
// swap invalidates the previous row number and the old absolute offset.
async function scroll(from: number, to: number, step: number) {
  moving = true;
  for (let n = from; step > 0 ? n <= to : n >= to; n += step) {
    const index = () => rows!().findIndex(item => item.id === "f" + n);
    await waitFor(() => index() >= 0, "page with f" + n);
    if (lifecycle() === "background") throw Error("Window left the foreground");
    list!.scrollToIndex({ index: index(), viewPosition: 0.5, animated: false });
    await stage(step > 0 ? "down" : "up", 110);
  }
  moving = false;
}

async function exercise(open: () => void, close: () => void) {
  started = performance.now();
  setMediaBackground(false);
  samples.push(sample("empty"));
  open();
  await waitFor(() => !!list && mediaStats().loads > 0, "first thumbnail");
  await stage("first", 1000);
  await scroll(1, 151, 5);
  await stage("middle", 1000);
  await stage("middle-idle", 3000);
  // NSH 0.9.0 Budget::clear leaves all current leases in place.
  PhoenixMedia.clear();
  await stage("middle-leased", 600);
  await scroll(156, 306, 5);
  await stage("bottom", 1000);
  pass = 1;
  for (const n of visible) exposed[pass].add(n);
  await scroll(306, 1, -5);
  await stage("top", 1000);
  close();
  list = undefined;
  rows = undefined;
  visible = [];
  await stage("closed", 350);
  await stage("closed-idle", 2000);
  PhoenixMedia.clear();
  await stage("closed-cleared", 600);
}

export function run(open: () => void, close: () => void) {
  setTimeout(async () => {
    let error = "";
    try {
      await exercise(open, close);
    } catch (cause) {
      error = String(cause);
    }
    try {
      const result = { error, size: windowSize(), scale: pixelRatio(), visible: Window.get("main")?.state()?.visible,
        coverage: exposed.map(ids => ids.size), entries, pendingOnEntry, samples };
      const response = await fetch(origin + "/result", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(result) });
      await response.text();
    } finally {
      Application.quit();
    }
  }, 100);
}
