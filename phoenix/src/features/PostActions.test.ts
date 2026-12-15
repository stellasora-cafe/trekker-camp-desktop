// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";

const requests = (app: App, path: string) => app.requests().filter(r => r.url.endsWith("/api/client/" + path));
const body = (app: App, path: string) => JSON.parse(requests(app, path).at(-1)!.body!);
const peer = { ...author, id: "friend", username: "friend", name: "旅人" };
const state = { body: { isFavorited: false, isMutedThread: false } };
const me = { ...author, policies: { scheduledNoteLimit: 2, noteDraftLimit: 12 } };
const saved = { id: "d1", visibility: "home", text: "草稿正文", cw: null, createdAt: post(2).createdAt,
  hashtag: "星空", files: [], reactionAcceptance: "likeOnly", isActuallyScheduled: false, scheduledAt: null };

async function login(routes: NonNullable<Parameters<typeof launch>[0]>["routes"]) {
  const app = await open("../../App.tsx", { ...launch({ routes: { i: { body: me }, "notes/state": state, ...routes } }),
    reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitUntil(() => app.shows("note-n80") || app.shows("muted-note-n80"));
  return app;
}
async function press(app: App, id: string) {
  await app.waitFor(id);
  await app.waitUntil(() => !app.shows("waiting-dialog") && !app.shows("waiting-backdrop"));
  await app.press(id);
}

test("author cancels deletion, then deletes and edits the same note without reposting", async () => {
  const app = await login({ "notes/delete": { status: 204 } });
  await press(app, "note-menu-n80");
  await press(app, "delete-n80");
  await press(app, "remove-note-n80-cancel");
  expect(requests(app, "notes/delete")).toHaveLength(0);
  await press(app, "note-menu-n80");
  await press(app, "delete-edit-n80");
  await press(app, "remove-note-n80-confirm");
  await app.waitFor("post-text");
  expect(body(app, "notes/delete").noteId).toBe("n80");
  expect(requests(app, "notes/delete")).toHaveLength(1);
  expect(app.value("post-text")).toBe(post(80).text);
  expect(requests(app, "notes/create")).toHaveLength(0);
  await press(app, "post-close");
  expect(app.shows("note-n80")).toBe(false);
});

test("author pinning refreshes the account so the next click unpins", async () => {
  let pinned = false;
  const app = await login({ i: () => ({ body: { ...me, pinnedNoteIds: pinned ? ["n80"] : [] } }),
    "i/pin": () => { pinned = true; return { status: 204 }; },
    "i/unpin": () => { pinned = false; return { status: 204 }; } });
  await press(app, "note-menu-n80");
  await press(app, "pin-n80");
  await app.waitUntil(() => requests(app, "i/pin").length === 1);
  await press(app, "note-menu-n80");
  await press(app, "pin-n80");
  await app.waitUntil(() => requests(app, "i/unpin").length === 1);
  expect(body(app, "i/unpin").noteId).toBe("n80");
});

test("soft word filtering hides the body until requested and other authors have no delete or pin", async () => {
  const timeline = { body: [post(80, { user: peer, userId: peer.id, text: "天台观星" })] };
  const app = await login({ i: { body: { ...me, mutedWords: [["天台", "观星"]] } },
    "notes/timeline": timeline, "notes/local-timeline": timeline });
  expect(app.shows("note-n80")).toBe(false);
  await press(app, "muted-note-n80");
  await press(app, "note-menu-n80");
  await app.waitFor("report-n80");
  expect(app.shows("delete-n80")).toBe(false);
  expect(app.shows("delete-edit-n80")).toBe(false);
  expect(app.shows("pin-n80")).toBe(false);
  await press(app, "report-n80");
  await app.waitFor("note-report-comment");
  expect(app.value("note-report-comment")).toContain("/notes/n80");
  expect(requests(app, "users/report-abuse")).toHaveLength(0);
});

test("restoring a server draft keeps its reaction restriction, hashtags and visibility until successful send", async () => {
  const app = await login({ "notes/drafts/list": { body: [saved] }, "notes/drafts/count": { body: 1 },
    "notes/drafts/delete": { status: 204 } });
  await press(app, "nav-compose");
  await press(app, "post-account");
  await press(app, "post-drafts");
  await press(app, "draft-restore-d1");
  expect(body(app, "notes/drafts/list").scheduled).toBe(false);
  expect(app.value("post-text")).toBe(saved.text);
  expect(app.value("post-hashtags")).toBe("星空");
  expect(requests(app, "notes/drafts/delete")).toHaveLength(0);
  await press(app, "post-send");
  await app.waitUntil(() => requests(app, "notes/drafts/delete").length === 1);
  expect(body(app, "notes/create")).toMatchObject({ text: "草稿正文 #星空", visibility: "home", reactionAcceptance: "likeOnly" });
  expect(body(app, "notes/drafts/delete").draftId).toBe(saved.id);
});

test("a saved post schedules one update and can be unscheduled without publishing", async () => {
  const scheduled = { ...saved, scheduledAt: Date.now() + 86400000, isActuallyScheduled: true };
  const app = await login({ "notes/drafts/create": { body: { createdDraft: saved } },
    "notes/drafts/update": { body: { updatedDraft: scheduled } },
    "notes/drafts/count": { body: 1 }, "notes/drafts/list": { body: [scheduled] } });
  await press(app, "nav-compose");
  await app.type("post-text", saved.text);
  await press(app, "post-more");
  await press(app, "post-save-draft");
  await app.waitUntil(() => requests(app, "notes/drafts/create").length === 1);
  expect(body(app, "notes/drafts/create").isActuallyScheduled).toBe(false);
  await press(app, "post-more");
  await press(app, "post-schedule");
  await app.waitFor("schedule-date");
  await app.clear("schedule-date");
  await app.type("schedule-date", "2099-10-18");
  await press(app, "post-panel-ok");
  await app.waitFor("post-schedule-cancel");
  await press(app, "post-send");
  await app.waitUntil(() => !app.shows("post-text"));
  expect(body(app, "notes/drafts/update")).toMatchObject({ draftId: "d1", isActuallyScheduled: true });
  expect(body(app, "notes/drafts/update").scheduledAt > Date.now()).toBe(true);
  await press(app, "nav-compose");
  await press(app, "post-account");
  await press(app, "post-scheduled");
  await press(app, "draft-unschedule-d1");
  await app.waitUntil(() => requests(app, "notes/drafts/update").length === 2);
  expect(body(app, "notes/drafts/list").scheduled).toBe(true);
  expect(body(app, "notes/drafts/update")).toMatchObject({ draftId: "d1", isActuallyScheduled: false, scheduledAt: null });
  expect(requests(app, "notes/create")).toHaveLength(0);
});

test("a specified post adds a recipient through the picker and sends only that recipient", async () => {
  const app = await login({ "users/search-by-username-and-host": { body: [peer] } });
  await press(app, "nav-compose");
  await press(app, "post-visibility");
  await press(app, "visibility-specified");
  await press(app, "recipient-add");
  await app.type("post-mention-query", "fri");
  await press(app, "post-mention-friend");
  await app.waitFor("recipient-remove-friend");
  await app.type("post-text", "一起来玩");
  await press(app, "post-send");
  await app.waitUntil(() => requests(app, "notes/create").length === 1);
  expect(body(app, "notes/create")).toMatchObject({ visibility: "specified", visibleUserIds: [peer.id] });
});
