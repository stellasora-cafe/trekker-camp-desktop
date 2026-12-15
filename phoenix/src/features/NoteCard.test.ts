// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { LOCAL } from "../app/resources";
import type { Note } from "../camp/types";

const other = { ...author, name: "另一位魔王", username: "tang", id: "peer" };
const peer = { user: other, userId: other.id };
const requests = (app: App, path: string) => app.requests().filter(r => r.url.endsWith("/api/client/" + path));

async function card(note: Note, width = 1440) {
  const feed = { body: [note] };
  const app = await open("../../App.tsx", { ...launch({ width, height: 1150, routes: {
    "notes/timeline": feed, "notes/local-timeline": feed, "notes/delete": { status: 204 },
    "notes/show": { body: note }, "notes/replies": { body: [] },
  } }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-" + note.id);
  return app;
}

test("a quoted note keeps its own disclosure, attachments and poll inside its card", async () => {
  const origin = post(44, { ...peer, cw: "小剧透", text: "尚未出发", files: [
    { id: "box", name: "箱子.png", url: LOCAL + "/box.png", thumbnailUrl: null, isSensitive: true, type: "image/png" },
  ], poll: { multiple: false, choices: [
    { text: "左", votes: 0, isVoted: false }, { text: "右", votes: 0, isVoted: false },
  ] } });
  const app = await card(post(80, { renoteId: origin.id, renote: origin }), 900);
  expect(app.shows("quote-n44-files")).toBe(false);
  await app.press("quote-n44-cw-n44");
  await app.waitFor("quote-n44-files");
  expect(app.shows("quote-n44-media-box")).toBe(false);
  await app.press("quote-n44-files");
  await app.waitFor("quote-n44-media-box");
  expect(app.shows("quote-n44-hide-box")).toBe(false);
  await app.press("quote-n44-poll");
  await app.waitFor("quote-n44-poll-n44-choice-0");
  await app.press("quote-n44-cw-n44");
  expect(app.shows("quote-n44-media-box")).toBe(false);
  expect(app.shows("quote-n44-poll-n44-choice-0")).toBe(false);
  expect(requests(app, "notes/show")).toHaveLength(0);
  expect(requests(app, "notes/polls/vote")).toHaveLength(0);
});

test("my pure repost collapses until expanded and its own menu only removes the repost", async () => {
  const original = post(70, { ...peer });
  const app = await card(post(80, { renoteId: original.id, renote: original, text: null }));
  expect(app.shows("reply-n70")).toBe(false);
  await app.press("renote-expand-n80");
  await app.waitFor("reply-n70");
  await app.press("renote-menu-n80");
  await app.waitFor("unrenote-n80");
  expect(app.shows("renote-report-n80")).toBe(false);
  expect(requests(app, "notes/delete")).toHaveLength(0);
  await app.press("unrenote-n80");
  await app.waitUntil(() => !app.shows("note-n80"));
  expect(requests(app, "notes/delete")).toHaveLength(1);
  expect(JSON.parse(requests(app, "notes/delete")[0].body!)).toEqual({ noteId: "n80" });
});

test("another user's repost offers report and channel, opening details preserves the repost id", async () => {
  const original = post(60, { ...peer });
  const app = await card(post(80, { ...peer, renoteId: original.id, renote: original, text: null, channelId: "camp" }));
  await app.waitFor("reply-n60");
  await app.press("renote-menu-n80");
  await app.waitFor("renote-report-n80");
  expect(app.shows("renote-channel-n80")).toBe(true);
  expect(app.shows("unrenote-n80")).toBe(false);
  await app.press("renote-detail-n80");
  await app.waitFor("detail");
  expect(JSON.parse(requests(app, "notes/show")[0].body!).noteId).toBe("n80");
  expect(JSON.parse(requests(app, "notes/replies")[0].body!).noteId).toBe("n60");
});

test("reaction overflow opens the reactions tab without sending a reaction and keeps mine available", async () => {
  const reactions = Object.fromEntries(Array.from({ length: 19 }, (_, i) => [":camper" + i + ":", i + 1]));
  const app = await card(post(80, { ...peer, reactions, reactionCount: 190, myReaction: ":camper0:" }));
  await app.waitFor("reactions-more-n80");
  expect(app.shows(":camper0: 1")).toBe(true);
  expect(app.shows(":camper1: 2")).toBe(false);
  expect(app.shows(":camper18: 19")).toBe(true);
  await app.press("reactions-more-n80");
  await app.waitFor("detail-reaction-18");
  expect(requests(app, "notes/reactions/create")).toHaveLength(0);
  expect(requests(app, "notes/reactions/delete")).toHaveLength(0);
});

test("like-only cards put the count beside the heart, without a duplicate reaction chip", async () => {
  const app = await card(post(80, { ...peer, reactions: { "❤": 19 }, reactionCount: 19, reactionAcceptance: "likeOnly" }));
  expect(app.shows("❤ 19")).toBe(false);
  await app.waitFor("id:react-n80 >> text:19");
  await app.press("react-n80");
  await app.waitFor("id:react-n80 >> text:20");
  expect(requests(app, "notes/reactions/create")).toHaveLength(1);
});
