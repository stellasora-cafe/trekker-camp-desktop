// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { canViewConnections, createDiscovery, type Profile } from "../camp/discovery";
import { discoveryTitle } from "./Discovery";
import { embedUrl } from "./PostActions";
import { orderedMedals } from "./DiscoveryStats";

const entry = "../../App.tsx";
const requests = (app: App, endpoint: string) => app.requests().filter(req => req.url.endsWith("/api/client/" + endpoint));
const body = (app: App, endpoint: string) => JSON.parse(requests(app, endpoint).at(-1)!.body || "{}");
const guide: Profile = {
  id: "alpine", username: "guide", name: "山野", avatarUrl: "", description: "出发前看看 $[ruby 星塔 ほし]",
  followingCount: 3, followersCount: 5, notesCount: 1, followingVisibility: "private", followersVisibility: "followers",
  isFollowing: false, isFollowed: true,
};
async function login(app: App) {
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
}

test("discovery only claims supported native routes and respects relationship privacy", () => {
  expect(discoveryTitle("/search?query=%E5%B1%B1%23")).toBe("搜索");
  expect(discoveryTitle("/search?q=%E6%98%9F%E5%A1%94&type=user")).toBe("搜索");
  expect(discoveryTitle("/tags/%E6%98%9F%E5%A1%94")).toBe("#星塔");
  expect(discoveryTitle("/@guide/followers")).toBe("@guide · 关注者");
  expect(discoveryTitle("/@guide/activity")).toBe("活动");
  expect(discoveryTitle("/@guide/achievements")).toBe("成就");
  expect(discoveryTitle("/my/achievements")).toBe("成就");
  expect(discoveryTitle("/gallery")).toBe("相册");
  expect(discoveryTitle("/gallery/new")).toBe("发布相册");
  expect(discoveryTitle("/gallery/art/edit")).toBe("编辑");
  expect(discoveryTitle("/explore/roles")).toBe("发现");
  for (const path of ["/settings", "/tags/", "/tags/%zz", "/tags/a%2Fb", "/@name/settings", "//other.test/search", "/search/bad"]) {
    expect(discoveryTitle(path)).toBeUndefined();
  }
  expect(canViewConnections(author, guide, "following")).toBe(false);
  expect(canViewConnections(author, guide, "followers")).toBe(false);
  expect(canViewConnections(author, { ...guide, isFollowing: true }, "followers")).toBe(true);
  expect(canViewConnections(guide, guide, "following")).toBe(true);
});

test("cursor pagination uses assignment IDs and offset pagination advances by server rows", async () => {
  const calls: [string, object | undefined][] = [];
  const api = createDiscovery(async <T>(endpoint: string, data?: object) => {
    calls.push([endpoint, data]);
    return Array.from({ length: endpoint === "users/following" ? 20 : endpoint === "roles/users" ? 30 : 10 }, (_, n) => {
      const user = { ...guide, id: "user" + n };
      return endpoint === "users/following" ? { id: "relation" + n, followee: user } :
        endpoint === "roles/users" ? { id: "member" + n, user } : endpoint === "users/search" ? user : post(n);
    }) as T;
  });
  const following = await api.page({ kind: "profile", userId: "alpine", tab: "following" });
  expect(following.next).toBe("relation19");
  expect(following.rows.at(-1)?.user?.id).toBe("user19");
  expect((await api.page({ kind: "role", roleId: "r" })).next).toBe("member29");
  expect(calls.at(-1)).toEqual(["roles/users", { roleId: "r", limit: 30 }]);
  expect((await api.page({ kind: "search", type: "user", query: "营地" }, 10)).next).toBe(20);
  expect(calls.at(-1)).toEqual(["users/search", { query: "营地", origin: "local", limit: 10, offset: 10 }]);
  expect((await api.page({ kind: "polls" }, 20)).next).toBe(30);
  expect(calls.at(-1)).toEqual(["notes/polls/recommendation", { excludeChannels: true, limit: 10, offset: 20 }]);
  expect((await api.page({ kind: "tag", tag: "星塔" }, "n19")).next).toBe("n9");
  expect(calls.at(-1)).toEqual(["notes/search-by-tag", { tag: "星塔", limit: 10, untilId: "n19" }]);
  await api.page({ kind: "profile", userId: guide.id, tab: "files" });
  expect(calls.at(-1)).toEqual(["users/notes", { userId: guide.id, limit: 10, withRenotes: false, withReplies: false,
    withChannelNotes: false, withFiles: true }]);
});

