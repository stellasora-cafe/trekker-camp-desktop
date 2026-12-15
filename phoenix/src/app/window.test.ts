// SPDX-License-Identifier: Apache-2.0
import { expect, test } from "nsh/test";
import { author, post } from "../../tests/fixtures";
import type { Account, CampClient, Note } from "../camp";
import { createInbox } from "./inbox";
import { createReading, mergePending } from "./reading";
import { catchUpFrom } from "../camp/model";
import { mergePage, PAGE, WINDOWS } from "./window";

const rows = (count: number, first: number) => Array.from({ length: count }, (_, i) => ({ id: String(first - i) }));

test("two-way pagination never loses the adjacent row when the data window slides", () => {
  for (const limit of [WINDOWS.timeline, WINDOWS.notifications, WINDOWS.replies]) {
    let current = rows(PAGE, 10_000);
    for (let i = 1; i < 500; i++) {
      const cursor = Number(current.at(-1)!.id);
      const { rows: next } = mergePage(current, rows(PAGE, cursor - 1), "older", limit);
      if (next.length > limit || Number(next.at(-1)!.id) !== cursor - PAGE) throw Error("broken older boundary");
      current = next;
    }
    expect(current).toEqual(rows(limit, limit));
    while (current[0].id !== "10000") {
      const cursor = Number(current[0].id);
      const result = mergePage(current, rows(PAGE, cursor + PAGE), "newer", limit);
      if (result.added !== PAGE || result.rows.length !== limit) throw Error("broken newer boundary");
      current = result.rows;
    }
    expect(current).toEqual(rows(limit, 10_000));
  }
});

test("a boundary duplicate updates its row without displacing an extra page", () => {
  const original: { id: string; changed?: boolean }[] = rows(4, 9);
  const result = mergePage(original, [{ id: "6", changed: true }, { id: "5" }], "older", 4);
  expect(result.rows).toEqual([{ id: "8" }, { id: "7" }, { id: "6", changed: true }, { id: "5" }]);
  expect(result.added).toBe(1);
  expect(result.trimmed).toBe(true);
});

test("catch-up across a long outage returns the newest bounded interval", async () => {
  let requests = 0;
  const found = await catchUpFrom(async ({ sinceId, untilId, limit }) => {
    requests++;
    if (sinceId) return rows(limit!, Number(sinceId) + limit!);
    return rows(limit!, untilId ? Number(untilId) - 1 : 1509);
  }, "1");
  expect(found).toEqual(rows(200, 1509));
  expect(requests).toBe(4);
});

test("loading newer posts consumes both buffered and just-delivered duplicates", () => {
  const queued = [post(91), post(90), post(89)];
  const merged = mergePending(queued, [post(92), post(91, { text: "changed" }), post(88)], [post(90), post(89), post(88)]);
  expect(merged.map(row => row.id)).toEqual(["n92", "n91"]);
  expect(merged[1].text).toBe("changed");
});

function inboxWith(client: Partial<CampClient>) {
  return createInbox({
    account: () => author, client: () => client as CampClient,
    enabled: () => false, open() {}, detail() {}, fail(error) { throw error; },
  });
}

function notification(n: number) {
  const { id, createdAt } = post(n);
  return { id, createdAt, type: "reaction" };
}

test("a late reconnect page cannot evict a live notification from a full window", async () => {
  const count = WINDOWS.notifications;
  const inbox = inboxWith({
    notifications: async () => [notification(1)],
    catchUpNotifications: async () => Array.from({ length: count }, (_, index) => notification(count + 1 - index)),
    me: async () => ({ ...author, unreadNotificationsCount: count + 1 }),
  });
  await inbox.load();
  const recovering = inbox.catchUp();
  inbox.live(notification(count + 2));
  await recovering;
  const items = inbox.actions.notifications();
  expect(items.map(n => n.id)).toEqual(rows(count, count + 2).map(n => "n" + n.id));
  expect(inbox.actions.moreNotifications()).toBe(true);
  expect(inbox.actions.unread()).toBe(count + 1);
});

test("an in-flight unread count cannot undo a live read acknowledgment", async () => {
  let release!: (me: Account) => void;
  const snapshot = new Promise<Account>(resolve => { release = resolve; });
  let started!: () => void;
  const reading = new Promise<void>(resolve => { started = resolve; });
  const inbox = inboxWith({
    notifications: async () => [notification(1)],
    catchUpNotifications: async () => [],
    me: () => { started(); return snapshot; },
  });
  await inbox.load();
  inbox.accountChanged(author);
  const pending = inbox.catchUp();
  await reading;
  inbox.read();
  release(author);
  await pending;
  expect(inbox.actions.unread()).toBe(0);
});

