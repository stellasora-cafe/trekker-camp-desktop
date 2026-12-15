// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, open, test, type App } from "nsh/test";
import { launch, post } from "../../tests/fixtures";
import { birthdayRange, createWidgets, feedItems } from "../camp/widgets";
import { CampError } from "../camp/errors";
import { countdown } from "./WidgetsSocial";
import { defaultWidgets, widgetNames, widgetOptions, widgetOrder, type DesktopWidget, type WidgetOptions } from "../platform/widgets";
import { widgetHeight } from "./Widgets";
import { clockTime } from "./WidgetsClock";
import { activityDays } from "./WidgetsFeed";
import { metricLine, metricSamples } from "./WidgetsMetric";
import { queueCount, queueSample } from "./WidgetsQueue";
import { backgroundVisible, headerVisible } from "./WidgetsSettings";

const entry = "../../App.tsx";
const origin = "http://localhost:3000";
const key = JSON.stringify(["phoenix", origin, "desktop", "camper"]);
function options(widgets: DesktopWidget[], routes: NonNullable<Parameters<typeof launch>[0]>["routes"] = {}, prefs: WidgetOptions = {}) {
  const open = launch({ routes });
  return { ...open, storage: { ...open.storage, [key]: JSON.stringify({ widgets, widgetOptions: prefs }) } };
}
const requests = (app: App, endpoint: string) => app.requests().filter(r => r.url.endsWith("/api/client/" + endpoint));
const sent = (app: App, endpoint: string) => JSON.parse(requests(app, endpoint).at(-1)!.body || "{}");
async function login(app: App) {
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  if (app.shows("dismiss")) await app.press("dismiss");
}

test("widget order keeps the default trio and sanitizes saved options without reviving a removed widget", () => {
  expect(defaultWidgets).toEqual(["calendar", "notifications", "trends"]);
  expect([...widgetNames]).toEqual([
    "profile", "instanceInfo", "memo", "notifications", "timeline", "calendar", "rss", "rssTicker", "trends",
    "clock", "activity", "photos", "digitalClock", "unixClock", "postForm", "slideshow", "serverMetric",
    "onlineUsers", "jobQueue", "aichan", "userList", "clicker", "birthdayFollowings", "chat",
  ]);
  expect(widgetOrder(null)).toEqual(defaultWidgets);
  expect(widgetOrder([])).toEqual([]);
  expect(widgetOrder(["clock", "clock", "memo", "unknown", 0])).toEqual(["clock", "memo"]);
  const prefs = widgetOptions({ timeline: { src: "antenna", height: 0 }, clock: { size: "small" },
    rss: { refreshIntervalSec: 1, maxEntries: 999 }, transparent: ["photos", "unknown"] });
  expect(prefs.timeline).toEqual({ src: "home", height: 140 });
  expect(prefs.rss?.refreshIntervalSec).toBe(10);
  expect(prefs.rss?.maxEntries).toBe(100);
  expect(prefs.transparent).toEqual(["photos"]);
  expect(widgetHeight("clock", prefs, 310)).toBe(124);
  expect(widgetHeight("photos", prefs, 260)).toBe(297);
  expect(widgetHeight("notifications", prefs, 310)).toBe(300);
  expect(headerVisible("notifications", {})).toBe(true);
  expect(widgetOptions({ notifications: { height: 408, excludeTypes: ["reply", false, "reply"] } }).notifications)
    .toEqual({ height: 408, excludeTypes: ["reply"] });
  expect(widgetOptions({ serverMetric: { view: 5 } }).serverMetric?.view).toBe(0);
  expect(widgetHeight("serverMetric", {}, 310)).toBe(141);
  expect(widgetHeight("serverMetric", { serverMetric: { view: 4 }, hiddenHeaders: ["serverMetric"] }, 310)).toBe(114);
  expect(widgetHeight("aichan", {}, 310)).toBe(350);
  expect(backgroundVisible("aichan", widgetOptions({ transparent: ["aichan"] }))).toBe(false);
  expect(headerVisible("clicker", { hiddenHeaders: [] })).toBe(false);
  expect(widgetHeight("clicker", { clicker: { showHeader: true } }, 310)).toBe(193);
  expect(widgetOptions({ jobQueue: { sound: "yes" } }).jobQueue?.sound).toBe(false);
  expect(widgetOrder(["button", "aiscript", "aiscriptApp", "instanceCloud", "federation"])).toEqual([]);
});

