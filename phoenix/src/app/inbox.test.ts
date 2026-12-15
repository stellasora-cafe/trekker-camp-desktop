// SPDX-License-Identifier: Apache-2.0

import { expect, open, test } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { notificationCount, type CampClient, type CampNotification } from "../camp";
import { createInbox } from "./inbox";
import { interfaceSettings } from "./interface";
import { PAGE } from "./window";

const group: CampNotification = { id: "group", type: "reaction:grouped", createdAt: post(2).createdAt, note: post(2),
  reactions: Array.from({ length: PAGE }, () => ({ user: author, reaction: "👍" })) };
const alert: CampNotification = { id: "plain", type: "reply", createdAt: post(1).createdAt, user: author, note: post(1) };
function fixture(client: Partial<CampClient>, grouped: () => boolean) {
  const inbox = createInbox({
    client: () => client as CampClient, account: () => author, grouped,
    enabled: () => false, open() {}, detail() {}, fail(error) { throw error; },
  });
  inbox.accountChanged(author);
  return inbox;
}

test("a full grouped page offers older notifications using the last group id", async () => {
  const calls: unknown[] = [];
  const inbox = fixture({
    notifications: async (page, exclude, grouped) => {
      calls.push([page?.untilId, exclude, grouped]);
      return page?.untilId === "plain" ? [] : page?.untilId ? [alert] : [group];
    },
  }, () => true);
  expect(notificationCount([group, alert, { ...alert, type: "renote:grouped", users: [author, author] }])).toBe(PAGE + 3);
  await inbox.load();
  expect(inbox.actions.moreNotifications()).toBe(true);
  await inbox.load("older");
  expect(inbox.actions.moreNotifications()).toBe(true);
  await inbox.load("older");
  expect(inbox.actions.moreNotifications()).toBe(false);
  expect(inbox.actions.notifications().map(item => item.id)).toEqual(["group", "plain"]);
  await inbox.actions.filteredNotifications({ limit: PAGE }, ["reaction"]);
  expect(calls).toEqual([[undefined, undefined, true], ["group", undefined, true],
    ["plain", undefined, true], [undefined, ["reaction"], true]]);
  expect(inbox.actions.unread()).toBe(1);
});

test("regroup cancels the old window and catch-up cursor without clearing unread or the active filter", async () => {
  let enabled = true;
  let release!: (items: CampNotification[]) => void;
  const pending = new Promise<CampNotification[]>(resolve => { release = resolve; });
  const changes: string[] = [];
  const inbox = fixture({
    notifications: async (_page, _exclude, grouped) => grouped ? pending : [alert],
    catchUpNotifications: async (id, grouped) => {
      changes.push(id + "-" + grouped);
      return [];
    },
    me: async () => author,
  }, () => enabled);
  inbox.actions.setNotificationFilter("reply");
  const unsubscribe = inbox.actions.watchNotifications(rows => changes.push(...rows.map(item => item.id)));
  const original = inbox.load();
  enabled = false;
  await inbox.regroup();
  release([group]);
  await original;
  await inbox.catchUp();
  unsubscribe();
  expect(changes).toEqual(["plain", "plain-false"]);
  expect(inbox.actions.notifications()).toEqual([alert]);
  expect(inbox.actions.notificationFilter()).toBe("reply");
  expect(inbox.actions.unread()).toBe(1);
  expect(inbox.actions.notificationsLoading()).toBe(false);
});

test("regroup preserves an explicit read acknowledgment while new live notifications still win", async () => {
  let enabled = true;
  let finish!: () => void;
  const inbox = fixture({
    notifications: async () => [],
    markNotificationsRead: () => new Promise<void>(resolve => { finish = resolve; }),
  }, () => enabled);
  const read = inbox.actions.markRead();
  enabled = false;
  await inbox.regroup();
  finish();
  await read;
  expect(inbox.actions.unread()).toBe(0);
  inbox.live(alert);
  const second = inbox.actions.markRead();
  enabled = true;
  await inbox.regroup();
  inbox.live({ ...alert, id: "new" });
  finish();
  await second;
  expect(inbox.actions.unread()).toBe(2);
});

test("the account preference switches the shared inbox between grouped and plain without marking read", async () => {
  expect(interfaceSettings().useGroupedNotifications).toBe(true);
  expect(interfaceSettings({ useGroupedNotifications: false }).useGroupedNotifications).toBe(false);
  const app = await open("../../App.tsx", { ...launch({ width: 1100, height: 1500, routes: {
    "i/notifications-grouped": { body: [group] },
    "i/notifications": { body: [alert] },
  } }), reducedMotion: true });
  const reads = () => app.requests().filter(r => r.url.includes("/api/client/i/notifications"));
  const key = JSON.stringify(["phoenix", "http://localhost:3000", "desktop", author.id]);
  const saved = () => JSON.parse(app.storage()[key] ?? "{}").ui?.useGroupedNotifications;
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.waitUntil(() => reads().length > 0);
  expect(reads()[0].url.endsWith("/i/notifications-grouped")).toBe(true);
  await app.press("nav-settings");
  await app.waitFor("settings-preferences");
  await app.press("settings-preferences");
  await app.waitFor("prefs-notifications");
  await app.press("prefs-notifications");
  await app.press("preferences-useGroupedNotifications");
  await app.waitUntil(() => saved() === false && !!reads().at(-1)?.url.endsWith("/i/notifications"));
  await app.press("preferences-useGroupedNotifications");
  await app.waitUntil(() => saved() === true && !!reads().at(-1)?.url.endsWith("/i/notifications-grouped"));
  expect(reads().every(r => JSON.parse(r.body || "{}").markAsRead === false)).toBe(true);
  expect(app.requests().some(r => r.url.endsWith("/notifications/mark-all-as-read"))).toBe(false);
});
