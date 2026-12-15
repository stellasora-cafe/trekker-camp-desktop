// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { WINDOWS } from "../app/window";
import { createCollections } from "../camp/collections";
import type { Note } from "../camp/types";
import { collectionsTitle, watchCollection } from "./Collections";

const entry = "../../App.tsx";
const requests = (app: App, endpoint: string) => app.requests().filter(req => req.url.endsWith("/api/client/" + endpoint));
const body = (app: App, endpoint: string) => JSON.parse(requests(app, endpoint).at(-1)!.body || "{}");
const peer = { ...author, id: "alpine", username: "guide", name: "向导" };
const channel = { id: "c", userId: peer.id, name: "露营", usersCount: 6, notesCount: 14, isFollowing: false };
const list = { id: "l", name: "队友", userIds: [peer.id], isPublic: false };
const antenna = { id: "a", name: "寻星", src: "all", keywords: [["星塔"]], users: [], excludeKeywords: [] };
const clip = { id: "b", name: "登山手册", userId: author.id, user: author, isPublic: false, notesCount: 1 };

async function login(app: App) {
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
}
async function press(app: App, id: string) {
  await app.waitFor(id);
  await app.waitUntil(() => !app.shows("waiting-dialog") && !app.shows("waiting-backdrop"));
  await app.press(id);
  if (id === "nav-lists" || id === "nav-antennas") {
    const manage = id === "nav-lists" ? "timeline-new-list" : "timeline-new-antenna";
    await app.waitFor(manage);
    await app.press(manage);
  }
}

test("collections recognizes complete native routes, leaving malformed and unrelated paths alone", () => {
  for (const path of ["/channels", "/channels/new", "/channels/c/edit", "/channels/c", "/my/lists", "/my/lists/l", "/list/l",
    "/my/lists/create", "/timeline/list/l", "/my/antennas", "/timeline/antenna/a", "/my/antennas/create",
    "/my/clips", "/clips/b", "/my/clips/b", "/my/clips?noteId=xyz", "/my/clips/create?noteId=xyz",
    "/my/favorites", "/announcements", "/announcements/xyz", "/my/follow-requests"]) {
    expect(!!collectionsTitle(path)).toBe(true);
  }
  for (const path of ["/settings", "/channels/", "/my/lists/../", "/my/clips?noteId=", "/my/clips?noteId=n80&user=other",
    "/clips/x/y", "/announcements/a%2Fb", "//host/channels"]) {
    expect(collectionsTitle(path)).toBeUndefined();
  }
});

test("collection API pages both ways, distinguishes favorite IDs and preserves list order", async () => {
  const calls: [string, object | undefined][] = [];
  const all = Array.from({ length: 307 }, (_, i) => ({ ...list, id: "l" + i }));
  const api = createCollections(async <T>(endpoint: string, data?: object) => {
    calls.push([endpoint, data]);
    if (endpoint === "users/lists/list") return all as T;
    if (endpoint === "i/favorites") return [1, 2, 3].map(i => ({ id: "f" + i, note: post(100 + i) })) as T;
    return [] as T;
  });
  const first = await api.lists();
  expect(first).toHaveLength(20);
  expect((await api.lists({ untilId: first.at(-1)!.id }))[0].id).toBe("l20");
  expect(await api.lists({ sinceId: "l20" })).toEqual(first);
  expect(await api.lists({ untilId: "l299" })).toHaveLength(7);
  expect(await api.lists({ untilId: "not-found" })).toHaveLength(0);
  const favorites = await api.favorites({ sinceId: "f0", limit: 3 });
  expect(favorites.map(row => row.id)).toEqual(["f3", "f2", "f1"]);
  await api.favorites({ untilId: favorites.at(-1)!.id, limit: 3 });
  expect(calls.at(-1)).toEqual(["i/favorites", { untilId: "f1", limit: 3 }]);
  await api.setFavorite(favorites[0].note.id, false);
  expect(calls.at(-1)).toEqual(["notes/favorites/delete", { noteId: "n103" }]);
  await api.noteState("n103");
  expect(calls.at(-1)).toEqual(["notes/state", { noteId: "n103" }]);
  await api.channels("search", { limit: 20 }, "露营", true);
  expect(calls.at(-1)).toEqual(["channels/search", { limit: 20, type: "nameOnly", query: "露营" }]);
});