test("widget notifications confirm local exclusions, leave the inbox intact and preserve the filter during resize", async () => {
  const note = post(80);
  const app = await open(entry, { ...options(["notifications"], {
    "i/notifications": req => ({ body: JSON.parse(req.body!).excludeTypes?.includes("reply") ? [] :
      [{ id: "reply1", type: "reply", note, createdAt: note.createdAt }] }),
  }), reducedMotion: true });
  const prefs = () => JSON.parse(app.storage()[key]).widgetOptions as WidgetOptions;
  await login(app);
  await app.waitFor("widget-reply1-note-n80");
  await app.press("widget-config-notifications");
  await app.waitFor("widget-notifications-select");
  await app.press("widget-notifications-none");
  await app.press("post-panel-cancel");
  expect(prefs().notifications).toBe(undefined);
  expect(app.shows("widget-reply1-note-n80")).toBe(true);
  await app.press("widget-config-notifications");
  await app.waitFor("widget-notifications-select");
  await app.press("widget-notifications-none");
  await app.press("widget-notifications-all");
  await app.press("widget-notifications-type-reply");
  await app.press("widget-notifications-confirm");
  await app.waitUntil(() => prefs().notifications?.excludeTypes.includes("reply") === true);
  expect(prefs().notifications).toEqual({ height: 300, excludeTypes: ["reply"] });
  await app.waitUntil(() => !app.shows("widget-reply1-note-n80"));
  await app.waitUntil(() => app.texts().includes("无通知"));
  await app.press("widget-edit");
  await app.press("widget-settings-notifications");
  await app.waitFor("widget-field-height");
  await app.clear("widget-field-height");
  await app.type("widget-field-height", "408");
  await app.press("widget-header");
  await app.press("widget-save");
  await app.waitUntil(() => prefs().notifications?.height === 408);
  await app.press("widget-finish");
  expect(prefs().notifications?.excludeTypes).toEqual(["reply"]);
  expect(app.layout("widget-notifications")!.height).toBe(408);
  expect(app.shows("widget-config-notifications")).toBe(false);
  await app.press("nav-notifications");
  await app.waitFor("inbox-reply1-note-n80");
  expect(requests(app, "notifications/mark-all-as-read")).toHaveLength(0);
});

test("widget job queue reads only the newest public sample and exposes the Web opt-in sound control", async () => {
  const counts = { activeSincePrevTick: 2710, active: 3, delayed: 26, waiting: 0 };
  const data = { inbox: counts, deliver: { ...counts, waiting: 1 } };
  expect(queueSample("statsLog", [data, { inbox: counts }])).toEqual(data);
  expect(queueSample("stats", { inbox: counts, deliver: { ...counts, waiting: -1 } })).toBe(undefined);
  expect(queueSample("statsLog", [])).toBe(undefined);
  expect([0, 2, 2300, 1234000].map(queueCount)).toEqual(["0", "2", "2.3K", "1.23M"]);
  const app = await open(entry, { ...options(["jobQueue"]), reducedMotion: true });
  await login(app);
  await app.waitFor("mkw-jobQueue");
  expect(app.texts()).toContain("Inbox queue");
  expect(app.texts()).toContain("Deliver queue");
  expect(requests(app, "admin/queue/stats")).toHaveLength(0);
  await app.press("widget-edit");
  await app.press("widget-settings-jobQueue");
  await app.waitFor("widget-queue-sound");
  await app.press("widget-queue-sound");
  await app.press("widget-transparent");
  await app.press("widget-save");
  await app.waitUntil(() => JSON.parse(app.storage()[key]).widgetOptions.jobQueue?.sound === true);
  expect(JSON.parse(app.storage()[key]).widgetOptions.transparent).toContain("jobQueue");
});

const save = { gameVersion: 2, cookies: 0, clicked: 0, totalCookies: 0, totalHandmadeCookies: 0,
  achievements: ["sample"], facilities: [{ id: 4 }] };