test("a local post does not skip the outage gap or move below older buffered posts", async () => {
  let cursor = "";
  const client: Partial<CampClient> = {
    timeline: async () => [post(80), post(79)],
    catchUp: async (_feed, sinceId) => { cursor = sinceId; return [post(83), post(82), post(81)]; },
  };
  const reader = createReading({
    client: () => client as CampClient, account: () => author, page: () => "timeline",
    connect() {}, enter() {}, fail(error) { throw error; }, info() {}, updateRelated() {},
  });
  await reader.start();
  reader.live(post(81));
  reader.posted(post(83));
  await reader.catchUp();
  expect(cursor).toBe("n80");
  expect(reader.actions.pendingCount()).toBe(2);
  reader.actions.revealNew();
  expect(reader.actions.notes().map(n => n.id)).toEqual(["n83", "n82", "n81", "n80", "n79"]);
});

function ballot() {
  return post(10, { poll: { multiple: false, choices: [
    { text: "山里", votes: 0, isVoted: false }, { text: "河畔", votes: 0, isVoted: false },
  ] } });
}

async function interactions(overrides: Partial<CampClient>) {
  const original = ballot();
  const client: Partial<CampClient> = {
    timeline: async () => [original],
    note: async () => { throw new Error("offline"); },
    vote: async () => {},
    react: async () => {},
    ...overrides,
  };
  let related = post(22, { renote: original });
  const errors: unknown[] = [];
  const reader = createReading({
    client: () => client as CampClient, account: () => author, page: () => "timeline",
    connect() {}, enter() {}, fail(error) { errors.push(error); }, info() {},
    updateRelated(map) { related = map(related); },
  });
  await reader.start();
  return { reader, original, errors, current: () => reader.actions.notes().find(n => n.id === original.id)!, nested: () => related.renote! };
}

test("a failed reaction rolls back only the reaction after a successful poll vote", async () => {
  let fail!: () => void;
  const reaction = new Promise<void>((_, reject) => { fail = () => reject(new Error("rejected")); });
  const { reader, original, current, errors, nested } = await interactions({ react: () => reaction });
  const pending = reader.actions.react(original, "❤");
  expect(current().reactionCount).toBe(1);
  await reader.actions.vote(current(), 1);
  expect(current().poll!.choices[1].votes).toBe(1);
  fail();
  await pending;
  expect(errors.length).toBe(1);
  for (const note of [current(), nested()]) {
    expect(note.reactionCount).toBe(0);
    expect(note.reactions).toEqual({});
    expect(note.poll!.choices[1]).toMatchObject({ votes: 1, isVoted: true });
  }
});

test("a delayed poll refresh keeps reactions acknowledged since the vote", async () => {
  let start!: () => void;
  const started = new Promise<void>(resolve => { start = resolve; });
  let finish!: (value: ReturnType<typeof ballot>) => void;
  const response = new Promise<ReturnType<typeof ballot>>(resolve => { finish = resolve; });
  const { reader, original, current, nested } = await interactions({ note: () => { start(); return response; } });
  const voting = reader.actions.vote(original, 1);
  await started;
  await reader.actions.react(current(), "❤");
  const saved = ballot();
  saved.poll!.choices[1] = { text: "河畔", votes: 7, isVoted: true };
  finish(saved);
  await voting;
  for (const note of [current(), nested()]) {
    expect(note.poll!.choices[1].votes).toBe(7);
    expect(note.myReaction).toBe("❤");
    expect(note.reactionCount).toBe(1);
  }
});

test("a reply from the feed updates the parent and a delayed renote preserves its new counters", async () => {
  let complete!: (value: ReturnType<typeof post>) => void;
  const created = new Promise<ReturnType<typeof post>>(resolve => { complete = resolve; });
  const { reader, original, current, nested } = await interactions({ createNote: () => created });
  const renoting = reader.actions.renote(original);
  await reader.actions.react(current(), "❤");
  reader.posted(post(11, { replyId: original.id }));
  expect(current().repliesCount).toBe(1);
  complete(post(12, { text: null, renoteId: original.id, renote: original }));
  await renoting;
  for (const note of [current(), nested(), reader.actions.notes()[0].renote!]) {
    expect(note).toMatchObject({ renoteCount: 1, repliesCount: 1, reactionCount: 1, myReaction: "❤" });
  }
});

test("a slow detail read keeps a reply and reaction sent while it was loading", async () => {
  let finish!: (value: ReturnType<typeof ballot>) => void;
  const response = new Promise<ReturnType<typeof ballot>>(resolve => { finish = resolve; });
  const { reader, original, current } = await interactions({ note: () => response, replies: async () => [post(8)] });
  const loading = reader.openDetail(original.id);
  await reader.actions.react(reader.actions.detail()!, "❤");
  reader.posted(post(11, { replyId: original.id }));
  finish({ ...original, text: "更新后的正文" });
  await loading;
  for (const note of [current(), reader.actions.detail()!]) {
    expect(note).toMatchObject({ text: "更新后的正文", reactionCount: 1, myReaction: "❤", repliesCount: 1 });
  }
  expect(reader.actions.replies().map(n => n.id)).toEqual(["n11", "n8"]);
});

