// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, open, test, type App } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { marqueeTime, newStatusbar, noteSummary, selectStatusbar, statusbars, statusbarSizes, type Statusbar } from "../app/statusbar";

const entry = "../../App.tsx";
const key = JSON.stringify(["phoenix", "http://localhost:3000", "desktop", author.id]);
const prefs = (app: App): Statusbar[] => JSON.parse(app.storage()[key] ?? "{}").ui?.statusbars ?? [];
const requests = (app: App, endpoint: string) => app.requests().filter(r => r.url.endsWith("/api/client/" + endpoint));
const body = (app: App, endpoint: string) => JSON.parse(requests(app, endpoint).at(-1)!.body || "{}");
const list = { id: "friends", name: "伙伴", userIds: ["line"], isPublic: false };
const note = post(617, { cw: "星塔攻略", text: "内容预警内的正文" });
const feed = { items: [{ link: "javascript:no" }, { title: "第一条", link: "https://example.test/article" }] };
const base = () => launch({ width: 960, height: 1450, routes: {
  "users/lists/list": { body: [list] },
  "notes/user-list-timeline": { body: [note] },
  "notes/show": { body: note },
  "fetch-rss": { body: feed },
} });
async function login(app: App) {
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  if (app.shows("dismiss")) await app.press("dismiss");
}
async function editor(app: App) {
  await app.press("nav-settings");
  await app.press("settings-preferences");
  await app.press("settings-statusbar");
  await app.waitFor("statusbar-add");
}

test("statusbar preferences retain Web defaults, generated IDs, sizing and width-based scrolling", () => {
  expect(statusbars(null)).toEqual([]);
  const first = newStatusbar();
  expect(first.id === newStatusbar().id).toBe(false);
  expect(first).toMatchObject({ size: "medium", name: null, type: null, black: false, props: {} });
  const rss = selectStatusbar(first, "rss");
  expect(rss).toMatchObject({ name: "NEWS", type: "rss", props: { shuffle: true, refreshIntervalSec: 120,
    marqueeDuration: 100, marqueeReverse: false, display: "marquee" } });
  const other = selectStatusbar(rss, "userList");
  expect(other.name).toBe("LIST TL");
  expect(other.props.url).toBeUndefined();
  expect(statusbars([rss, rss, { ...other, id: "counter", type: "federation" }, null])).toEqual([rss]);
  expect(statusbars([{ ...rss, props: { url: "file:///bad", marqueeDuration: 900 } }])[0].props).toMatchObject({
    url: "", marqueeDuration: 150,
  });
  expect(Object.values(statusbarSizes).map(s => s.height)).toEqual([16, 20, 24, 26, 30]);
  expect(marqueeTime(1500, 100)).toBe(50000);
  expect(marqueeTime(900, 5)).toBe(1500);
});

test("list summaries include attachments, polls and nested posts with content warnings intact", () => {
  const files = [{ id: "image", name: "图", type: "image/png", url: "", thumbnailUrl: null, isSensitive: true }];
  const parent = post(123, { files, text: "分支\n说明", replyId: note.id, reply: note, renoteId: "k",
    renote: post(122, { isHidden: true, text: "隐藏正文" }), poll: { choices: [], multiple: false } });
  expect(noteSummary(parent)).toBe("分支 说明 (1 个文件) (投票) RE: 星塔攻略 RN: (隐藏的帖子)");
  expect(noteSummary({ ...parent, deletedAt: parent.createdAt })).toBe("(已删除的帖子)");
  expect(noteSummary({ ...note, cw: "" })).toBe("");
});