test("widget clicker shares a session, initializes a missing save, and serializes late increments", async () => {
  let reads = 0;
  const writes: number[] = [];
  let unblock!: () => void;
  const block = new Promise<void>(resolve => { unblock = resolve; });
  const api = createWidgets(async <T>(path: string, body?: object) => {
    if (path === "i/registry/get") { reads++; throw new CampError("NO_SUCH_KEY"); }
    if (path === "i/registry/set") {
      writes.push((body as { value: { cookies: number } }).value.cookies);
      if (writes.length === 1) await block;
    }
    return undefined as T;
  });
  let count: number | null = null;
  let second: number | null = null;
  let loaded!: () => void;
  const ready = new Promise<void>(resolve => { loaded = resolve; });
  const one = api.clicker("demo", () => true, n => { count = n; loaded(); });
  const two = api.clicker("demo", () => true, n => { second = n; });
  await ready;
  one.click();
  two.click();
  expect([reads, count, second]).toEqual([1, 2, 2]);
  expect(writes).toEqual([0]);
  unblock();
  await one.release();
  await two.release();
  expect(writes).toEqual([0, 2]);
});

test("widget clicker counts native presses, claims once and writes only changed Web save data", async () => {
  let current = save;
  const app = await open(entry, { ...options(["clicker"], {
    "i/registry/get": { body: save },
    "i/registry/set": req => { current = JSON.parse(req.body!).value; return { status: 204 }; },
    "i/claim-achievement": { status: 204 },
  }), clock: {}, reducedMotion: true });
  await login(app);
  await app.waitFor("widget-clicker-cookie");
  expect(sent(app, "i/registry/get")).toEqual({ scope: ["clickerGame"], key: "saveData" });
  expect(app.shows("Clicker")).toBe(false);
  await app.press("widget-clicker-cookie");
  await app.press("widget-clicker-cookie");
  await app.clock!.fastForward(1100);
  expect(app.texts()).toContain("2cps");
  expect(requests(app, "i/claim-achievement")).toHaveLength(1);
  expect(sent(app, "i/claim-achievement")).toEqual({ name: "cookieClicked" });
  expect(requests(app, "i/registry/set")).toHaveLength(0);
  await app.clock!.fastForward(4100);
  await app.waitUntil(() => requests(app, "i/registry/set").length === 1);
  expect(current).toEqual({ ...save, cookies: 2, clicked: 2, totalCookies: 2, totalHandmadeCookies: 2 });
  await app.clock!.fastForward(6000);
  expect(requests(app, "i/registry/set")).toHaveLength(1);
  await app.press("widget-clicker-cookie");
  await app.setLifecycle("background");
  await app.waitUntil(() => requests(app, "i/registry/set").length === 2);
  await app.clock!.fastForward(30000);
  expect(requests(app, "i/registry/set")).toHaveLength(2);
  expect(current.cookies).toBe(3);
});

const serverInfo = { cpu: { model: "Camp CPU", cores: 8 }, mem: { total: 16384 }, fs: { total: 4096, used: 1536 } };
const sample = (cpu: number) => ({ cpu, mem: { active: 4096, used: 8192 }, net: { rx: 32768, tx: 1048576 } });

test("widget server metrics reverse the last 50 samples, use active RAM, and scale each network direction separately", () => {
  const history = Array.from({ length: 60 }, (_, i) => sample((60 - i) / 100));
  const original = metricSamples([], "statsLog", history);
  expect(original).toHaveLength(50);
  expect(original[0].cpu).toBe(0.11);
  expect(original[49].cpu).toBe(0.6);
  const live = metricSamples(original, "stats", sample(0.75));
  expect(live).toHaveLength(50);
  expect(live[0].cpu).toBe(0.12);
  expect(metricLine(live, "cpu", 16384).text).toBe("75%");
  expect(metricLine(live, "mem", 16384).text).toBe("25%");
  expect(metricLine(live, "rx", 16384).points[0]).toBe(15);
  expect(metricLine(live, "tx", 16384).points[0]).toBe(0);
  expect(metricLine(live, "rx", 16384).text).toBe("32KB");
  expect(metricLine(live, "tx", 16384).text).toBe("1MB");
  expect(metricSamples(live, "stats", null)).toBe(live);
  expect(metricSamples(live, "statsLog", [sample(0.1), {}])).toHaveLength(1);
  expect(metricLine([], "mem", 0).text).toBe("?");
});

