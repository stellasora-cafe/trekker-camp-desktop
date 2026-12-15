// SPDX-License-Identifier: Apache-2.0

import { expect, test } from "nsh/test";
import { createPreviews } from "./preview";
import type { LinkPreview } from "./types";

const origin = "https://camp.stellasora.cafe";
const href = "https://example.com/trip?a=b";

test("preview metadata never includes the device session, fragments or third-party image requests", async () => {
  const calls: string[] = [];
  const previews = createPreviews(origin, async (url, init) => {
    calls.push(String(url));
    expect(init?.credentials).toBe("omit");
    expect(init?.headers).toBe(undefined);
    expect(init?.redirect).toBe("manual");
    return Response.json({ url: href, title: " 星空 ", thumbnail: "/proxy/stars.webp",
      icon: "https://elsewhere.example/tracker.png", sensitive: true });
  });
  const get = (link: string) => new Promise<LinkPreview | null>(resolve => previews.watch(link, resolve));
  const [one, two] = await Promise.all([get(href + "#1"), get(href + "#2")]);
  expect(one?.title).toBe("星空");
  expect(one?.icon).toBe(undefined);
  expect(one?.thumbnail).toBe(undefined);
  expect(one).toBe(two);
  expect(await get(href)).toBe(one);
  expect(await get("javascript:alert(1)")).toBe(null);
  expect(await get("https://friend:secret@example.com/")).toBe(null);
  expect(calls).toEqual([origin + "/url?url=" + encodeURIComponent(href) + "&lang=zh-CN"]);
  previews.clear();
  await get(href);
  expect(calls).toHaveLength(2);
});

test("only two previews fetch at a time and leaving a page cancels unobserved work", async () => {
  const requests: AbortSignal[] = [];
  let stale = 0;
  const previews = createPreviews(origin, async (_, init) => {
    const signal = init!.signal!;
    requests.push(signal);
    return new Promise<Response>(resolve => signal.addEventListener("abort", () => resolve(Response.json({}))));
  });
  const first = previews.watch(href, () => stale++);
  const same = previews.watch(href + "#stars", () => stale++);
  previews.watch(href + "2", () => stale++);
  previews.watch(href + "3", () => stale++);
  const queued = previews.watch(href + "4", () => stale++);
  expect(requests.length).toBe(2);
  first();
  expect(requests[0].aborted).toBe(false);
  queued();
  same();
  expect(requests[0].aborted).toBe(true);
  await new Promise(resolve => setTimeout(resolve, 2));
  expect(requests.length).toBe(3);
  previews.clear();
  await new Promise(resolve => setTimeout(resolve, 2));
  expect(requests.every(r => r.aborted)).toBe(true);
  expect(requests.length).toBe(3);
  expect(stale).toBe(0);
});

test("preview cache evicts older cards, keeps a bounded description and reuses site images", async () => {
  let requests = 0;
  const previews = createPreviews(origin, async () => {
    requests++;
    return Response.json({ url: href, description: "旅".repeat(120), icon: "/icon", thumbnail: "https://media.stellasora.cafe/p.webp" });
  });
  const get = (n: number) => new Promise<LinkPreview | null>(resolve => previews.watch(href + n, resolve));
  for (let i = 0; i < 65; i++) await get(i);
  const item = await get(64);
  expect(item?.description).toHaveLength(86);
  expect(item?.icon).toBe(origin + "/icon");
  expect(item?.thumbnail).toBe("https://media.stellasora.cafe/p.webp");
  expect(requests).toBe(65);
  await get(0);
  expect(requests).toBe(66);
});
