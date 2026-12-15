// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { notificationTitle } from "./Notifications";
import type { CampNotification } from "../camp/types";

const me = { ...author, id: "a", username: "a" };
const other = { ...author, id: "b", username: "b" };
const note = post(80);
const createdAt = note.createdAt;
const requests = (app: App, path: string) => app.requests().filter(r => r.url.endsWith("/api/client/" + path));
async function inbox(items: CampNotification[]) {
  const app = await open("../../App.tsx", { ...launch({ width: 1440, height: 1080, routes: {
    "i/notifications-grouped": req => ({ body: JSON.parse(req.body!).untilId ? [] : items }),
    "following/requests/accept": { status: 204 }, "following/requests/reject": { status: 204 },
  } }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-notifications");
  await app.waitFor("notifications");
  return app;
}

test("notification menu wraps arrow focus and reselecting the current type only closes it", async () => {
  const app = await inbox([{ type: "reply", id: "r", user: me, createdAt, note }]);
  await app.press("inbox-filter");
  await app.waitFor("inbox-type-note");
  expect(app.shows("inbox-clear")).toBe(false);
  await app.keyboard.press("ArrowUp");
  await app.keyboard.press("ArrowDown");
  await app.keyboard.press("Enter");
  await app.waitUntil(() => !app.shows("inbox-type-note"));
  const endpoint = "i/notifications-grouped";
  const filtered = () => requests(app, endpoint).filter(req => JSON.parse(req.body!).excludeTypes);
  await app.waitUntil(() => filtered().length > 0);
  expect(JSON.parse(filtered()[0].body!).excludeTypes.includes("note")).toBe(false);
  await app.press("inbox-filter");
  await app.waitFor("inbox-clear");
  const before = filtered().filter(req => !JSON.parse(req.body!).untilId).length;
  await app.press("inbox-type-note");
  await app.waitUntil(() => !app.shows("inbox-clear"));
  expect(filtered().filter(req => !JSON.parse(req.body!).untilId)).toHaveLength(before);
  expect(requests(app, "notifications/mark-all-as-read")).toHaveLength(0);
});

test("local follow requests use two inline actions and the same decision in the widget", async () => {
  const app = await inbox([
    { type: "receiveFollowRequest", id: "a2", user: me, createdAt },
    { type: "receiveFollowRequest", id: "b1", user: other, createdAt },
    { type: "followRequestAccepted", id: "c0", user: other, createdAt, message: "好呀" },
  ]);
  await app.waitFor("inbox-a2-accept");
  await app.waitFor("widget-a2-accept");
  expect(app.shows("inbox-c0-accept")).toBe(false);
  await app.press("inbox-a2-accept");
  await app.waitUntil(() => !app.shows("widget-a2-accept"));
  expect(app.shows("inbox-a2-reject")).toBe(false);
  await app.press("inbox-b1-reject");
  await app.waitUntil(() => requests(app, "following/requests/reject").length === 1);
  for (const [action, userId] of [["accept", "a"], ["reject", "b"]]) {
    const sent = requests(app, "following/requests/" + action);
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0].body!)).toEqual({ userId });
  }
  expect(app.shows("notifications")).toBe(true);
  expect(requests(app, "following/requests/list")).toHaveLength(0);
  expect(requests(app, "notifications/mark-all-as-read")).toHaveLength(0);
});

test("grouped reactions count distinct people, keep each reaction and open the note body", async () => {
  const reactions = [{ user: me, reaction: "🌙" }, { user: me, reaction: "🎲" }, { user: other, reaction: "🌙" }];
  const row = { type: "reaction:grouped", id: "m", createdAt, note, reactions };
  const shares = { type: "renote:grouped", id: "l", createdAt, note: post(79, { renote: note, renoteId: note.id }), users: [me, other] };
  expect(notificationTitle(row)).toBe("2 人回应了");
  expect(notificationTitle({ ...row, note: { ...note, reactionAcceptance: "likeOnly" } })).toBe("2人赞了你的帖子");
  expect(notificationTitle(shares)).toBe("2 人转发了");
  const app = await inbox([row, shares]);
  await app.waitFor("inbox-m-participants");
  await app.waitFor("inbox-l-participants");
  expect(app.shows("inbox-m-person-a-🌙")).toBe(true);
  expect(app.shows("inbox-m-person-a-🎲")).toBe(true);
  await app.press("inbox-m-body");
  await app.waitFor("detail");
  expect(JSON.parse(requests(app, "notes/show").at(-1)!.body!)).toEqual({ noteId: note.id });
});
