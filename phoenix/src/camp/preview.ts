// SPDX-License-Identifier: Apache-2.0
import type { LinkPreview } from "./types";

type Receive = (info: LinkPreview | null) => void;
interface PreviewRequest {
  href: string;
  controller: AbortController;
  watchers: Set<Receive>;
}
const CAPACITY = 64;
const CONCURRENCY = 2;
const skip = () => {};

function image(origin: string, value: unknown) {
  if (typeof value !== "string" || !value || value.length > 4096) return;
  const url = URL.parse(value, origin);
  if (!url || url.username || url.password) return;
  if (url.origin === origin || (url.protocol === "https:" && url.hostname.endsWith(".stellasora.cafe"))) return url.href;
}

// The site resolves public metadata. The client never fetches a linked page or sends a session token.
export function createPreviews(origin: string, send: typeof fetch) {
  const pending = new Map<string, PreviewRequest>();
  const queue = new Set<PreviewRequest>();
  const cache = new Map<string, { info: LinkPreview | null; expires: number }>();
  let running = 0;

  async function load(job: PreviewRequest): Promise<LinkPreview | null> {
    const timeout = setTimeout(() => job.controller.abort(), 8000);
    const text = (v: unknown, length: number) => typeof v === "string" ? v.trim().slice(0, length) : "";
    try {
      const response = await send(origin + "/url?url=" + encodeURIComponent(job.href) + "&lang=zh-CN", {
        credentials: "omit", redirect: "manual", signal: job.controller.signal,
      });
      if (!response.ok || response.redirected) return null;
      const info = await response.json() as Record<string, unknown> | null;
      if (!info || typeof info.url !== "string" || !info.url) return null;
      return {
        title: text(info.title, 512), description: text(info.description, 86), sitename: text(info.sitename, 128),
        icon: image(origin, info.icon), thumbnail: info.sensitive ? undefined : image(origin, info.thumbnail),
      };
    } catch { return null; }
    finally { clearTimeout(timeout); }
  }

  function drain() {
    while (running < CONCURRENCY && queue.size) {
      const job = queue.values().next().value!;
      queue.delete(job);
      running++;
      void load(job).then(info => {
        if (pending.get(job.href) !== job) return;
        pending.delete(job.href);
        cache.set(job.href, { info, expires: Date.now() + (info ? 300000 : 30000) });
        if (cache.size > CAPACITY) cache.delete(cache.keys().next().value!);
        for (const receive of job.watchers) receive(info);
      }).finally(() => {
        running--;
        drain();
      });
    }
  }

  function watch(href: string, receive: Receive) {
    const url = URL.parse(href, origin);
    if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password || url.href.length > 4096) {
      receive(null);
      return skip;
    }
    url.hash = "";
    const key = url.href;
    const cached = cache.get(key);
    if (cached) {
      cache.delete(key);
      if (cached.expires > Date.now()) {
        cache.set(key, cached);
        receive(cached.info);
        return skip;
      }
    }
    let job = pending.get(key);
    if (!job) {
      job = { href: key, controller: new AbortController(), watchers: new Set() };
      pending.set(key, job);
      queue.add(job);
    }
    job.watchers.add(receive);
    drain();
    return () => {
      job.watchers.delete(receive);
      if (!job.watchers.size && pending.get(key) === job) {
        pending.delete(key);
        queue.delete(job);
        job.controller.abort();
      }
    };
  }

  function clear() {
    cache.clear();
    queue.clear();
    for (const job of pending.values()) job.controller.abort();
    pending.clear();
  }
  return { watch, clear };
}