test("local search submits on Enter, retries a failed query, opens a real NoteCard and detail", async () => {
  let failed = false;
  const note = post(901, { text: "昨日星塔之旅" });
  const app = await open(entry, launch({ width: 900, height: 800, platform: "linux", routes: {
    "notes/search": () => {
      if (!failed) { failed = true; return { status: 503, body: { error: { code: "NETWORK" } } }; }
      return { body: [note] };
    },
    "notes/show": { body: note },
  } }));
  await login(app);
  await app.press("nav-search");
  await app.waitFor("search-input");
  await app.type("search-input", "  星塔　");
  expect(requests(app, "notes/search")).toHaveLength(0);
  await app.keyboard.press("Enter");
  await app.waitFor("discovery-retry");
  await app.press("discovery-retry");
  await app.waitFor("discovery-note-n901");
  expect(body(app, "notes/search")).toEqual({ query: "星塔", host: ".", limit: 10 });
  await app.press("discovery-note-n901");
  await app.waitFor("detail");
  expect(body(app, "notes/show").noteId).toBe(note.id);
  expect(app.openedUrls()).toHaveLength(1);
});

test("search respects accounts limited to people, without retargeting a direct note query", async () => {
  const app = await open(entry, launch({ routes: {
    i: { body: { ...author, policies: { canSearchNotes: false, canSearchUsers: true } } },
    "notes/local-timeline": { body: [post(80, { text: "[搜索游记](http://localhost:3000/search?q=camp&type=note)" })] },
    "users/search": { body: [guide] },
    "users/show": { body: guide }, "users/notes": { body: [] },
  } }));
  await login(app);
  await app.press("id:note-n80 >> text:搜索游记 >> nth=1");
  await app.waitFor("帖子检索不可用");
  expect(requests(app, "notes/search")).toHaveLength(0);
  expect(requests(app, "users/search")).toHaveLength(0);
  await app.press("search-available");
  await app.waitFor("search-user");
  expect(app.shows("search-note")).toBe(false);
  expect(app.value("search-input")).toBe("");
  await app.type("search-input", "山野");
  await app.press("search-submit");
  await app.waitFor("discovery-user-alpine");
  expect(body(app, "users/search").query).toBe("山野");
  await app.press("discovery-user-alpine");
  await app.waitFor("profile-card");
  expect(app.shows("profile-search")).toBe(false);
  expect(requests(app, "notes/search")).toHaveLength(0);
});

test("Web search uses the submitted handle or tag, with ordinary search on cancel", async () => {
  const app = await open(entry, launch({ routes: {
    "notes/search": { body: [] }, "notes/search-by-tag": { body: [post(904)] },
  } }));
  await login(app);
  await app.press("nav-search");
  await app.waitFor("search-input");
  await app.type("search-input", "@guide");
  expect(app.shows("search-direct")).toBe(false);
  await app.press("search-submit");
  await app.waitFor("确定查找吗？");
  expect(requests(app, "notes/search")).toHaveLength(0);
  await app.press("search-lookup-cancel");
  await app.waitFor("没有帖子");
  expect(body(app, "notes/search").query).toBe("@guide");
  await app.clear("search-input");
  await app.type("search-input", "#星塔");
  await app.press("search-submit");
  await app.waitFor("确定打开话题标签页面？");
  await app.press("search-lookup-confirm");
  await app.waitFor("discovery-note-n904");
  expect(body(app, "notes/search-by-tag").tag).toBe("星塔");
  expect(requests(app, "notes/search")).toHaveLength(1);
});

test("search hides user lookup and author picking when only notes are allowed", async () => {
  const app = await open(entry, launch({ routes: {
    i: { body: { ...author, policies: { canSearchNotes: true, canSearchUsers: false } } },
    "notes/search": { body: [post(882)] },
  } }));
  await login(app);
  await app.press("nav-search");
  await app.waitFor("search-note");
  expect(app.shows("search-user")).toBe(false);
  await app.press("search-options");
  expect(app.shows("search-choose")).toBe(false);
  await app.type("search-input", "营地");
  await app.press("search-submit");
  await app.waitFor("discovery-note-n882");
  expect(requests(app, "users/search")).toHaveLength(0);
});

test("search shows both Web permission messages without a submit control when all search is disabled", async () => {
  const app = await open(entry, launch({ routes: {
    i: { body: { ...author, policies: { canSearchNotes: false, canSearchUsers: false } } },
  } }));
  await login(app);
  await app.press("nav-search");
  await app.waitFor("帖子检索不可用");
  await app.waitFor("魔王检索不可用");
  expect(app.shows("search-input")).toBe(false);
  expect(app.shows("search-submit")).toBe(false);
  expect(requests(app, "users/search")).toHaveLength(0);
  expect(requests(app, "notes/search")).toHaveLength(0);
});

