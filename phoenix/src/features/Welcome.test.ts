// SPDX-License-Identifier: Apache-2.0

import { expect, open, test } from "nsh/test";
import { launch, post } from "../../tests/fixtures";
import { createResources, LOCAL } from "../app/resources";
import type { DriveFile, Site } from "../camp";
import { featuredPass } from "./Welcome";

const entry = "../../App.tsx";
const file = (id: string, isSensitive = false): DriveFile => ({
  id, name: id + ".png", url: LOCAL + "/" + id + ".png", type: "image/png",
  thumbnailUrl: null, isSensitive, properties: { width: 300, height: 200 },
});
const notes = [post(1, { text: "活动预览" }), post(2, { cw: "新剧情感想", text: "剧情正文", files: [file("cw")] })];

test("classic intro, repeat and resume keep the same seam and native clock speed", () => {
  expect(featuredPass(1264, true, 0)).toEqual({ from: 0, end: -1408, duration: 30000 });
  expect(featuredPass(1264, true, -704)).toEqual({ from: -704, end: -1408, duration: 15000 });
  expect(featuredPass(1264, false, -128)).toEqual({ from: -128, end: -1408, duration: 30000 });
  expect(featuredPass(1264, false, -768)).toEqual({ from: -768, end: -1408, duration: 15000 });
  expect(featuredPass(1264, false, -1600).duration).toBe(0);
});

test("classic photo uses only the background URL and receives the new asset revision", async () => {
  const store = createResources(async () => ({ family: "Test" }), async () => {});
  const meta = { bannerUrl: "/static-assets/banner.png", backgroundImageUrl: "" };
  expect(store.site().showTimelineForVisitor).toBe(false);
  await store.start({
    origin: LOCAL, resources: async () => ({ revision: "1" }),
    site: async () => ({ meta, stats: null } as Site),
  });
  expect(store.site().showTimelineForVisitor).toBe(true);
  expect(store.site().backgroundImageUrl).toBe("");
  meta.backgroundImageUrl = "/static-assets/photo.png";
  expect(store.site().backgroundImageUrl).toBe(LOCAL + "/static-assets/photo.png?camp-revision=1");
  await store.update({ revision: "2", paths: [meta.backgroundImageUrl] });
  expect(store.site().backgroundImageUrl).toBe(LOCAL + "/static-assets/photo.png?camp-revision=2");
});

for (const width of [1440, 1200, 900, 390]) {
  test("classic guest dashboard and featured cards at " + width, async () => {
    const app = await open(entry, {
      ...launch({ width, routes: { "notes/featured": { body: notes } } }),
      reducedMotion: true, clock: {},
    });
    await app.waitFor("guest-timeline");
    const board = app.layout("guest-dashboard")!;
    expect(board.width).toBe(Math.min(width - 32, 430));
    expect(board.x).toBe(width > 1200 ? 128 : (width - board.width) / 2);
    expect(app.layout("guest-timeline")!.height).toBe(350);
    expect(app.shows("guest-stats")).toBe(true);
    if (width === 1440) {
      expect(app.layout("register")).toMatchObject({ x: 160, y: 287, width: 366, height: 42 });
      expect(app.layout("login")).toMatchObject({ x: 160, y: 339, width: 366, height: 42 });
      expect(app.layout("guest-stats")!.y).toBe(429);
      expect(app.layout("guest-timeline")!.y).toBe(561);
    }
    expect(app.shows("guest-background")).toBe(false);
    if (width <= 1200) {
      expect(app.shows("guest-featured")).toBe(false);
      return;
    }
    await app.waitFor("guest-featured-n1");
    const card = app.layout("guest-featured-n1")!;
    expect(card.y).toBe(128);
    expect(card.x + card.width).toBe(width - 64);
    expect(app.layout("guest-loop-featured-n1")).toBeNull();
  });
}

test("guest controls respect instance policies while independent featured posts remain public", async () => {
  const app = await open(entry, {
    ...launch({ routes: {
      meta: { body: { name: "受限营地", bannerUrl: LOCAL + "/banner.png", disableRegistration: true,
        clientOptions: { showActivitiesForVisitor: false, showTimelineForVisitor: false } } },
      "notes/featured": { body: notes },
    } }), reducedMotion: true, clock: {},
  });
  await app.waitFor("受限营地");
  await app.waitFor("guest-featured-n1");
  expect(app.shows("此服务器目前只允许拥有邀请码的人注册。")).toBe(true);
  expect(app.shows("guest-timeline")).toBe(false);
  expect(app.shows("guest-stats")).toBe(false);
  expect(app.shows("guest-background")).toBe(false);
  expect(app.requests().filter(req => req.url.endsWith("/stats"))).toHaveLength(0);
  expect(app.requests().filter(req => req.url.endsWith("/charts/active-users"))).toHaveLength(0);
  expect(app.requests().filter(req => req.url.endsWith("/notes/local-timeline"))).toHaveLength(0);
});

