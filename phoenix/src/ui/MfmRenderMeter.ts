// SPDX-License-Identifier: Apache-2.0
// Imported solely by the instrumented copy built by MfmRenderBench.mjs.
import { Storage } from "nsh";
import { mfmStats } from "./mfm";

let run = 0;
let instance: ReturnType<typeof start> | undefined;

export function mapFixture(src: string, gif: string, camp: string, wide: string) {
  if (src.endsWith("/media/000.gif")) return gif;
  if (src.endsWith("/emoji/camp.webp")) return camp;
  if (src.endsWith("/emoji/wide.webp")) return wide;
  return src;
}

function start(text: string, nowUs: () => number) {
  const mediaMask = (text.includes(":camp:") ? 1 : 0) + (text.includes("$[img 1]") ? 2 : 0);
  return {
    run: ++run, mediaMask, before: mfmStats(), width: 0, height: 0, layoutMs: -1,
    queued: false, epochUs: nowUs(), begin: performance.now(),
  };
}

export function toggleMeter(opening: boolean, text: string, nowUs: () => number) {
  instance = opening ? start(text, nowUs) : undefined;
}

// Tag the native view so a concurrent, unrelated frame cannot satisfy this probe.
export function meterId() {
  const s = instance;
  return s ? "MFM/" + (s.epochUs + "/" + s.mediaMask) : undefined;
}

export function measured(width: number, height: number) {
  const s = instance;
  if (!s || width <= 0 || height <= 0) return;
  if (s.layoutMs < 0) s.layoutMs = performance.now() - s.begin;
  s.width = width;
  s.height = height;
  queue(s);
}

function queue(s: ReturnType<typeof start>) {
  if (s.queued) return;
  s.queued = true;
  requestAnimationFrame(() => {
    const frameMs = performance.now() - s.begin;
    requestAnimationFrame(() => {
      if (instance !== s) return;
      const secondMs = performance.now() - s.begin;
      const b = s.before;
      const a = mfmStats();
      // Only counters leave the app. The report is written after both callbacks.
      void Storage.setItem("mfm.render." + s.run, JSON.stringify({
        epochUs: s.epochUs, layoutMs: s.layoutMs, mediaMask: s.mediaMask, frameMs, secondMs,
        width: s.width, height: s.height, parses: a.parses - b.parses, bytes: a.bytes - b.bytes,
        nodes: a.nodes - b.nodes, fallbacks: a.fallbacks - b.fallbacks, hits: a.hits - b.hits,
        live: a.liveTrees - b.liveTrees, animations: a.activeAnimations - b.activeAnimations,
        parseUs: a.parseUs - b.parseUs, transferUs: a.transferUs - b.transferUs, callUs: a.callUs - b.callUs,
      }));
    });
  });
}