test("search for a camper, follow explicitly, cancel unfollow once and re-read the server relationship", async () => {
  let follows = false;
  const app = await open(entry, launch({ routes: {
    "users/search": { body: [guide] },
    "users/show": () => ({ body: { ...guide, isFollowing: follows } }),
    "users/notes": { body: [post(882, { userId: guide.id, user: guide })] },
    "following/create": () => { follows = true; return { status: 204 }; },
    "following/delete": () => { follows = false; return { status: 204 }; },
  } }));
  await login(app);
  await app.press("nav-search");
  await app.waitFor("search-user");
  await app.press("search-user");
  await app.type("search-input", "山野");
  await app.press("search-submit");
  await app.waitFor("discovery-user-alpine");
  expect(body(app, "users/search")).toMatchObject({ query: "山野", origin: "local", offset: 0 });
  await app.press("discovery-user-alpine");
  await app.waitFor("discovery-note-n882");
  expect(body(app, "users/show")).toEqual({ username: "guide" });
  expect(body(app, "users/notes")).toMatchObject({ userId: "alpine", withReplies: true, withChannelNotes: true, withRenotes: true });
  expect(app.shows("profile-following")).toBe(false);
  expect(app.shows("profile-followers")).toBe(false);
  expect(requests(app, "following/create")).toHaveLength(0);
  await app.press("profile-follow");
  await app.waitFor("profile-followers");
  expect(body(app, "following/create")).toEqual({ userId: "alpine" });
  expect(body(app, "users/show")).toEqual({ userId: "alpine" });
  await app.press("profile-follow");
  await app.waitFor("profile-cancel");
  expect(app.shows("要取消对 山野 的关注吗？")).toBe(true);
  await app.press("profile-cancel");
  expect(requests(app, "following/delete")).toHaveLength(0);
  await app.press("profile-follow");
  await app.waitFor("profile-confirm");
  await app.press("profile-confirm");
  await app.waitFor("text:关注");
  expect(body(app, "following/delete")).toEqual({ userId: "alpine" });
  expect(requests(app, "users/show")).toHaveLength(3);
});

test("self profile uses pinned and regular posts without exposing follow; attachment filter requests the proper mode", async () => {
  const app = await open(entry, launch({ routes: {
    "users/show": { body: { ...author, pinnedNotes: [post(805)] } },
    "users/notes": req => ({ body: JSON.parse(req.body!).withFiles ? [] : [post(806)] }),
  } }));
  await login(app);
  await app.press("nav-profile");
  await app.waitFor("profile-user");
  await app.press("profile-user");
  await app.waitFor("profile-card");
  expect(app.shows("profile-follow")).toBe(false);
  await app.waitFor("pinned-note-n805");
  await app.waitFor("user-posts-files");
  await app.press("user-posts-files");
  await app.waitFor("没有帖子");
  expect(body(app, "users/notes")).toMatchObject({ userId: author.id, withFiles: true, withReplies: false, withRenotes: false });
});

test("discover a topic, open its timeline, insert its hashtag into the draft without posting", async () => {
  const app = await open(entry, launch({ width: 760, height: 760, scheme: "dark", platform: "macos", routes: {
    "hashtags/trend": { body: [{ tag: "星塔", usersCount: 7, chart: [2, 5] }] },
    "notes/featured": { body: [post(830)] },
    "notes/search-by-tag": { body: [post(831)] },
  } }));
  await login(app);
  await app.press("nav-explore");
  await app.waitFor("discovery-note-n830");
  await app.press("explore-topics");
  await app.waitFor("discovery-topic-星塔");
  await app.press("discovery-topic-星塔");
  await app.waitFor("discovery-note-n831");
  expect(body(app, "notes/search-by-tag")).toEqual({ tag: "星塔", limit: 10 });
  await app.press("tag-more");
  await app.waitFor("tag-embed");
  await app.press("tag-embed");
  await app.waitFor("embed-height");
  await app.clear("embed-height");
  await app.type("embed-height", "0");
  await app.press("embed-apply");
  await app.press("embed-generate");
  await app.waitFor("embed-copy");
  await app.press("embed-copy");
  await app.waitUntil(() => !!app.clipboard()?.includes("/embed/tags/" + encodeURIComponent("星塔") + "?maxHeight=0"));
  await app.press("post-panel-cancel");
  await app.press("tag-post");
  await app.waitFor("post-hashtags");
  expect(app.value("post-hashtags")).toBe("星塔");
  await app.type("post-text", "暂存的游记");
  await app.press("post-close");
  await app.waitUntil(() => requests(app, "notes/search-by-tag").length === 2);
  await app.waitFor("tag-post");
  await app.press("tag-post");
  await app.waitFor("post-hashtags");
  expect(app.value("post-hashtags")).toBe("星塔");
  expect(app.value("post-text")).toBe("暂存的游记");
  expect(requests(app, "notes/create")).toHaveLength(0);
});

test("avatar opens a locked camper and only an explicit confirmation cancels a pending request", async () => {
  let pending = true;
  const app = await open(entry, launch({ routes: {
    "notes/local-timeline": { body: [post(80, { user: guide, userId: guide.id })] },
    "users/show": () => ({ body: { ...guide, isLocked: true, hasPendingFollowRequestFromYou: pending } }),
    "users/notes": { body: [] },
    "following/requests/cancel": () => { pending = false; return { status: 204 }; },
  } }));
  await login(app);
  await app.press("profile-n80");
  await app.waitFor("关注请求待批准");
  await app.press("profile-follow");
  await app.waitFor("profile-confirm");
  expect(app.shows("要取消申请关注山野吗？")).toBe(true);
  expect(requests(app, "following/requests/cancel")).toHaveLength(0);
  await app.press("profile-confirm");
  await app.waitFor("申请关注");
  expect(body(app, "following/requests/cancel")).toEqual({ userId: guide.id });
  expect(requests(app, "following/delete")).toHaveLength(0);
  expect(requests(app, "following/create")).toHaveLength(0);
});

