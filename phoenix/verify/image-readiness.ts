// SPDX-License-Identifier: Apache-2.0
// Loaded by the Windows fast-wheel verification copy only. Each attachment
// has a distinct ?note=N URL and the input never contains a second file.
import type { ViewToken } from "nsh";
import type { Note } from "../src/camp";

const bindings = new Map<object, { url: string; loaded: number }>();
const seen = new Uint8Array(20000);
export const pictures = { entries: 0, folded: 0, missing: 0, late: 0, fading: 0, ready: 0, minReady: 60000 };

export function lease(cell: object, url?: unknown) {
  if (typeof url === "string" && url.includes("?note=")) bindings.set(cell, { url, loaded: 0 });
  else bindings.delete(cell);
}

export function loaded(cell: object, url: unknown) {
  const item = bindings.get(cell);
  if (item && item.url === url) item.loaded = performance.now();
}

export function watch(rows: ViewToken<Note>[]) {
  const targets: { url: string; folded: boolean }[] = [];
  for (const { item } of rows) {
    const id = Number(item.id.slice(1)) - 1;
    const url = item.files?.[0]?.url;
    if (!url || id < 0 || id >= seen.length || seen[id]) continue;
    seen[id] = 1;
    // Only the number of lines triggers collapse in the fixed test corpus.
    // An unexpected absence in a short card is a separate failure.
    targets.push({ url, folded: (item.text ?? "").split("\n").length > 9 });
  }
  if (!targets.length) return;
  requestAnimationFrame(() => {
    const now = performance.now();
    for (const { url, folded } of targets) {
      pictures.entries++;
      const item = Array.from(bindings.values()).find(it => it.url === url);
      if (!item && folded) pictures.folded++;
      else if (!item) pictures.missing++;
      else if (!item.loaded) pictures.late++;
      else {
        const ms = now - item.loaded;
        pictures.minReady = Math.min(pictures.minReady, Math.round(ms));
        if (ms < 175) pictures.fading++;
        else pictures.ready++;
      }
    }
  });
}