test("collection feeds defer bursts without changing visible notes and release late callbacks", () => {
  for (const kind of ["channel", "list", "antenna"] as const) {
    const visible = [post(80), post(79)];
    const counts: [number, boolean][] = [];
    let receive!: (note: Note) => void;
    let released = 0;
    const live = watchCollection({
      watchFeed(actual, id, callback) {
        expect([actual, id]).toEqual([kind, "feed-1"]);
        receive = callback;
        return () => { released++; };
      },
    }, kind, "feed-1", () => visible, (count, overflow) => counts.push([count, overflow]));
    receive(post(80));
    receive(post(81));
    receive(post(81));
    expect(counts).toEqual([[1, false]]);
    live.reconcile([post(81)]);
    expect(counts.at(-1)).toEqual([0, false]);
    for (let n = 1; n <= WINDOWS.pending + 25; n++) receive(post(100 + n));
    expect(counts.at(-1)).toEqual([WINDOWS.pending, true]);
    expect(counts.length).toBe(WINDOWS.pending + 3);
    expect(visible.map(item => item.id)).toEqual(["n80", "n79"]);
    live.reset();
    receive(post(500));
    expect(counts.at(-1)).toEqual([1, false]);
    live.dispose();
    live.dispose();
    receive(post(501));
    expect(released).toBe(1);
    expect(counts.at(-1)).toEqual([0, false]);
  }
});

for (const [nav, directory, record, show, timeline, key] of [
  ["nav-channels", "channels/featured", channel, "channels/show", "channels/timeline", "channelId"],
  ["nav-lists", "users/lists/list", list, "users/lists/show", "notes/user-list-timeline", "listId"],
  ["nav-antennas", "antennas/list", antenna, "antennas/show", "antennas/notes", "antennaId"],
  ["nav-clips", "clips/list", clip, "clips/show", "clips/notes", "clipId"],
] as const) {
  test("real native directory, feed, detail and return via " + nav, async () => {
    const note = post(902);
    const app = await open(entry, { ...launch({ width: nav === "nav-clips" || nav === "nav-lists" ? 900 : 1440, routes: {
      [directory]: { body: [record] }, [show]: { body: record }, [timeline]: { body: [note] },
      "notes/show": { body: note }, "channels/follow": { status: 204 }, "channels/favorite": { status: 204 },
      "clips/remove-note": { status: 204 },
    } }), reducedMotion: true });
    await login(app);
    await press(app, nav);
    await press(app, "collection-open-" + record.id);
    await app.waitFor("collection-note-n902");
    expect(body(app, timeline)).toEqual({ [key]: record.id, limit: 20 });
    expect(body(app, show)).toEqual({ [key]: record.id });
    if (nav === "nav-channels") {
      expect(requests(app, "channels/follow")).toHaveLength(0);
      await press(app, "channel-follow");
      await app.waitFor("取消关注");
      expect(body(app, "channels/follow")).toEqual({ channelId: "c" });
      await press(app, "collection-favorite");
      await app.waitUntil(() => requests(app, "channels/favorite").length === 1);
    }
    if (nav === "nav-clips") {
      await press(app, "clip-find");
      await app.type("collection-query", "星野");
      await press(app, "collection-search");
      await app.waitFor("collection-note-n902");
      expect(body(app, "clips/notes").search).toBe("星野");
    }
    await press(app, "collection-note-n902");
    await app.waitFor("detail");
    expect(body(app, "notes/show").noteId).toBe("n902");
    await app.press("back");
    await app.waitFor("collection-note-n902");
    expect(app.openedUrls()).toHaveLength(1);
  });
}

test("favorites retries a failed page and removes the note through its own menu in one request", async () => {
  let first = true;
  const app = await open(entry, launch({ routes: {
    "i/favorites": () => {
      if (first) { first = false; return { status: 503, body: { error: { code: "NETWORK" } } }; }
      return { body: [{ id: "f1", noteId: "n903", note: post(903) }] };
    },
    "notes/state": { body: { isFavorited: true, isMutedThread: false } },
    "notes/favorites/delete": { status: 204 },
  } }));
  await login(app);
  await press(app, "nav-more");
  await press(app, "nav-favorites");
  await press(app, "collection-retry");
  await press(app, "collection-note-menu-n903");
  await app.waitFor("collection-favorite-n903");
  await app.waitUntil(() => app.enabled("collection-favorite-n903"));
  expect(requests(app, "notes/favorites/delete")).toHaveLength(0);
  await press(app, "collection-favorite-n903");
  await app.waitFor("collection-empty");
  expect(requests(app, "notes/favorites/delete")).toHaveLength(1);
  expect(body(app, "notes/favorites/delete")).toEqual({ noteId: "n903" });
});