test("pick a local author, reject an inverted time range and submit both filters", async () => {
  const app = await open(entry, launch({ routes: {
    "users/search": { body: [guide] },
    "notes/search": { body: [] },
  } }));
  await login(app);
  await app.press("nav-search");
  await app.waitFor("search-input");
  await app.type("search-input", "旅行");
  await app.press("search-options");
  await app.press("search-choose");
  await app.type("search-name", "山野");
  await app.press("search-find");
  await app.waitFor("search-author-alpine");
  await app.press("search-author-alpine");
  await app.type("search-from", "2026-12-10");
  await app.type("search-to", "2026-12-09");
  await app.press("search-submit");
  await app.waitFor("无效值。");
  expect(requests(app, "notes/search")).toHaveLength(0);
  await app.clear("search-to");
  await app.type("search-to", "2026-12-11");
  await app.press("search-submit");
  await app.waitFor("没有帖子");
  expect(body(app, "notes/search")).toMatchObject({ query: "旅行", userId: guide.id,
    rangeStartAt: new Date(2026, 11, 10).getTime(), rangeEndAt: new Date(2026, 11, 11, 23, 59, 59, 999).getTime() });
});

const illustration = { id: "pic", name: "布景.png", url: "http://localhost:3000/pic.png", thumbnailUrl: null,
  type: "image/png", isSensitive: false, properties: { width: 900, height: 680 } };
const work = { id: "art", title: "沿途风景", user: guide, likedCount: 3, isLiked: false, createdAt: post(80).createdAt };
async function fromMore(app: App, section: "gallery" | "pages" | "play") {
  await app.press("nav-more");
  await app.waitFor("nav-" + section);
  await app.press("nav-" + section);
}

test("catalog pages use the right account endpoints, like cursors and compact script-free previews", async () => {
  const calls: [string, object | undefined][] = [];
  const api = createDiscovery(async <T>(endpoint: string, data?: object) => {
    calls.push([endpoint, data]);
    return Array.from({ length: (data as { limit: number }).limit }, (_, index) => {
      const item = { ...work, id: "work" + index, name: "day", script: "PRIVATE_SOURCE", content: [{ type: "text", text: "READ_ONLY_ON_OPEN" }] };
      return endpoint.endsWith("likes") ? { id: "like" + index, post: item, page: item, flash: item } : item;
    }) as T;
  });
  for (const [collection, liked, my, user] of [
    ["gallery", "i/gallery/likes", "i/gallery/posts", "users/gallery/posts"],
    ["pages", "i/page-likes", "i/pages", "users/pages"],
    ["play", "flash/my-likes", "flash/my", "users/flashs"],
  ] as const) {
    const feed = await api.page({ kind: "catalog", collection, tab: "liked" }, "like10");
    expect(feed.next).toBe("like4");
    expect(calls.at(-1)).toEqual([liked, { limit: 5, untilId: "like10" }]);
    expect(JSON.stringify(feed)).not.toContain("PRIVATE_SOURCE");
    expect(JSON.stringify(feed)).not.toContain("READ_ONLY_ON_OPEN");
    await api.page({ kind: "catalog", collection, tab: "my" });
    expect(calls.at(-1)?.[0]).toBe(my);
    await api.page({ kind: "catalog", collection, tab: "my", userId: guide.id });
    expect(calls.at(-1)).toEqual([user, { limit: collection === "gallery" ? 6 : 20, userId: guide.id }]);
  }
});