test("widget server-info accepts disabled statistics and rejects malformed capacity data", async () => {
  let response: unknown = { cpu: { model: "?", cores: 0 }, mem: { total: 0 }, fs: { total: 0, used: 0 } };
  const api = createWidgets(async <T>(endpoint: string) => {
    expect(endpoint).toBe("server-info");
    return response as T;
  });
  expect((await api.serverInfo()).mem.total).toBe(0);
  response = { ...serverInfo, fs: { total: -1 } };
  const result = await api.serverInfo().then(() => "accepted", error => error.code);
  expect(result).toBe("BAD_RESPONSE");
});

test("widget server metrics cycle five Web views, restore settings and reuse the machine description", async () => {
  const app = await open(entry, { ...options(["serverMetric"], { "server-info": { body: serverInfo } }), reducedMotion: true });
  await login(app);
  await app.waitFor("mkw-serverMetric");
  await app.waitFor("widget-metric-cpu");
  await app.waitFor("widget-metric-mem");
  await app.press("widget-metric-view");
  await app.waitFor("widget-metric-rx");
  await app.waitFor("widget-metric-tx");
  await app.press("widget-metric-view");
  await app.waitFor("widget-metric-detail-2");
  expect(app.texts()).toContain("8 Logical cores");
  expect(app.texts()).toContain("Camp CPU");
  await app.press("widget-metric-view");
  await app.waitFor("widget-metric-detail-3");
  expect(app.texts()).toContain("Total: 16KB");
  await app.press("widget-metric-view");
  await app.waitFor("widget-metric-detail-4");
  await app.waitUntil(() => JSON.parse(app.storage()[key]).widgetOptions.serverMetric?.view === 4);
  expect(app.texts()).toContain("38%");
  expect(app.texts()).toContain("Free: 2.5KB");
  expect(app.texts()).toContain("Used: 1.5KB");
  await app.press("widget-metric-view");
  await app.waitFor("widget-metric-cpu");
  await app.press("widget-edit");
  await app.press("widget-settings-serverMetric");
  await app.waitFor("widget-header");
  await app.press("widget-header");
  await app.press("widget-transparent");
  await app.press("widget-save");
  await app.waitUntil(() => !app.shows("widget-metric-view"));
  await app.waitUntil(() => JSON.parse(app.storage()[key]).widgetOptions.transparent?.includes("serverMetric") === true);
  expect(requests(app, "server-info")).toHaveLength(1);
});

test("analog and digital clocks share offset calculations and activity days use local dates and all note categories", () => {
  const time = Date.UTC(2026, 11, 31, 16, 5, 2);
  expect(clockTime(time, 480).text).toBe("00:05:02");
  expect(clockTime(time, 540).label).toBe("JST");
  expect(clockTime(time, -210).offset).toBe("-03:30");
  const data = activityDays({ inc: [], diffs: { normal: [3, 0], reply: [1, 1], renote: [2, 0], withFile: [3, 0] } },
    new Date(2026, 11, 13));
  expect(data.days[0].total).toBe(6);
  expect(data.days[1].week).toBe(19);
  expect(data.days[0].size).toBe(1);
});

test("RSS removes non-web links, coalesces matching in-flight requests and keeps at most nine photos", async () => {
  const items = [{ link: "/about", title: "营地" }, { link: "javascript:test" }, { link: "file:///foo" },
    { link: "https://name:secret@invalid.test" }, {}, { link: "https://example.test/posts", title: "文章" }];
  expect(feedItems(items, origin)).toEqual([{ title: "营地", link: origin + "/about" }, { title: "文章", link: "https://example.test/posts" }]);
  let calls = 0;
  const api = createWidgets(async <T>(endpoint: string) => {
    if (endpoint === "drive/stream") return Array.from({ length: 15 }, (_, i) => ({ type: i ? "image/png" : "audio/ogg" })) as T;
    calls++;
    return { items } as T;
  });
  const url = "https://example.test/feed";
  await Promise.all([api.rss(url, origin), api.rss(url, origin)]);
  expect(calls).toBe(1);
  await api.rss(url, origin);
  expect(calls).toBe(2);
  expect(await api.photos()).toHaveLength(9);
});

