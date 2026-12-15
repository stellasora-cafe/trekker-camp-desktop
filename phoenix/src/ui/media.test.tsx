// SPDX-License-Identifier: Apache-2.0

import { expect, open, test } from "nsh/test";
import { carouselLayout } from "../features/Media";
import { zoomAt } from "../features/MediaViewer";

const entry = "./mediaProbe.tsx";

test("media releases hidden sources and guards sensitive previews", async () => {
  const app = await open(entry, { width: 800, height: 480, platform: "windows" });
  const stats = async (expected: string) => {
    await app.press("读数");
    await app.waitFor(expected);
  };
  await stats("1/1/25165824/4194304/0/0");
  expect(app.shows("显示敏感内容")).toBe(true);
  const initial = app.layout("pinned");
  await app.press("media-private");
  await stats("2/2/25165824/4194304/0/0");
  await app.press("隐藏敏感内容");
  await stats("1/1/25165824/4194304/0/0");
  await app.press("media-private");
  await app.press("换图");
  await stats("1/1/25165824/4194304/0/0");
  expect(app.shows("显示敏感内容")).toBe(true);
  await app.press("media-private");
  await app.press("media-private");
  await app.waitFor("关闭图片");
  await app.keyboard.press("Escape");
  await app.waitFor("隐藏敏感内容");
  await app.press("切页");
  await stats("1/0/25165824/4194304/0/0");
  expect(app.layout("pinned")).toEqual(initial);
  await app.press("切页");
  await stats("1/1/25165824/4194304/0/0");
  await app.press("后台");
  await app.waitFor("后台模式");
  await stats("1/0/0/0/0/0");
  await app.press("预取");
  await app.waitFor("预取已合并");
  await stats("1/0/0/0/0/1");
  await app.press("清理");
  await app.waitFor("旧请求已失效");
  await stats("1/0/0/0/0/0");
  await app.press("队列");
  await app.waitFor("已淘汰旧验证");
  await stats("1/0/0/0/0/128");
  await app.press("清理");
  await stats("1/0/0/0/0/0");
  await app.press("前台");
  await app.waitFor("前台模式");
  await stats("1/1/25165824/4194304/0/0");
  await app.press("卸载");
  await stats("0/0/25165824/4194304/0/0");
});

test("carousel uses the Web proportions and zoom maintains a bounded focus point", () => {
  const file = (id: string, width: number, height: number) => ({
    id, properties: { width, height }, type: "image/png", name: id, url: "", thumbnailUrl: null, isSensitive: false,
  });
  const sizes = carouselLayout([file("a", 300, 300), file("b", 3000, 400), file("c", 20, 500)], 640);
  expect(sizes.items.map(item => [item.x, item.width])).toEqual([[0, 280], [288, 544], [840, 140]]);
  expect(sizes.stops).toEqual([0, 288, 340]);
  const screen = { width: 900, height: 640 };
  const initial = { x: 0, y: 0, scale: 1 };
  const focus = { x: 720, y: 140 };
  const closer = zoomAt(screen, 2, initial, 2, focus);
  expect(closer).toEqual({ x: -270, y: 130, scale: 2 });
  expect(zoomAt(screen, 2, closer, 0.5, focus)).toEqual(initial);
  expect(zoomAt(screen, 0.25, initial, 4, focus).x).toBe(0);
  expect(zoomAt(screen, 1, initial, 20, focus).scale).toBe(8);
});

test("multi-image navigation, hidden neighbors, keyboard and release after dismissal", async () => {
  const app = await open(entry, { width: 900, height: 640, platform: "windows", reducedMotion: true, clock: {} });
  await app.press("多图");
  await app.waitFor("gallery-next-a");
  const first = app.layout("media-a")!;
  const second = app.layout("media-b")!;
  expect([first.width, first.height, second.x - first.x, second.width]).toEqual([280, 280, 288, 560]);
  expect(app.shows("gallery-prev-a")).toBe(false);
  await app.press("gallery-next-a");
  await app.waitFor("gallery-prev-a");
  expect(app.layout("media-private")!.x).toBe(first.x);
  await app.press("gallery-prev-a");
  await app.waitUntil(() => app.layout("media-b")!.x === first.x);
  await app.press("gallery-prev-a");
  await app.waitUntil(() => !app.shows("gallery-prev-a"));
  await app.press("media-a");
  await app.waitFor("photo-a");
  expect(app.layout("photo-a")).toMatchObject({ width: 900, height: 640 });
  await app.press("photo-a");
  await app.waitFor("还原图片");
  await app.press("photo-a");
  await app.waitFor("放大图片");
  await app.keyboard.press("ArrowRight");
  await app.waitFor("photo-b");
  await app.press("photo-next");
  await app.waitFor("photo-reveal");
  expect(app.shows("photo-private")).toBe(false);
  expect(app.texts().join("").includes("预览测试")).toBe(false);
  await app.press("photo-reveal");
  await app.waitFor("photo-private");
  await app.keyboard.press("ArrowLeft");
  await app.waitFor("photo-b");
  await app.press("photo-next");
  await app.waitFor("photo-private");
  await app.press("photo-close");
  await app.waitUntil(() => !app.shows("photo-dialog"));
  await app.press("media-b");
  await app.waitFor("photo-b");
  await app.press("photo-next");
  await app.waitFor("photo-reveal");
  await app.keyboard.press("Escape");
  await app.waitUntil(() => !app.shows("photo-dialog"));
  await app.press("卸载");
  await app.press("读数");
  await app.waitFor("0/0/25165824/4194304/0/0");
});

test("a single picture keeps the available width when the window limits its height", async () => {
  const app = await open(entry, { width: 900, height: 640, platform: "windows", reducedMotion: true, clock: {} });
  await app.waitFor("media-private");
  expect(app.layout("media-private")).toMatchObject({ width: 876, height: 320 });
  await app.setViewport(720, 580);
  await app.waitUntil(() => app.layout("media-private")?.width === 696);
  expect(app.layout("media-private")).toMatchObject({ width: 696, height: 290 });
});

test("gallery actions stay in the dialog and a swipe never exposes a hidden neighbor", async () => {
  const app = await open(entry, { width: 900, height: 640, platform: "windows", reducedMotion: true, clock: {} });
  await app.press("多图");
  await app.waitFor("photo-menu-a");
  await app.press("photo-menu-a");
  await app.waitFor("查看图片");
  expect(app.shows("photo-dialog")).toBe(false);
  await app.press("查看图片");
  await app.waitFor("photo-a");
  await app.press("photo-menu");
  await app.waitFor("复制图片链接");
  await app.keyboard.press("Escape");
  await app.waitUntil(() => !app.shows("复制图片链接"));
  await app.waitFor("photo-a");
  await app.drag("photo-a", { x: -190 });
  await app.waitFor("photo-b");
  await app.drag("photo-b", { x: -190 });
  await app.waitFor("photo-reveal");
  expect(app.shows("photo-private")).toBe(false);
  expect(app.shows("photo-menu")).toBe(false);
  await app.press("photo-previous");
  await app.waitFor("photo-b");
  await app.drag("photo-b", { y: 130 });
  await app.waitUntil(() => !app.shows("photo-dialog"));
  await app.press("media-a");
  await app.waitFor("photo-a");
  await app.press("photo-a", { position: { x: 70, y: 140 } });
  await app.waitUntil(() => !app.shows("photo-dialog"));
});