test("removing a note from its clip is a direct note menu action", async () => {
  const app = await open(entry, launch({ routes: {
    "clips/list": { body: [clip] }, "clips/show": { body: clip }, "clips/notes": { body: [post(904)] },
    "notes/state": { body: { isFavorited: false, isMutedThread: false } }, "clips/remove-note": { status: 204 },
  } }));
  await login(app);
  await press(app, "nav-clips");
  await press(app, "collection-open-b");
  await press(app, "collection-note-menu-n904");
  await press(app, "collection-unclip-n904");
  await app.waitFor("collection-empty");
  expect(requests(app, "clips/remove-note")).toHaveLength(1);
  expect(body(app, "clips/remove-note")).toEqual({ clipId: clip.id, noteId: "n904" });
});

test("announcements separate active, past and explicit read confirmation", async () => {
  const item = { id: "news", title: "观星通知", icon: "info", text: "$[ruby 星塔 ほし]", createdAt: post(70).createdAt,
    isRead: false, needConfirmationToRead: true };
  const app = await open(entry, launch({ width: 900, routes: {
    announcements: req => ({ body: JSON.parse(req.body!).isActive ? [item] : [] }),
    "i/read-announcement": { status: 204 },
  } }));
  await login(app);
  await press(app, "nav-announcements");
  await press(app, "announcement-read-news");
  expect(requests(app, "i/read-announcement")).toHaveLength(0);
  await press(app, "announcement-read-news-confirm");
  await app.waitUntil(() => requests(app, "i/read-announcement").length === 1);
  await app.waitUntil(() => !app.shows("announcement-read-news"));
  expect(app.shows("已读")).toBe(false);
  expect(body(app, "i/read-announcement")).toEqual({ announcementId: "news" });
  await press(app, "collection-tab-past");
  await app.waitFor("collection-empty");
  expect(body(app, "announcements").isActive).toBe(false);
});

test("incoming requests target the follower, outgoing cancellations target the followee", async () => {
  const app = await open(entry, launch({ routes: {
    i: { body: { ...author, isLocked: true } },
    "following/requests/list": { body: [{ id: "r", follower: peer, followee: author }] },
    "following/requests/sent": { body: [{ id: "s", follower: author, followee: peer }] },
    "following/requests/accept": { status: 204 }, "following/requests/cancel": { status: 204 },
  } }));
  await login(app);
  await press(app, "nav-follow-requests");
  await press(app, "request-accept-r");
  await app.waitFor("collection-empty");
  expect(body(app, "following/requests/accept")).toEqual({ userId: peer.id });
  await press(app, "collection-tab-sent");
  await press(app, "request-decline-s");
  expect(requests(app, "following/requests/cancel")).toHaveLength(0);
  await press(app, "request-decline-s-confirm");
  await app.waitFor("collection-empty");
  expect(body(app, "following/requests/cancel")).toEqual({ userId: peer.id });
});

test("list creation opens management and correctly updates member reply preferences", async () => {
  const app = await open(entry, launch({ width: 900, routes: {
    "users/lists/list": { body: [] }, "users/lists/create": { body: list }, "users/lists/show": { body: list },
    "users/lists/get-memberships": { body: [{ id: "m", user: peer, userId: peer.id, withReplies: false }] },
    "users/lists/update-membership": { status: 204 },
    "users/lists/pull": { status: 204 },
  } }));
  await login(app);
  await press(app, "nav-lists");
  await press(app, "collection-create");
  await app.waitFor("collection-name");
  await app.type("collection-name", "队友");
  expect(requests(app, "users/lists/create")).toHaveLength(0);
  await press(app, "collection-save");
  await press(app, "collection-tab-members");
  expect(body(app, "users/lists/create")).toEqual({ name: "队友" });
  await press(app, "member-replies-alpine");
  await app.waitUntil(() => requests(app, "users/lists/update-membership").length === 1);
  expect(body(app, "users/lists/update-membership")).toEqual({ listId: "l", userId: peer.id, withReplies: true });
  await press(app, "member-remove-alpine");
  expect(requests(app, "users/lists/pull")).toHaveLength(0);
  await press(app, "member-pull-alpine");
  await app.waitFor("collection-empty");
  expect(body(app, "users/lists/pull")).toEqual({ listId: "l", userId: peer.id });
});