test("gallery keeps sensitive previews covered, opens the native viewer, likes and confirms removal", async () => {
  const gallery = { ...work, description: "傍晚", isSensitive: true, files: [illustration] };
  const app = await open(entry, launch({ routes: {
    "gallery/posts": { body: [gallery] }, "gallery/featured": { body: [{ ...gallery, id: "picked" }] },
    "gallery/posts/show": { body: gallery },
    "gallery/posts/like": { status: 204 }, "gallery/posts/unlike": { status: 204 },
    "users/show": { body: guide }, "users/notes": { body: [] },
  } }));
  await login(app);
  await fromMore(app, "gallery");
  await app.waitFor("gallery-work-art");
  await app.waitFor("featured-gallery-work-picked");
  expect(body(app, "gallery/posts")).toEqual({ limit: 6 });
  await app.press("gallery-featured");
  await app.waitUntil(() => !app.shows("featured-gallery-work-picked"));
  expect(app.shows("gallery-work-art")).toBe(true);
  await app.press("gallery-work-art");
  await app.waitFor("work-media-pic");
  expect(body(app, "gallery/posts/show")).toEqual({ postId: work.id });
  expect(app.accessibility("work-media-pic")?.label).toBe("显示敏感内容");
  expect(requests(app, "gallery/posts/like")).toHaveLength(0);
  await app.press("work-media-pic");
  await app.press("work-media-pic");
  await app.waitFor("photo-dialog");
  await app.press("photo-close");
  await app.waitFor("work-like");
  await app.press("work-like");
  await app.waitFor("label:取消喜欢 4");
  expect(body(app, "gallery/posts/like")).toEqual({ postId: work.id });
  await app.waitUntil(() => !app.shows("waiting-dialog"));
  await app.press("work-like");
  await app.waitFor("work-confirm");
  expect(requests(app, "gallery/posts/unlike")).toHaveLength(0);
  await app.press("work-confirm");
  await app.waitFor("label:喜欢！ 3");
  expect(body(app, "gallery/posts/unlike")).toEqual({ postId: work.id });
  await app.waitUntil(() => !app.shows("waiting-dialog"));
  await app.press("work-author");
  await app.waitFor("profile-card");
  expect(body(app, "users/show")).toEqual({ username: guide.username });
});

test("static page reads nested sections, MFM and a NoteCard using the canonical path", async () => {
  const page = { ...work, name: "stories/camp", script: "", variables: [], content: [
    { type: "section", title: "第一节", children: [
      { type: "text", text: "启程前的约定" }, { type: "note", note: "n921" },
    ] },
  ] };
  const app = await open(entry, launch({ routes: {
    "pages/featured": { body: [page] }, "pages/show": { body: page },
    "notes/show": { body: post(921) },
  } }));
  await login(app);
  await fromMore(app, "pages");
  await app.waitFor("pages-work-art");
  await app.press("pages-work-art");
  await app.waitFor("第一节");
  await app.waitFor("启程前的约定");
  await app.waitFor("block-2-note-n921");
  expect(body(app, "pages/show")).toEqual({ username: guide.username, name: page.name });
  expect(body(app, "notes/show")).toEqual({ noteId: "n921" });
  expect(app.shows("work-browser")).toBe(false);
  expect(app.openedUrls()).toHaveLength(1);
});

test("a script, dynamic block or unsupported media rejects the entire native page before reading embedded notes", async () => {
  const target = { collection: "pages", username: "guide", name: "intro" } as const;
  const note = { type: "note", note: "n921" };
  for (const content of [
    { script: "PRIVATE_SOURCE", content: [note] },
    { content: [note, { type: "section", title: "交互", children: [{ type: "button" }] }] },
    { content: [note, { type: "image", fileId: "gone" }] },
    { content: [note], variables: [{ name: "dynamic" }] },
  ]) {
    const api = createDiscovery(async <T>() => ({ ...work, ...content }) as T);
    const result = await api.work(target);
    expect(result.browserOnly).toBe(true);
    expect(result.blocks).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("PRIVATE_SOURCE");
  }
  const page = { ...work, name: target.name, content: [note, { type: "post" }] };
  const app = await open(entry, launch({ routes: { "pages/featured": { body: [page] }, "pages/show": { body: page } } }));
  await login(app);
  await fromMore(app, "pages");
  await app.waitFor("pages-work-art");
  await app.press("pages-work-art");
  await app.waitFor("work-browser");
  expect(app.shows("work-open")).toBe(false);
  expect(app.accessibility("work-browser")?.label).toBe("查看页面");
  expect(requests(app, "notes/show")).toHaveLength(0);
  expect(app.openedUrls()).toHaveLength(1);
  await app.press("work-browser");
  await app.waitFor("web-page");
  expect(app.openedUrls()).toHaveLength(1);
});

test("Play search and likes stay native and opening the game requires the explicit WebView action", async () => {
  const flash = { ...work, script: "PRIVATE_SOURCE", summary: "星空物语" };
  const app = await open(entry, launch({ platform: "linux", width: 880, height: 800, routes: {
    "flash/featured": { body: [] }, "flash/search": { body: [flash] },
    "flash/show": { body: flash }, "flash/like": { status: 204 },
  } }));
  await login(app);
  await fromMore(app, "play");
  await app.waitFor("play-search");
  await app.press("play-search");
  await app.waitFor("play-input");
  await app.type("play-input", "星空");
  await app.press("play-submit");
  await app.waitFor("play-work-art");
  expect(body(app, "flash/search").query).toBe("星空");
  await app.press("play-work-art");
  await app.waitFor("work-browser");
  expect(app.shows("work-open")).toBe(false);
  expect(app.accessibility("work-browser")?.label).toBe("Play");
  expect(app.shows("PRIVATE_SOURCE")).toBe(false);
  await app.press("work-like");
  expect(body(app, "flash/like")).toEqual({ flashId: work.id });
  expect(app.openedUrls()).toHaveLength(1);
  await app.waitUntil(() => !app.shows("waiting-dialog"));
  await app.press("work-browser");
  await app.waitFor("web-page");
  expect(app.openedUrls()).toHaveLength(1);
});