test("Web statusbar editor adds a list, manually saves labels, restores the row for this account and deletes it", async () => {
  const app = await open(entry, { ...base(), reducedMotion: true });
  await login(app);
  expect(app.shows("statusbars")).toBe(false);
  await editor(app);
  await app.press("statusbar-add");
  await app.press("statusbar-edit-0");
  await app.press("statusbar-edit-0-type");
  await app.waitFor("statusbar-edit-0-type-userList");
  await app.press("statusbar-edit-0-type-userList");
  await app.waitFor("statusbar-edit-0-list");
  expect(requests(app, "notes/user-list-timeline")).toHaveLength(0);
  await app.press("statusbar-edit-0-list");
  await app.press("statusbar-edit-0-list-friends");
  await app.waitFor("statusbar-0-item-0");
  expect(body(app, "notes/user-list-timeline")).toEqual({ listId: "friends" });
  expect(app.texts().includes("内容预警内的正文")).toBe(false);
  await app.press("statusbar-edit-0-size-verySmall");
  await app.press("statusbar-edit-0-black");
  await app.clear("statusbar-edit-0-name");
  await app.type("statusbar-edit-0-name", "旅途");
  expect(prefs(app)[0].name).toBe("LIST TL");
  await app.press("statusbar-edit-0-name-save");
  await app.waitUntil(() => prefs(app)[0]?.name === "旅途");
  expect(app.layout("statusbar-row-0")!.height).toBe(16);
  expect(prefs(app)[0]).toMatchObject({ name: "旅途", size: "verySmall", black: true, props: { userListId: "friends" } });
  const options = base();
  const reopened = await open(entry, { ...options, reducedMotion: true, storage: app.storage() });
  await login(reopened);
  await reopened.waitFor("statusbar-0-item-0");
  await reopened.press("statusbar-0-item-0");
  await reopened.waitFor("detail");
  expect(body(reopened, "notes/show").noteId).toBe(note.id);
  await editor(reopened);
  await reopened.press("statusbar-edit-0");
  await reopened.press("statusbar-edit-0-remove");
  await reopened.waitUntil(() => !reopened.shows("statusbars") && prefs(reopened).length === 0);
});

test("RSS source changes on manual save, ticker switches persist and only filtered links open", async () => {
  const app = await open(entry, { ...base(), reducedMotion: true });
  await login(app);
  await editor(app);
  await app.press("statusbar-add");
  await app.press("statusbar-edit-0");
  await app.press("statusbar-edit-0-type");
  await app.press("statusbar-edit-0-type-rss");
  await app.waitFor("statusbar-0-item-0");
  expect(app.shows("statusbar-0-item-1")).toBe(false);
  const initial = requests(app, "fetch-rss").length;
  await app.clear("statusbar-edit-0-url");
  await app.type("statusbar-edit-0-url", "https://example.test/news");
  expect(requests(app, "fetch-rss")).toHaveLength(initial);
  await app.press("statusbar-edit-0-url-save");
  await app.waitUntil(() => body(app, "fetch-rss").url === "https://example.test/news");
  await app.press("statusbar-edit-0-reverse");
  await app.press("statusbar-edit-0-shuffle");
  await app.waitUntil(() => prefs(app)[0]?.props.shuffle === false);
  expect(prefs(app)[0].props.marqueeReverse).toBe(true);
  await app.press("statusbar-0-item-0");
  await app.waitUntil(() => app.openedUrls().at(-1) === "https://example.test/article");
});

test("the statusbar uses a five-second floor and pauses background refresh for both RSS and the list", async () => {
  const data = base();
  const rss = selectStatusbar(newStatusbar(), "rss");
  rss.props.refreshIntervalSec = 1;
  const tl = selectStatusbar(newStatusbar(), "userList");
  tl.props.userListId = "friends";
  tl.props.refreshIntervalSec = 1;
  const storage = { ...data.storage, [key]: JSON.stringify({ ui: { statusbars: [rss, tl] } }) };
  const app = await open(entry, { ...data, storage, clock: {} });
  await login(app);
  await app.waitFor("statusbar-0-item-0");
  await app.waitFor("statusbar-1-item-0");
  await app.waitFor("statusbar-1-repeat-0");
  await app.clock!.fastForward(3000);
  expect(requests(app, "fetch-rss")).toHaveLength(1);
  await app.clock!.fastForward(2500);
  await app.clock!.runFor(1100);
  expect(requests(app, "fetch-rss")).toHaveLength(2);
  expect(requests(app, "notes/user-list-timeline")).toHaveLength(2);
  await app.setLifecycle("background");
  await app.clock!.fastForward(60000);
  expect(requests(app, "fetch-rss")).toHaveLength(2);
  expect(requests(app, "notes/user-list-timeline")).toHaveLength(2);
  await app.setLifecycle("active");
  await app.clock!.runFor(250);
  expect(requests(app, "fetch-rss")).toHaveLength(3);
  expect(requests(app, "notes/user-list-timeline")).toHaveLength(3);
});