test("channel sections use scoped feeds, and the composer binds to the current channel", async () => {
  const app = await open(entry, { ...launch({ width: 900, routes: {
    "channels/featured": { body: [channel] }, "channels/show": { body: { ...channel, pinnedNotes: [post(910)] } },
    "channels/timeline": { body: [post(911)] }, "notes/search": { body: [post(912)] },
    "notes/featured": req => ({ body: JSON.parse(req.body!).channelId ? [post(913)] : [] }),
    "channels/mute/create": { status: 204 }, "channels/mute/delete": { status: 204 },
  } }), reducedMotion: true });
  await login(app);
  await press(app, "nav-channels");
  await press(app, "collection-open-c");
  await app.waitFor("collection-note-n911");
  await press(app, "channel-section-1");
  await app.waitFor("pinned-note-n910");
  await press(app, "channel-section-2");
  await app.waitFor("collection-note-n913");
  expect(body(app, "notes/featured").channelId).toBe(channel.id);
  await press(app, "channel-section-3");
  await app.waitFor("collection-query");
  await app.type("collection-query", "星塔");
  await app.keyboard.press("Enter");
  await app.waitFor("collection-note-n912");
  expect(body(app, "notes/search")).toEqual({ query: "星塔", channelId: channel.id, limit: 20 });
  await press(app, "channel-mute");
  expect(requests(app, "channels/mute/create")).toHaveLength(0);
  await press(app, "channel-mute-60");
  await press(app, "channel-unmute");
  expect(body(app, "channels/mute/create").expiresAt).toBeGreaterThan(0);
  expect(body(app, "channels/mute/delete")).toEqual({ channelId: channel.id });
  await press(app, "channel-compose");
  await app.waitFor("post-channel");
  expect(requests(app, "notes/create")).toHaveLength(0);
  await app.type("post-text", "今晚露营");
  await press(app, "post-send");
  await app.waitUntil(() => requests(app, "notes/create").length === 1);
  expect(body(app, "notes/create")).toMatchObject({ channelId: channel.id, visibility: "public", localOnly: true, text: "今晚露营" });
});

test("archived sensitive channels retain the Web badge and show their overview and pinned notes", async () => {
  const archived = { ...channel, isArchived: true, isSensitive: true, isFavorited: true, description: "敏感内容说明", pinnedNotes: [post(915)] };
  const app = await open(entry, launch({ routes: {
    "channels/featured": { body: [archived] }, "channels/show": { body: archived }, "channels/timeline": { body: [] },
    "channels/unfavorite": { status: 204 },
  } }));
  await login(app);
  await press(app, "nav-channels");
  await app.waitFor("collection-open-c");
  expect(app.shows(archived.description)).toBe(true);
  expect(app.shows("敏感内容")).toBe(true);
  await app.press("collection-open-c");
  await app.waitFor("该频道已被归档。");
  expect(app.shows("channel-compose")).toBe(false);
  await press(app, "channel-section-1");
  await app.waitFor("pinned-note-n915");
  expect(app.shows("channel-reveal")).toBe(false);
  expect(requests(app, "notes/create")).toHaveLength(0);
  await press(app, "collection-favorite");
  await press(app, "collection-unfavorite-cancel");
  expect(requests(app, "channels/unfavorite")).toHaveLength(0);
  await press(app, "collection-favorite");
  await press(app, "collection-unfavorite-confirm");
  await app.waitUntil(() => requests(app, "channels/unfavorite").length === 1);
  expect(body(app, "channels/unfavorite")).toEqual({ channelId: "c" });
});

test("note menu opens the clip picker, retries adding to a newly created clip without duplicating it", async () => {
  let attempt = 0;
  const app = await open(entry, { ...launch({ width: 900, routes: {
    "notes/state": { body: { isFavorited: false, isMutedThread: false } },
    "clips/list": { body: [] }, "clips/create": { body: clip },
    "clips/add-note": () => ++attempt === 1 ? { status: 503, body: { error: { code: "NETWORK" } } } : { status: 204 },
  } }), reducedMotion: true });
  await login(app);
  await press(app, "note-menu-n80");
  await press(app, "clip-n80");
  await press(app, "clip-create");
  await app.waitFor("collection-name");
  await app.type("collection-name", clip.name);
  expect(requests(app, "clips/create")).toHaveLength(0);
  await press(app, "collection-save");
  await app.waitFor("重试");
  expect(body(app, "clips/create")).toEqual({ name: clip.name, description: null, isPublic: false });
  await press(app, "collection-save");
  await app.waitFor("nav-lists");
  expect(requests(app, "clips/create")).toHaveLength(1);
  expect(requests(app, "clips/add-note")).toHaveLength(2);
  expect(body(app, "clips/add-note")).toEqual({ clipId: clip.id, noteId: "n80" });
  expect(app.openedUrls()).toHaveLength(1);
});