test("user hashtag lookup searches people and profile followers resolve the account behind each relation", async () => {
  const app = await open(entry, launch({ routes: {
    "hashtags/users": { body: [guide] },
    "users/show": { body: { ...guide, followersVisibility: "public" } },
    "users/notes": { body: [] },
    "users/followers": { body: [{ id: "relation", follower: author }] },
  } }));
  await login(app);
  await app.press("nav-search");
  await app.waitFor("search-user");
  await app.press("search-user");
  await app.type("search-input", "#星塔");
  await app.press("search-submit");
  await app.waitFor("search-lookup-confirm");
  await app.press("search-lookup-confirm");
  await app.waitFor("discovery-user-alpine");
  expect(body(app, "hashtags/users")).toEqual({ tag: "星塔", origin: "combined", sort: "+follower", offset: 0, limit: 30 });
  expect(requests(app, "notes/search-by-tag")).toHaveLength(0);
  await app.press("discovery-user-alpine");
  await app.waitFor("profile-followers");
  await app.press("profile-followers");
  await app.waitFor("discovery-user-camper");
  expect(body(app, "users/followers").userId).toBe(guide.id);
});

test("profile achievements use Web order and keep another camper's criteria and locked cards private", async () => {
  const earned = [{ name: "notes100", unlockedAt: 1_790_000_000_000 }, { name: "notes1", unlockedAt: 1_760_000_000_000 }];
  expect(orderedMedals(earned, false).map(row => row.name)).toEqual(["notes1", "notes100"]);
  expect(orderedMedals(earned, true)).toHaveLength(78);
  const app = await open(entry, launch({ routes: {
    "notes/local-timeline": { body: [post(80, { user: guide, userId: guide.id })] },
    "users/show": { body: guide }, "users/notes": { body: [] }, "users/achievements": { body: earned },
  } }));
  await login(app);
  await app.press("profile-n80");
  await app.waitFor("profile-achievements");
  await app.press("profile-achievements");
  await app.waitFor("award-notes1");
  await app.waitFor("畅所欲言");
  expect(body(app, "users/achievements")).toEqual({ userId: guide.id });
  expect(app.shows("发布第 1 篇帖子")).toBe(false);
  expect(app.shows("award-notes10")).toBe(false);
  expect(requests(app, "i/claim-achievement")).toHaveLength(0);
});

test("profile activity shares the daily heatmap query and permits folding each plot", async () => {
  const counts = [5, 1, 0, 3];
  const app = await open(entry, launch({ routes: {
    "users/show": { body: author }, "users/notes": { body: [] },
    "charts/user/notes": { body: { inc: counts, diffs: { withFile: counts, renote: counts, reply: counts, normal: counts } } },
    "charts/user/following": { body: { local: { followings: { inc: counts }, followers: { inc: counts } } } },
    "charts/user/pv": { body: { pv: { user: counts, visitor: counts }, upv: { user: counts, visitor: counts } } },
  } }));
  await login(app);
  await app.press("profile-n80");
  await app.waitFor("profile-activity");
  await app.press("profile-activity");
  await app.waitFor("plot-Heatmap");
  await app.waitFor("plot-Notes");
  expect(requests(app, "charts/user/notes")).toHaveLength(1);
  expect(body(app, "charts/user/notes")).toMatchObject({ userId: author.id, span: "day" });
  for (const chart of ["following", "pv"]) {
    expect(body(app, "charts/user/" + chart)).toEqual({ userId: author.id, span: "day", limit: 30 });
  }
  await app.press("activity-Heatmap");
  await app.waitUntil(() => !app.shows("plot-Heatmap"));
  expect(app.shows("plot-Notes")).toBe(true);
});

test("embed previews only constrain scrollable targets and do not modify generated iframe settings", () => {
  const opts = { colorMode: "auto", rounded: true, border: true, header: true, maxHeight: "0" } as const;
  expect(embedUrl("", "notes", "n", opts, true)).toBe("/embed/notes/n");
  expect(embedUrl("", "clips", "c", opts, true)).toBe("/embed/clips/c?maxHeight=500");
  const extended = { ...opts, header: false, maxHeight: "954", colorMode: "dark", border: false } as const;
  expect(embedUrl("", "clips", "c", extended, true)).toBe("/embed/clips/c?header=false&maxHeight=700&colorMode=dark&border=false");
  expect(embedUrl("", "clips", "c", extended)).toBe("/embed/clips/c?header=false&maxHeight=954&colorMode=dark&border=false");
});

