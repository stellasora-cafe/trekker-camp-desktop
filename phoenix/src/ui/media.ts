// SPDX-License-Identifier: Apache-2.0

import { context, Image, signal, untracked, type Accessor } from "nsh";
import { PhoenixMedia } from "phoenix-native";

// A retained page can stop drawing its images without losing its scroll state.
export const MediaActive = context<Accessor<boolean>>(() => true);
// The composer blurs its backdrop. Keep images and text mounted there, but
// avoid recomputing the full-window blur for every MFM animation tick.
export const MotionCovered = context<Accessor<boolean>>(() => false);
const background = signal(false);
export const mediaHidden: Accessor<boolean> = background;

// NSH owns image bytes, the shared decoder pool and the lifetime of its load
// tickets. Never keep a second image cache or copy pixels into QuickJS.
const counts = { mounted: 0, active: 0, loads: 0, errors: 0 };
export function imageMounted() {
  counts.mounted++;
  return () => { counts.mounted--; };
}
export function imageActive() {
  counts.active++;
  return () => { counts.active--; };
}
export function imageLoaded() { counts.loads++; }
export function imageFailed() { counts.errors++; }

export function mediaStats() {
  return {
    ...PhoenixMedia.stats(), ...counts,
    hidden: untracked(background), prefetchQueued: queue.size, prefetchRunning: running,
  };
}

// Resource-revision checks leave room for foreground images (NSH allows
// four concurrent downloads per host). Visible images use Image directly.
const PREFETCH_LIMIT = 2;
export const STATIC_IMAGE_WINDOW = 128;
interface Check {
  url: string;
  resolve(): void;
  reject(reason: unknown): void;
  promise: Promise<void>;
}
const checks = new Map<string, Check>();
const queue = new Set<Check>();
let running = 0;
let pendingTrim: ReturnType<typeof setTimeout> | undefined;

function drain() {
  while (queue.size && running < PREFETCH_LIMIT && !untracked(background)) {
    const job = queue.values().next().value!;
    queue.delete(job);
    running++;
    void fetchImage(job);
  }
}

async function fetchImage(job: Check) {
  try {
    await Image.prefetch(job.url);
    job.resolve();
  } catch (error) {
    job.reject(error);
  } finally {
    running--;
    if (checks.get(job.url) === job) checks.delete(job.url);
    drain();
  }
}

export function prefetchMedia(url: string): Promise<void> {
  const current = checks.get(url);
  if (current) return current.promise;
  // Overlapping revisions can queue more than one window of checks. Keep
  // the newest window. Rejected checks retain the last working revision.
  if (queue.size >= STATIC_IMAGE_WINDOW) {
    const stale = queue.values().next().value!;
    queue.delete(stale);
    checks.delete(stale.url);
    stale.reject(new Error("资源版本已更新"));
  }
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((ok, fail) => { resolve = ok; reject = fail; });
  const job = { url, promise, resolve, reject };
  checks.set(url, job);
  queue.add(job);
  drain();
  return promise;
}

export function setMediaBackground(hidden: boolean) {
  PhoenixMedia.background(hidden);
  background.set(hidden);
  if (hidden) PhoenixMedia.clear();
  else drain();
}

// Called at an account/site boundary. NSH has no abort handle for an
// already-issued prefetch. Its result must not validate the next site's URL.
export function clearMedia() {
  for (const job of checks.values()) job.reject(new Error("站点已切换"));
  checks.clear();
  queue.clear();
  clearTimeout(pendingTrim);
  PhoenixMedia.clear();
  // The platform can apply the source removals after the new page has
  // resumed. Sweep once more when those last leases have reached the LRU.
  if (untracked(background) && PhoenixMedia.stats().decodedBytes > 0) {
    pendingTrim = setTimeout(() => PhoenixMedia.clear(), 1000);
  }
}