test("clips remove an already clipped note only after explicit confirmation", async () => {
  const app = await open(entry, { ...launch({ routes: {
    "notes/state": { body: { isFavorited: false, isMutedThread: false } },
    "clips/list": { body: [clip] }, "clips/add-note": { status: 400, body: { error: { code: "ALREADY_CLIPPED" } } },
    "clips/remove-note": { status: 204 },
  } }), reducedMotion: true });
  await login(app);
  await press(app, "note-menu-n80");
  await press(app, "clip-n80");
  await press(app, "clip-add-b");
  await press(app, "clip-duplicate-cancel");
  expect(requests(app, "clips/remove-note")).toHaveLength(0);
  await press(app, "clip-add-b");
  await press(app, "clip-duplicate-confirm");
  await app.waitFor("nav-lists");
  expect(requests(app, "clips/remove-note")).toHaveLength(1);
  expect(body(app, "clips/remove-note")).toEqual({ clipId: clip.id, noteId: "n80" });
});

test("channel settings save one drive banner, color and ordered pins before explicit archive confirmation", async () => {
  const owned = { ...channel, userId: author.id, color: "#123456", pinnedNoteIds: ["n9", "n10"], bannerId: null };
  const file = { id: "banner", name: "banner.png", url: "https://example.invalid/banner.png", type: "image/png", isSensitive: true };
  const app = await open(entry, { ...launch({ routes: {
    "channels/featured": { body: [owned] }, "channels/show": { body: owned }, "channels/timeline": { body: [] },
    "channels/update": req => ({ body: { ...owned, ...JSON.parse(req.body!) } }),
    "drive/files": { body: [file] }, "notes/show": { body: post(11) },
  } }), reducedMotion: true });
  await login(app);
  await press(app, "nav-channels");
  await press(app, "collection-open-c");
  await press(app, "collection-edit");
  await press(app, "channel-banner");
  await press(app, "channel-drive");
  await press(app, "post-drive-banner");
  await press(app, "post-drive-insert");
  await press(app, "channel-add-pin");
  await app.type("channel-note", "https://example.invalid/notes/n11");
  await press(app, "channel-note-ok");
  await press(app, "channel-down-n11");
  await press(app, "channel-remove-n10");
  expect(body(app, "notes/show")).toEqual({ noteId: "n11" });
  expect(requests(app, "channels/update")).toHaveLength(0);
  await press(app, "collection-save");
  await app.waitUntil(() => requests(app, "channels/update").length === 1);
  expect(body(app, "channels/update")).toMatchObject({ channelId: "c", color: "#123456", bannerId: "banner",
    pinnedNoteIds: ["n9", "n11"] });
  await press(app, "collection-delete");
  await press(app, "collection-remove-cancel");
  expect(requests(app, "channels/update")).toHaveLength(1);
  await press(app, "collection-delete");
  await press(app, "collection-remove-confirm");
  await app.waitUntil(() => requests(app, "channels/update").length === 2);
  expect(body(app, "channels/update")).toEqual({ channelId: "c", isArchived: true });
  expect(requests(app, "notes/create")).toHaveLength(0);
});