test("profile menu embeds the user timeline and opens the signed-in account QR code", async () => {
  const app = await open(entry, { ...launch({ height: 1080, routes: {
    "users/show": { body: author }, "users/notes": { body: [post(806)] },
  } }), reducedMotion: true });
  await login(app);
  await app.press("profile-n80");
  await app.waitFor("profile-menu");
  await app.press("profile-menu");
  await app.waitFor("profile-embed");
  expect(app.shows("profile-moderation")).toBe(false);
  await app.press("profile-embed");
  await app.waitFor("profile-embed-posts");
  await app.press("profile-embed-posts");
  await app.waitFor("embed-height");
  await app.press("embed-generate");
  await app.waitFor("embed-copy");
  await app.press("embed-copy");
  await app.waitUntil(() => !!app.clipboard()?.includes("/embed/user-timeline/camper?maxHeight=700"));
  expect(app.clipboard()).toContain("/embed.js");
  await app.press("post-panel-cancel");
  await app.press("profile-menu");
  await app.waitFor("profile-qr");
  await app.press("profile-qr");
  await app.waitFor("qr-code");
});

test("profile moderation only assigns manual roles after the expiration dialog is accepted", async () => {
  const app = await open(entry, launch({ height: 1080, routes: {
    i: { body: { ...author, isModerator: true } },
    "notes/local-timeline": { body: [post(80, { user: guide, userId: guide.id })] },
    "users/show": { body: guide }, "users/notes": { body: [] },
    "admin/roles/list": { body: [{ id: "manual", target: "manual", name: "向导" }, { id: "auto", target: "conditional", name: "常客" }] },
    "admin/roles/assign": { status: 204 },
  } }));
  await login(app);
  await app.press("profile-n80");
  await app.waitFor("profile-menu");
  for (const action of ["cancel", "save"]) {
    await app.press("profile-menu");
    await app.waitFor("profile-moderation");
    expect(app.shows("profile-qr")).toBe(false);
    await app.press("profile-roles");
    await app.waitFor("profile-role-manual");
    expect(app.shows("profile-role-auto")).toBe(false);
    await app.press("profile-role-manual");
    await app.waitFor("profile-duration-60");
    await app.press("profile-duration-60");
    expect(requests(app, "admin/roles/assign")).toHaveLength(0);
    await app.press("profile-panel-" + action);
    await app.waitUntil(() => !app.shows("profile-panel") && !app.shows("waiting-dialog"));
  }
  expect(body(app, "admin/roles/assign")).toMatchObject({ userId: guide.id, roleId: "manual" });
  expect(typeof body(app, "admin/roles/assign").expiresAt).toBe("number");
  expect(requests(app, "admin/roles/assign")).toHaveLength(1);
});

test("profile actions require an explicit mute duration, preserve cancellation and target specified posts", async () => {
  const app = await open(entry, launch({ height: 1080, routes: {
    "notes/local-timeline": { body: [post(80, { user: guide, userId: guide.id })] },
    "users/show": { body: guide }, "users/notes": { body: [] }, "mute/create": { status: 204 },
  } }));
  await login(app);
  await app.press("profile-n80");
  await app.waitFor("profile-menu");
  await app.press("profile-menu");
  await app.waitFor("profile-block");
  await app.press("profile-block");
  await app.waitFor("profile-action-cancel");
  await app.press("profile-action-cancel");
  expect(requests(app, "blocking/create")).toHaveLength(0);
  await app.press("profile-menu");
  await app.waitFor("profile-mute");
  await app.press("profile-mute");
  await app.waitFor("profile-duration-10");
  await app.press("profile-duration-10");
  expect(requests(app, "mute/create")).toHaveLength(0);
  await app.press("profile-panel-save");
  await app.waitUntil(() => !app.shows("profile-panel") && !app.shows("waiting-dialog"));
  expect(body(app, "mute/create").userId).toBe(guide.id);
  expect(typeof body(app, "mute/create").expiresAt).toBe("number");
  await app.press("profile-menu");
  await app.waitFor("profile-specified");
  await app.press("profile-specified");
  await app.waitFor("post-text");
  expect(app.value("post-text")).toBe("@guide ");
  expect(requests(app, "notes/create")).toHaveLength(0);
});