test("a refresh started before posting keeps the acknowledged post and concurrent reaction", async () => {
  let finish!: (value: ReturnType<typeof ballot>[]) => void;
  const response = new Promise<ReturnType<typeof ballot>[]>(resolve => { finish = resolve; });
  let opened = false;
  const { reader, original, current } = await interactions({
    timeline: async () => {
      if (opened) return response;
      opened = true;
      return [ballot()];
    },
  });
  const refreshing = reader.actions.refresh();
  await reader.actions.react(original, "❤");
  reader.posted(post(11));
  finish([{ ...original, text: "最新正文" }]);
  await refreshing;
  expect(reader.actions.notes().map(n => n.id)).toEqual(["n11", "n10"]);
  expect(current()).toMatchObject({ text: "最新正文", reactionCount: 1, myReaction: "❤" });
});

test("a delayed response that hides a post replaces stale content and its replies", async () => {
  const { reader, original, current } = await interactions({
    note: async () => post(10, { text: null, poll: null, isHidden: true }),
    replies: async () => [post(9)],
  });
  const loading = reader.openDetail(original.id);
  await reader.actions.react(reader.actions.detail()!, "❤");
  await loading;
  expect(current()).toMatchObject({ isHidden: true, text: null, poll: null });
  expect(reader.actions.replies().length).toBe(0);
});

test("guest policy changes cancel stale pages and keep featured notes separate", async () => {
  let requests = 0;
  const feeds: boolean[] = [];
  let deliver!: (notes: Note[]) => void;
  const pending = new Promise<Note[]>(resolve => { deliver = resolve; });
  const client: Partial<CampClient> = {
    timeline: async () => ++requests === 1 ? pending : [post(80)],
    featured: async () => [post(90)],
  };
  const reader = createReading({
    client: () => client as CampClient, account: () => null, page: () => "timeline",
    connect(feed = true) { feeds.push(feed); }, enter() {}, fail(error) { throw error; }, info() {}, updateRelated() {},
  });
  await reader.start(false);
  await reader.catchUp();
  reader.live(post(81));
  expect(requests).toBe(0);
  expect(reader.actions.featured()[0].id).toBe("n90");
  reader.setGuestFeed(true);
  reader.setGuestFeed(true);
  reader.live(post(82));
  expect(reader.actions.pendingCount()).toBe(1);
  reader.setGuestFeed(false);
  expect(reader.actions.pendingCount()).toBe(0);
  deliver([post(79)]);
  await pending;
  await Promise.resolve();
  expect(reader.actions.notes()).toEqual([]);
  reader.setGuestFeed(true);
  await Promise.resolve();
  expect(reader.actions.notes()[0].id).toBe("n80");
  for (let n = 81; n < 141; n++) reader.live(post(n));
  reader.actions.revealNew();
  expect(reader.actions.notes()).toHaveLength(WINDOWS.guest);
  expect(reader.actions.notes()[0].id).toBe("n140");
  expect(reader.actions.hasMore()).toBe(true);
  expect(feeds).toEqual([false, true, false, true]);
  expect(requests).toBe(2);
  reader.reset();
  reader.setGuestFeed(true);
  expect(requests).toBe(2);
});

test("guest reading pages in both directions without retaining the entire public timeline", async () => {
  const client: Partial<CampClient> = {
    featured: async () => [],
    timeline: async (_, page = {}) => {
      const { limit = 0, sinceId, untilId } = page;
      expect(limit).toBe(10);
      const edge = sinceId ? Number(sinceId.slice(1)) + limit : untilId ? Number(untilId.slice(1)) - 1 : 80;
      return Array.from({ length: limit }, (__, n) => post(edge - n)).filter(row => Number(row.id.slice(1)) <= 80);
    },
  };
  const reader = createReading({
    client: () => client as CampClient, account: () => null, page: () => "timeline",
    connect() {}, enter() {}, fail(error) { throw error; }, info() {}, updateRelated() {},
  });
  const feed = reader.actions;
  await reader.start();
  expect(feed.notes()).toHaveLength(10);
  for (let i = 0; i < 7; i++) await feed.loadMore();
  expect(feed.notes()).toHaveLength(WINDOWS.guest);
  expect(feed.notes().at(-1)?.id).toBe("n1");
  expect(feed.hasNewer()).toBe(true);
  for (let i = 0; i < 4; i++) await feed.loadNewer();
  expect(feed.notes()).toHaveLength(WINDOWS.guest);
  expect(feed.notes()[0].id).toBe("n80");
  expect(feed.hasNewer()).toBe(false);
  expect(feed.hasMore()).toBe(true);
});