test("a public list opens its members, likes and imports a named copy, keeping the source list untouched", async () => {
  const published = { ...list, isPublic: true, userIds: [peer.id], isLiked: false, likedCount: 4 };
  const app = await open(entry, { ...launch({ width: 900, routes: {
    "users/lists/list": { body: [published] }, "users/lists/show": { body: published }, "notes/user-list-timeline": { body: [] },
    "users/show": { body: [peer] }, "users/lists/favorite": { status: 204 }, "users/lists/create-from-public": { body: list },
  } }), reducedMotion: true });
  await login(app);
  await press(app, "nav-lists");
  await press(app, "collection-open-l");
  await press(app, "public-list");
  await press(app, "public-list-like");
  await app.waitUntil(() => requests(app, "users/lists/favorite").length === 1);
  expect(body(app, "users/lists/show")).toEqual({ listId: "l", forPublic: true });
  expect(body(app, "users/show")).toEqual({ userIds: [peer.id] });
  await press(app, "public-list-import");
  await app.type("public-list-name", "新队友");
  await press(app, "public-list-name-ok");
  await app.waitUntil(() => requests(app, "users/lists/create-from-public").length === 1);
  expect(body(app, "users/lists/create-from-public")).toEqual({ listId: "l", name: "新队友" });
  expect(requests(app, "users/lists/update")).toHaveLength(0);
});

test("switching antenna uses its own subscription and removes a matching note only after confirmation", async () => {
  const other = { ...antenna, id: "other", name: "山海" };
  const app = await open(entry, { ...launch({ routes: {
    "antennas/list": { body: [antenna, other] }, "antennas/show": req => ({ body: JSON.parse(req.body!).antennaId === "other" ? other : antenna }),
    "antennas/notes": req => ({ body: [post(JSON.parse(req.body!).antennaId === "other" ? 141 : 140)] }),
    "notes/state": { body: { isFavorited: false, isMutedThread: false } }, "antennas/remove-note": { status: 204 },
  } }), reducedMotion: true });
  await login(app);
  await press(app, "nav-antennas");
  await press(app, "collection-open-a");
  await app.waitFor("collection-note-n140");
  await press(app, "antenna-switch");
  await press(app, "antenna-switch-other");
  await press(app, "collection-note-menu-n141");
  await press(app, "collection-remove-antenna-n141");
  expect(requests(app, "antennas/remove-note")).toHaveLength(0);
  await press(app, "antenna-remove-confirm");
  await app.waitFor("collection-empty");
  expect(body(app, "antennas/remove-note")).toEqual({ antennaId: "other", noteId: "n141" });
  expect(requests(app, "notes/delete")).toHaveLength(0);
});

test("list deletion confirms the selected list and returns to the directory", async () => {
  const app = await open(entry, { ...launch({ width: 900, routes: {
    "users/lists/list": { body: [list] }, "users/lists/show": { body: list }, "notes/user-list-timeline": { body: [] },
    "users/lists/get-memberships": { body: [] }, "users/lists/delete": { status: 204 },
  } }), reducedMotion: true });
  await login(app);
  await press(app, "nav-lists");
  await press(app, "collection-open-l");
  await press(app, "collection-edit");
  await press(app, "collection-tab-edit");
  await press(app, "collection-delete");
  await press(app, "collection-remove-cancel");
  expect(requests(app, "users/lists/delete")).toHaveLength(0);
  await press(app, "collection-delete");
  await press(app, "collection-remove-confirm");
  await app.waitFor("collection-create");
  expect(body(app, "users/lists/delete")).toEqual({ listId: list.id });
});

test("explicit search restrictions block scoped note and member search without blocking the feeds", async () => {
  const app = await open(entry, { ...launch({ width: 900, routes: {
    i: { body: { ...author, policies: { ltlAvailable: true, canSearchNotes: false, canSearchUsers: false } } },
    "channels/featured": { body: [channel] }, "channels/show": { body: channel }, "channels/timeline": { body: [post(920)] },
    "users/lists/list": { body: [list] }, "users/lists/show": { body: list }, "notes/user-list-timeline": { body: [post(921)] },
    "users/lists/get-memberships": { body: [{ id: "m", user: peer, userId: peer.id, withReplies: false }] },
  } }), reducedMotion: true });
  await login(app);
  await press(app, "nav-channels");
  await press(app, "collection-open-c");
  await app.waitFor("collection-note-n920");
  await press(app, "channel-section-3");
  await app.waitFor("帖子检索不可用");
  expect(app.shows("collection-query")).toBe(false);
  expect(requests(app, "notes/search")).toHaveLength(0);
  await press(app, "back");
  await press(app, "back");
  await press(app, "nav-lists");
  await press(app, "collection-open-l");
  await app.waitFor("collection-note-n921");
  await press(app, "collection-edit");
  await app.waitFor("member-replies-alpine");
  await app.waitFor("魔王检索不可用");
  expect(app.shows("collection-query")).toBe(false);
  expect(requests(app, "users/search-by-username-and-host")).toHaveLength(0);
});