test("a statistics outage does not hide new public notes after waking up", async () => {
  const app = await open(entry, {
    ...launch({ routes: {
      stats: { status: 503, body: {} },
      "notes/local-timeline": req => ({ body: JSON.parse(req.body || "{}").sinceId ?
        [post(81)] : [post(80), post(79)] }),
    } }), reducedMotion: true, clock: {},
  });
  await app.waitFor("note-n80");
  expect(app.shows("guest-stats")).toBe(false);
  await app.setLifecycle("background");
  await app.setLifecycle("active");
  await app.waitFor("note-n81");
  await app.waitUntil(() => Math.abs(app.layout("note-n81")!.y - app.layout("guest-timeline")!.y) <= 1);
  expect(app.shows("guest-new")).toBe(false);
});

test("a disabled local timeline stays hidden even with visible statistics", async () => {
  const app = await open(entry, {
    ...launch({ routes: {
      meta: { body: { policies: { ltlAvailable: false }, backgroundImageUrl: LOCAL + "/background.png" } },
    } }), reducedMotion: true, clock: {},
  });
  await app.waitFor("guest-stats");
  expect(app.shows("guest-timeline")).toBe(false);
  expect(app.layout("guest-background")!.width).toBe(1152);
});

test("featured warnings hide media until opened and close on background", async () => {
  const app = await open(entry, {
    ...launch({ routes: { "notes/featured": { body: [...notes,
      post(3, { visibility: "followers", text: "仅关注者", files: [file("private")] }),
      post(4, { isHidden: true, text: "不可见的内容" }),
      post(5, { deletedAt: "2025-01-01", text: "已删除的内容" }),
      post(6, { channel: { id: "s", name: "频道", color: "", isSensitive: true }, text: "频道内容" }),
      post(7, { renote: post(8, { visibility: "specified", text: "私密引用" }) }),
    ] } } }), reducedMotion: true, clock: {},
  });
  await app.waitFor("guest-cw-n2");
  expect(app.shows("剧情正文")).toBe(false);
  expect(app.shows("guest-media-cw")).toBe(false);
  expect(app.shows("guest-cw-n6")).toBe(true);
  expect(app.shows("频道内容")).toBe(false);
  for (const id of ["n3", "n4", "n5", "n7"]) expect(app.shows("guest-featured-" + id)).toBe(false);
  expect(app.requests().filter(req => /\/(cw|private)\.png/.test(req.url))).toHaveLength(0);
  await app.hover("guest-featured-n2");
  await app.press("guest-cw-n2");
  await app.waitFor("guest-media-cw");
  expect(app.shows("剧情正文")).toBe(true);
  await app.press("guest-media-cw");
  await app.waitFor("关闭图片");
  await app.keyboard.press("Escape");
  await app.setLifecycle("background");
  await app.setLifecycle("active");
  expect(app.shows("guest-media-cw")).toBe(false);
  expect(app.shows("剧情正文")).toBe(false);
});

test("featured galleries stop at four files, preserve the sensitive cover and clamp long text", async () => {
  const app = await open(entry, {
    ...launch({ routes: { "notes/featured": { body: [
      post(4, { text: "相册", files: [file("first", true), file("second"), file("third"), file("fourth"), file("extra")] }),
      post(5, { text: "很长的一行\n".repeat(32) }),
    ] } } }), reducedMotion: true, clock: {},
  });
  await app.waitFor("guest-gallery-first");
  expect(app.shows("显示敏感内容")).toBe(true);
  expect(app.layout("guest-media-extra")).toBeNull();
  expect(app.layout("guest-featured-n4")!.width).toBe(282);
  expect(app.layout("guest-gallery-first")!.width).toBe(250);
  expect(app.layout("guest-featured-n5")!.height).toBe(232);
  expect(app.requests().filter(req => /\/(extra|first)\.png/.test(req.url))).toHaveLength(0);
  await app.press("guest-media-first");
  expect(app.shows("隐藏敏感内容")).toBe(true);
  await app.press("guest-hide-first");
  expect(app.shows("显示敏感内容")).toBe(true);
});