test("gallery edits use original drive file flags, then update and delete only the author's post", async () => {
  const owned = { ...work, user: author, description: "山顶", files: [illustration], isSensitive: true };
  const app = await open(entry, launch({ height: 1040, routes: {
    "gallery/posts": { body: [] }, "gallery/featured": { body: [] }, "gallery/posts/show": { body: owned },
    "gallery/posts/create": { body: owned }, "gallery/posts/update": { body: owned }, "gallery/posts/delete": { status: 204 },
    "drive/folders": { body: [] }, "drive/files": { body: [illustration] },
  } }));
  await login(app);
  await fromMore(app, "gallery");
  await app.waitFor("gallery-new");
  await app.press("gallery-new");
  await app.waitFor("gallery-editor");
  await app.type("gallery-title", owned.title);
  await app.type("gallery-description", owned.description);
  await app.press("gallery-attach");
  await app.waitFor("gallery-drive");
  await app.press("gallery-drive");
  await app.waitFor("gallery-file-pic");
  await app.press("gallery-file-pic");
  await app.press("gallery-picker-done");
  await app.waitFor("gallery-remove-pic");
  await app.press("gallery-sensitive");
  await app.press("gallery-save");
  await app.waitFor("work-edit");
  expect(body(app, "gallery/posts/create")).toEqual({ title: owned.title, description: "山顶", isSensitive: true, fileIds: ["pic"] });
  await app.waitUntil(() => !app.shows("waiting-dialog"));
  await app.press("work-edit");
  await app.waitFor("gallery-delete");
  expect(app.value("gallery-title")).toBe(owned.title);
  await app.press("gallery-sensitive");
  await app.clear("gallery-description");
  await app.press("gallery-save");
  await app.waitFor("work-edit");
  expect(body(app, "gallery/posts/update")).toEqual({ postId: "art", title: owned.title, description: null, isSensitive: false, fileIds: ["pic"] });
  await app.waitUntil(() => !app.shows("waiting-dialog"));
  await app.press("work-edit");
  await app.waitFor("gallery-delete");
  await app.press("gallery-delete");
  await app.waitFor("gallery-delete-cancel");
  await app.press("gallery-delete-cancel");
  expect(requests(app, "gallery/posts/delete")).toHaveLength(0);
  await app.press("gallery-delete");
  await app.waitFor("gallery-delete-confirm");
  await app.press("gallery-delete-confirm");
  await app.waitFor("gallery-new");
  expect(body(app, "gallery/posts/delete")).toEqual({ postId: "art" });
});

test("profile public collections, activity and grid page sizes follow Web routes and relation IDs", async () => {
  const calls: [string, object | undefined][] = [];
  const api = createDiscovery(async <T>(endpoint: string, params?: object) => {
    calls.push([endpoint, params]);
    if (endpoint === "users/reactions") {
      return Array.from({ length: 20 }, (_, index) => ({
        id: "rid" + index, createdAt: post(1).createdAt, type: "🎉", note: post(index),
      })) as T;
    }
    if (endpoint === "users/notes") return [post(938, { files: [illustration, { ...illustration, id: "more" }] })] as T;
    return [{ id: "club", name: "同行魔王", userIds: ["u1", "u2"] }] as T;
  });
  expect(discoveryTitle("/explore#users")).toBe("发现");
  expect(discoveryTitle("/explore#roles")).toBe("发现");
  expect(discoveryTitle("/@guide/home")).toBe("@guide");
  expect(discoveryTitle("/@guide/lists")).toBe("@guide");
  expect(discoveryTitle("/@guide/clips")).toBe("@guide");
  const profile = { kind: "profile", userId: guide.id } as const;
  const reactions = await api.page({ ...profile, tab: "reactions" });
  expect(reactions.next).toBe("rid19");
  expect(reactions.rows[0].reaction?.type).toBe("🎉");
  expect(calls.at(-1)).toEqual(["users/reactions", { userId: guide.id, limit: 20 }]);
  const media = await api.page({ ...profile, tab: "media" });
  expect(calls.at(-1)).toEqual(["users/notes", { userId: guide.id, limit: 15, withFiles: true }]);
  expect(media.rows.map(item => item.file?.id)).toEqual(["pic", "more"]);
  const clips = await api.page({ ...profile, tab: "clips" });
  expect(calls.at(-1)).toEqual(["users/clips", { userId: guide.id, limit: 20 }]);
  expect(clips.rows[0].shortcut?.path).toBe("/clips/club");
  const lists = await api.page({ ...profile, tab: "lists" });
  expect(calls.at(-1)).toEqual(["users/lists/list", { userId: guide.id }]);
  expect(lists.rows[0].shortcut?.path).toBe("/list/club");
});

test("profile tabs hide private reactions and open a sensitive attachment's note after explicit reveal", async () => {
  const note = post(932, { files: [{ ...illustration, isSensitive: true }] });
  const app = await open(entry, launch({ routes: {
    "notes/local-timeline": { body: [post(80, { user: guide, userId: guide.id })] },
    "users/show": { body: { ...guide, publicReactions: false } },
    "users/notes": req => ({ body: JSON.parse(req.body!).withFiles ? [note] : [] }),
    "notes/show": { body: note },
  } }));
  await login(app);
  await app.press("profile-n80");
  await app.waitFor("profile-files");
  expect(app.shows("profile-reactions")).toBe(false);
  await app.press("profile-files");
  await app.waitFor("profile-file-pic");
  expect(app.accessibility("profile-file-pic")?.label).toBe("显示敏感内容");
  await app.press("profile-file-pic");
  expect(app.accessibility("profile-file-pic")?.label).toBe(illustration.name);
  await app.press("profile-file-pic");
  await app.waitUntil(() => requests(app, "notes/show").length > 0);
  expect(body(app, "notes/show").noteId).toBe(note.id);
  expect(requests(app, "users/reactions")).toHaveLength(0);
});