test("the widget editor adds a clock, persists its display size and lays out all three clocks", async () => {
  const app = await open(entry, options(["digitalClock", "unixClock"]));
  await login(app);
  await app.waitFor("digital-clock");
  await app.waitFor("unix-clock");
  await app.press("widget-edit");
  await app.press("widget-picker");
  await app.waitFor("widget-add-clock");
  await app.press("widget-add-clock");
  await app.waitFor("widget-settings-clock");
  await app.press("widget-settings-clock");
  await app.waitFor("widget-option-size-small");
  await app.press("widget-option-size-small");
  await app.press("widget-save");
  await app.waitUntil(() => JSON.parse(app.storage()[key]).widgetOptions.clock?.size === "small");
  await app.press("widget-finish");
  await app.waitFor("analog-clock");
  expect(app.layout("analog-clock")!.height).toBe(124);
});

test("memo edits debounce into the Web account registry and the explicit save cancels its timer", async () => {
  const app = await open(entry, { ...options(["memo"], {
    "i/registry/get-detail": { body: { value: "" } }, "i/registry/set": { status: 204 },
  }), clock: {} });
  await login(app);
  await app.waitFor("widget-memo-input");
  await app.type("widget-memo-input", "星塔");
  await app.clock!.fastForward(500);
  expect(requests(app, "i/registry/set")).toHaveLength(0);
  await app.clock!.fastForward(600);
  await app.waitUntil(() => requests(app, "i/registry/set").length === 1);
  expect(sent(app, "i/registry/set")).toEqual({ scope: ["client", "base"], key: "memo", value: "星塔" });
  await app.type("widget-memo-input", "旅人");
  await app.press("widget-memo-save");
  await app.clock!.fastForward(1500);
  expect(requests(app, "i/registry/set")).toHaveLength(2);
});

test("activity switches views without another chart fetch and sensitive photos use the NoteCard media control", async () => {
  const chart = { inc: [3], diffs: { normal: [1], reply: [1], renote: [1], withFile: [0] } };
  const file = { id: "cover", name: "封面", url: origin + "/cover.png", type: "image/png", thumbnailUrl: null, isSensitive: true };
  const app = await open(entry, options(["activity", "photos"], {
    "charts/user/notes": { body: chart }, "drive/stream": { body: [file] },
  }));
  await login(app);
  await app.waitFor("widget-activity-calendar");
  await app.waitFor("widget-photo-media-cover");
  expect(sent(app, "charts/user/notes")).toEqual({ userId: "camper", span: "day", limit: 147 });
  expect(sent(app, "drive/stream")).toEqual({ type: "image/*", limit: 9 });
  await app.press("widget-activity-view");
  await app.waitFor("widget-activity-chart");
  expect(requests(app, "charts/user/notes")).toHaveLength(1);
});

test("a timeline widget switches between the main list and a scoped live feed", async () => {
  const app = await open(entry, options(["timeline"], {}, { timeline: { src: "local", height: 255 } }));
  await login(app);
  await app.waitFor("widget-tl-note-n80");
  await app.press("widget-source");
  await app.press("widget-source-home");
  await app.waitFor("deck-widget-note-n80");
  await app.press("widget-source");
  await app.press("widget-source-local");
  await app.waitFor("widget-tl-note-n80");
  expect(app.shows("note-n80")).toBe(true);
});

test("RSS and online counts stop polling in the background and resume in the foreground", async () => {
  const source = { url: "https://example.test/feed", refreshIntervalSec: 10, maxEntries: 1 };
  const app = await open(entry, { ...options(["rss", "onlineUsers"], {
    "fetch-rss": { body: { items: [{ link: "https://example.test/news", title: "新闻" }, { link: "/about" }] } },
    "get-online-users-count": { body: { count: 9 } },
  }, { rss: source }), clock: {} });
  await login(app);
  await app.waitFor("widget-rss-0");
  await app.waitFor("widget-online-count");
  expect(app.shows("widget-rss-1")).toBe(false);
  expect(sent(app, "fetch-rss")).toEqual({ url: source.url });
  await app.press("widget-rss-0");
  await app.waitUntil(() => app.openedUrls().at(-1) === "https://example.test/news");
  await app.clock!.fastForward(15000);
  await app.clock!.runFor(100);
  const feeds = requests(app, "fetch-rss").length;
  const users = requests(app, "get-online-users-count").length;
  expect(feeds >= 2 && users >= 2).toBe(true);
  await app.setLifecycle("background");
  await app.clock!.fastForward(60000);
  expect(requests(app, "fetch-rss")).toHaveLength(feeds);
  expect(requests(app, "get-online-users-count")).toHaveLength(users);
  await app.setLifecycle("active");
  await app.clock!.runFor(250);
  expect(requests(app, "fetch-rss")).toHaveLength(feeds + 1);
});

