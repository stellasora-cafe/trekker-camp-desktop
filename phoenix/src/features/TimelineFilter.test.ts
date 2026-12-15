// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { launch, post } from "../../tests/fixtures";
import { LOCAL } from "../app/resources";
import { timelineParams } from "../camp/stream";

const requests = (app: App, endpoint: string) => app.requests().filter(req => req.url.endsWith("/api/client/" + endpoint));
const body = (app: App, endpoint: string) => JSON.parse(requests(app, endpoint).at(-1)?.body || "{}");

async function signedIn(options: Parameters<typeof launch>[0] = {}) {
  const app = await open("../../App.tsx", { ...launch({ height: 1100, ...options }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  return app;
}

async function options(app: App) {
  await app.press("timeline-options");
  await app.waitFor("timeline-fixed");
}

test("timeline media and repost choices reach both feeds, sensitive notes remain individually revealable", async () => {
  const files = [{ id: "pic", name: "营地.png", url: LOCAL + "/pic.png", thumbnailUrl: null, isSensitive: true, type: "image/png" }];
  const app = await signedIn({ width: 900, routes: { "notes/local-timeline": { body: [post(80, { files })] } } });
  await options(app);
  await app.press("timeline-renotes");
  await app.waitUntil(() => body(app, "notes/local-timeline").withRenotes === false);
  await app.press("timeline-media");
  await app.waitUntil(() => body(app, "notes/local-timeline").withFiles === true);
  await app.press("timeline-sensitive");
  await app.keyboard.press("Escape");
  await app.waitFor("muted-note-n80");
  expect(app.shows("media-pic")).toBe(false);
  expect(body(app, "notes/local-timeline")).toMatchObject({ withRenotes: false, withReplies: false, withFiles: true });
  await app.press("muted-note-n80");
  await app.waitFor("note-n80");
  await app.press("nav-home");
  await app.waitUntil(() => requests(app, "notes/timeline").length > 0);
  expect(body(app, "notes/timeline")).toMatchObject({ withRenotes: false, withFiles: true });
  expect(body(app, "notes/timeline").withReplies).toBeUndefined();
  await options(app);
  expect(app.shows("timeline-replies")).toBe(false);
});

test("timeline header picks a list directly and opens its native note feed", async () => {
  const list = { id: "l", name: "队友", userIds: [], isPublic: false };
  const app = await signedIn({ width: 900, routes: {
    "users/lists/list": { body: [list] }, "users/lists/show": { body: list }, "notes/user-list-timeline": { body: [post(102)] },
    "users/lists/get-memberships": { body: [] },
  } });
  await app.press("nav-lists");
  await app.waitFor("timeline-list-l");
  await app.press("timeline-list-l");
  await app.waitFor("collection-note-n102");
  expect(body(app, "notes/user-list-timeline").listId).toBe("l");
  expect(app.layout("collection-edit")!.y).toBeGreaterThan(50);
  await app.press("collection-edit");
  await app.waitFor("collection-tab-edit");
});

test("fixed post form preserves a separate reply draft and sends ordinary notes without leaving the timeline", async () => {
  const app = await signedIn();
  await options(app);
  await app.press("timeline-fixed");
  await app.keyboard.press("Escape");
  await app.waitFor("post-fixed");
  expect(app.shows("post-close")).toBe(false);
  await app.type("post-text", "首页游记");
  await app.press("reply-n80");
  await app.waitFor("post-dialog");
  expect(app.value("post-text")).toBe("");
  await app.type("post-text", "草稿回复");
  await app.press("post-close");
  await app.waitFor("post-fixed");
  expect(app.value("post-text")).toBe("首页游记");
  await app.press("post-send");
  await app.waitUntil(() => requests(app, "notes/create").length === 1 && app.value("post-text") === "");
  expect(body(app, "notes/create").replyId).toBeUndefined();
  expect(body(app, "notes/create").text).toBe("首页游记");
  await app.press("reply-n80");
  await app.waitFor("post-dialog");
  expect(app.value("post-text")).toBe("草稿回复");
});

test("timeline stream parameters omit UI-only options and handle local media after switching back from following", () => {
  const filter = { withRenotes: false, withReplies: true, onlyFiles: true, withSensitive: false };
  expect(timelineParams("local", filter)).toEqual({ withRenotes: false, withReplies: true });
  expect(timelineParams("home", filter)).toEqual({ withRenotes: false, withFiles: true });
  expect(timelineParams("local", { ...filter, withReplies: false })).toEqual({ withRenotes: false, withReplies: false, withFiles: true });
});