const guide = { id: "guide", username: "guide", name: "向导", avatarUrl: "" };
const birthdays = "users/get-following-users-by-birthday";

test("widget birthdays carry the local date across New Year and restore only supported periods", () => {
  const day = new Date(2026, 11, 30, 17);
  expect(birthdayRange("today", day)).toEqual({ month: 12, day: 30 });
  expect(birthdayRange("week", day)).toEqual({ begin: { month: 12, day: 30 }, end: { month: 1, day: 6 } });
  expect(countdown("2026-12-30", day)).toBe("今天");
  expect(countdown("2027-01-01", day)).toBe("2天后");
  expect(widgetOptions({ birthdayFollowings: { period: "never" } }).birthdayFollowings).toEqual({ height: 300, period: "3day" });
});

test("widget slideshow waits for folder confirmation before requesting drive images", async () => {
  const app = await open(entry, { ...options(["slideshow"], {
    "drive/folders": { body: [{ id: "folder1", name: "星空" }] },
    "drive/files": { body: [{ id: "photo", name: "星空.png", url: origin + "/photo.png", type: "image/png" }] },
  }), reducedMotion: true });
  await login(app);
  await app.press("mkw-slideshow");
  await app.waitFor("widget-slide-folder-folder1");
  await app.press("widget-slide-folder-folder1");
  expect(requests(app, "drive/files")).toHaveLength(0);
  await app.press("widget-slide-confirm");
  await app.waitUntil(() => requests(app, "drive/files").length === 1);
  expect(sent(app, "drive/files")).toEqual({ folderId: "folder1", type: "image/*", limit: 100 });
});

test("widget user list resolves its members and birthday congratulations keep the existing post", async () => {
  const app = await open(entry, { ...options(["userList", "birthdayFollowings"], {
    "users/lists/list": { body: [{ id: "people", name: "旅伴" }] },
    "users/lists/show": { body: { id: "people", name: "旅伴", userIds: [guide.id] } },
    "users/show": { body: [guide] },
    [birthdays]: { body: [{ id: guide.id, birthday: "2026-12-16", user: guide }] },
  }), reducedMotion: true });
  await login(app);
  await app.press("widget-choose-list");
  await app.waitFor("widget-list-people");
  await app.press("widget-list-people");
  await app.waitFor("widget-user-guide");
  expect(sent(app, "users/show").userIds).toEqual([guide.id]);
  expect(sent(app, birthdays).limit).toBe(18);
  await app.press("nav-compose");
  await app.waitFor("post-text");
  await app.type("post-text", "星空");
  await app.press("post-close");
  await app.waitUntil(() => !app.shows("post-dialog"));
  await app.press("widget-birthday-post-guide");
  await app.waitFor("post-text");
  expect(app.value("post-text")).toBe("@guide 星空");
  expect(requests(app, "notes/create")).toHaveLength(0);
});

test("widget chat switches to private requests without exposing encrypted payloads", async () => {
  const app = await open(entry, { ...options(["chat"], {
    "chat/history": req => {
      const { room, requests } = JSON.parse(req.body || "{}");
      return { body: room ? [] : [{ id: requests ? "r1" : "e1", createdAt: "2026-12-15T00:00:00Z",
        fromUserId: guide.id, fromUser: guide, toUserId: "camper", toRoomId: null,
        encryptionVersion: requests ? 0 : 1, text: requests ? "一起出发" : "forbidden", wire: "secret-wire" }] };
    },
  }), reducedMotion: true });
  await login(app);
  await app.waitFor("widget-chat-user-guide");
  expect(app.texts()).toContain("加密消息");
  expect(app.texts().join("").includes("forbidden")).toBe(false);
  await app.press("widget-chat-requests");
  await app.waitUntil(() => app.texts().includes("一起出发"));
});

test("widget fixed post form sends through the existing composer", async () => {
  const app = await open(entry, { ...options(["postForm"]), reducedMotion: true });
  await login(app);
  await app.waitFor("post-fixed");
  await app.type("post-text", "侧栏发帖");
  await app.press("post-send");
  await app.waitUntil(() => requests(app, "notes/create").length === 1);
  expect(sent(app, "notes/create").text).toBe("侧栏发帖");
});
