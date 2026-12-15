// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { launch, newNotesLayout, noticeLayout, post } from "./tests/fixtures";

const entry = "./App.tsx";
const requests = (app: App, endpoint: string) => app.requests().filter(req => req.url.endsWith("/" + endpoint));
async function login(app: App) {
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("nav-compose");
  await app.waitFor("note-n80");
}

test("headless supported shell displays a guest feed and cancels browser login", async () => {
  const app = await open(entry, launch({ routes: { "client-auth/check": { body: { status: "pending" } } } }));
  await app.waitFor("看看时间线");
  await app.press("login");
  await app.waitFor("login-reopen");
  await app.press("login-reopen");
  await app.press("login-cancel");
  await app.waitFor("login");
  expect(app.openedUrls()).toEqual(["http://localhost:3000/client-auth/demo", "http://localhost:3000/client-auth/demo"]);
  expect(JSON.stringify(app.storage())).not.toContain("once");
});

test("headless incompatible shell stops before login or subscription", async () => {
  const app = await open(entry, launch({ manifest: { status: 426, body: {} } }));
  await app.waitFor("此版本暂时无法连接营地，请更新桌面客户端。");
  expect(app.shows("login")).toBe(false);
  expect(requests(app, "client-auth/start")).toHaveLength(0);
});

test("headless reads a detail, changes feeds and explicitly marks notifications read", async () => {
  const app = await open(entry, launch());
  await login(app);
  await app.press("note-n80");
  await app.waitFor("明天出发！");
  await app.press("back");
  await app.press("nav-home");
  await app.waitFor("note-n80");
  expect(requests(app, "notes/timeline").length).toBe(1);
  await app.press("nav-notifications");
  await app.waitFor("mark-read");
  expect(requests(app, "notifications/mark-all-as-read").length).toBe(0);
  await app.press("mark-read");
  expect(requests(app, "notifications/mark-all-as-read").length).toBe(1);
  await app.waitFor("waiting-dialog");
  await app.waitUntil(() => !app.shows("waiting-dialog"));
  await app.press("nav-settings");
  await app.press("logout");
  await app.waitFor("login");
  expect(requests(app, "i/revoke-client-session").length).toBe(1);
  expect(JSON.stringify(app.storage())).not.toContain("test-device");
});

test("emoji muting is confirmed, restored across restarts and reversible without posting a reaction", async () => {
  const row = post(80, { text: "营火 :camp: 🌙" });
  const options = launch({ routes: { "notes/local-timeline": { body: [row] } } });
  const key = JSON.stringify(["phoenix", "http://localhost:3000", "desktop", row.user.id]);
  const stored = (app: App) => JSON.parse(app.storage()[key] || "{}").mutingEmojis ?? [];
  const app = await open(entry, options);
  await login(app);
  await app.press("id:mfm-emoji-:camp:");
  await app.press("mfm-emoji-mute");
  await app.waitFor("隐藏:camp:");
  await app.press("emoji-mute-cancel");
  expect(stored(app)).toEqual([]);
  for (const code of [":camp:", "🌙"]) {
    await app.press("id:mfm-emoji-" + code);
    await app.press("mfm-emoji-mute");
    await app.press("emoji-mute-confirm");
    await app.waitUntil(() => stored(app).includes(code));
  }
  expect(stored(app)).toEqual([":camp:", "🌙"]);
  const restored = await open(entry, { ...options, storage: app.storage() });
  await login(restored);
  for (const code of [":camp:", "🌙"]) {
    await restored.press("id:mfm-emoji-" + code);
    await restored.press("mfm-emoji-unmute");
    await restored.waitFor("取消对" + code + "的隐藏");
    await restored.press("emoji-mute-confirm");
    await restored.waitUntil(() => !stored(restored).includes(code));
  }
  expect(stored(restored)).toEqual([]);
  expect(requests(app, "notes/reactions/create")).toHaveLength(0);
  expect(requests(restored, "notes/reactions/create")).toHaveLength(0);
});

test("widgets can be reordered by drag or keyboard controls, removed and restored on a narrow window", async () => {
  const options = launch();
  const key = JSON.stringify(["phoenix", "http://localhost:3000", "desktop", "camper"]);
  const order = (app: App) => JSON.parse(app.storage()[key] || "{}").widgets?.join(",");
  const app = await open(entry, options);
  await login(app);
  if (app.shows("dismiss")) await app.press("dismiss");
  await app.press("widget-edit");
  await app.waitFor("widget-up-notifications");
  await app.press("widget-up-notifications");
  await app.waitUntil(() => order(app) === "notifications,calendar,trends");
  await app.drag("widget-drag-notifications", { y: 140 });
  await app.waitUntil(() => order(app) === "calendar,notifications,trends");
  await app.press("widget-remove-calendar");
  await app.waitFor("widget-add-calendar");
  await app.press("widget-add-calendar");
  await app.waitFor("widget-calendar");
  await app.press("widget-remove-notifications");
  await app.waitUntil(() => order(app) === "calendar,trends");
  await app.press("widget-finish");
  expect(app.shows("widget-notifications")).toBe(false);
  await app.press("nav-notifications");
  await app.waitFor("mark-read");

  const narrow = await open(entry, { ...options, width: 900, height: 640, storage: app.storage() });
  await login(narrow);
  if (narrow.shows("dismiss")) await narrow.press("dismiss");
  await narrow.press("nav-widgets");
  await narrow.waitFor("widget-calendar");
  expect(narrow.shows("widget-notifications")).toBe(false);
  await narrow.press("widget-edit");
  await narrow.press("widget-add-notifications");
  await narrow.waitFor("widget-notifications");
  await narrow.waitUntil(() => order(narrow) === "notifications,calendar,trends");
  await narrow.press("widgets-close");
  await narrow.waitFor("nav-widgets");
});

test("trend charts follow the open widget, refresh in place and stop in the background", async () => {
  const tags = [
    { tag: "营地", usersCount: 22, chart: [1, 4, 3, 0] },
    { tag: "星空", usersCount: 7, chart: [0] },
  ];
  let fetches = 0;
  const app = await open(entry, { ...launch({ width: 900, height: 640, routes: {
    "hashtags/trend": () => ({ body: ++fetches === 1 ? tags : tags.slice().reverse() }),
  } }), clock: {} });
  await login(app);
  expect(fetches).toBe(0);
  await app.press("nav-widgets");
  await app.waitFor("widget-trends");
  await app.clock!.runFor(300);
  expect(fetches).toBe(1);
  const order = () => app.texts().filter(label => label === "#星空" || label === "#营地").join(",");
  expect(order()).toBe("#营地,#星空");
  await app.clock!.fastForward(60000);
  await app.clock!.runFor(1100);
  expect(fetches).toBe(2);
  expect(order()).toBe("#星空,#营地");
  await app.setLifecycle("background");
  await app.clock!.fastForward(120000);
  expect(fetches).toBe(2);
  await app.setLifecycle("active");
  await app.clock!.runFor(250);
  expect(fetches).toBe(3);
  await app.press("widgets-close");
  await app.clock!.fastForward(120000);
  expect(fetches).toBe(3);
});

test("settings can add and restore a muted emoji once its original post has left the window", async () => {
  const key = JSON.stringify(["phoenix", "http://localhost:3000", "desktop", "camper"]);
  const app = await open(entry, launch({ routes: { emojis: { body: { emojis: [] } } } }));
  await login(app);
  await app.press("nav-settings");
  await app.press("settings-mute-block");
  await app.waitFor("muted-emojis");
  await app.press("muted-emojis");
  await app.press("mute-add");
  await app.press("reaction-heart");
  await app.waitFor("隐藏❤");
  await app.press("emoji-mute-confirm");
  await app.waitFor("unmute-❤");
  await app.press("unmute-❤");
  await app.waitFor("取消对❤的隐藏");
  await app.press("emoji-mute-confirm");
  await app.waitUntil(() => !app.shows("muted-emoji-list"));
  expect(JSON.parse(app.storage()[key]).mutingEmojis).toEqual([]);
  expect(requests(app, "notes/reactions/create")).toHaveLength(0);
});

test("a reply in the notification widget shares actions with the feed without stealing its controls", async () => {
  const note = post(80, { reactionAcceptance: "likeOnly" });
  const app = await open(entry, launch({ routes: {
    "notes/local-timeline": { body: [note] },
    "i/notifications": { body: [{ id: "r", type: "reply", note, createdAt: note.createdAt }] },
  } }));
  await login(app);
  await app.waitFor("widget-r-note-n80");
  expect(app.layout("widget-r-note-n80")!.width < app.layout("note-n80")!.width).toBe(true);
  await app.press("widget-r-react-n80");
  expect(JSON.parse(requests(app, "notes/reactions/create")[0].body!)).toMatchObject({ noteId: "n80" });
  await app.press("react-n80");
  expect(JSON.parse(requests(app, "notes/reactions/delete")[0].body!)).toMatchObject({ noteId: "n80" });
  await app.press("widget-r-reply-n80");
  await app.waitFor("post-text");
  await app.type("post-text", "一起出发");
  await app.press("post-send");
  expect(JSON.parse(requests(app, "notes/create")[0].body!)).toMatchObject({ replyId: "n80", text: "一起出发" });
  expect(requests(app, "notifications/mark-all-as-read")).toHaveLength(0);
});

test("the renote menu sends only the selected action and preserves the original audience on quotes", async () => {
  const original = post(80, { visibility: "home", localOnly: true });
  const app = await open(entry, { ...launch({ routes: { "notes/local-timeline": { body: [original] } } }), reducedMotion: true });
  await login(app);
  await app.press("renote-n80");
  await app.waitFor("quote-n80");
  expect(requests(app, "notes/create")).toHaveLength(0);
  await app.press("quote-n80");
  await app.waitFor("post-text");
  expect(requests(app, "notes/create")).toHaveLength(0);
  await app.type("post-text", "我也想去！");
  await app.press("post-send");
  await app.waitUntil(() => requests(app, "notes/create").length === 1);
  expect(JSON.parse(requests(app, "notes/create")[0].body!)).toEqual({
    renoteId: "n80", text: "我也想去！", visibility: "home", localOnly: true,
  });
});

test("renoting without a comment uses the explicit first menu action", async () => {
  const app = await open(entry, { ...launch({ routes: {
    "notes/create": { body: { createdNote: post(82, { renoteId: "n80", renote: post(80), text: null }) } },
  } }), reducedMotion: true });
  await login(app);
  await app.press("renote-n80");
  await app.waitFor("renote-send-n80");
  await app.press("renote-send-n80");
  await app.waitFor("note-n82");
  expect(requests(app, "notes/create")).toHaveLength(1);
  expect(JSON.parse(requests(app, "notes/create")[0].body!)).toEqual({ renoteId: "n80", visibility: "public" });
});

test("the note menu reads state on demand, retries a failed read and toggles favorites and thread alerts", async () => {
  let reads = 0;
  const app = await open(entry, { ...launch({ routes: {
    "notes/state": () => ++reads === 1 ? { status: 503, body: {} } :
      { body: { isFavorited: reads === 3, isMutedThread: reads === 5 } },
    "notes/favorites/create": { status: 204 }, "notes/favorites/delete": { status: 204 },
    "notes/thread-muting/create": { status: 204 }, "notes/thread-muting/delete": { status: 204 },
  } }), reducedMotion: true });
  await login(app);
  expect(requests(app, "notes/state")).toHaveLength(0);
  for (const [i, endpoint] of ["favorites/create", "favorites/delete", "thread-muting/create", "thread-muting/delete"].entries()) {
    await app.press("note-menu-n80");
    if (i === 0) {
      await app.waitFor("state-retry-n80");
      await app.press("state-retry-n80");
    }
    await app.waitUntil(() => reads === i + 2);
    const action = (i < 2 ? "favorite-" : "mute-thread-") + "n80";
    await app.waitFor(action);
    await app.press(action);
    await app.waitUntil(() => !app.shows(action));
    await app.waitFor("waiting-dialog");
    await app.press("waiting-backdrop", { position: { x: 40, y: 60 } });
    await app.waitUntil(() => !app.shows("waiting-dialog"));
    expect(app.shows("notice-message")).toBe(false);
    const calls = requests(app, "notes/" + endpoint);
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0].body!)).toEqual({ noteId: "n80" });
    expect(app.shows("detail")).toBe(false);
  }
});

test("inbox cards preserve content warnings and do not expand reaction alerts into posts", async () => {
  const alerts = ["mention", "quote", "reaction"].map((type, index) => {
    const note = post(100 - index, { cw: "剧情", text: "这是隐藏的正文" + index });
    return { id: "r" + index, type, note, createdAt: note.createdAt, user: note.user };
  });
  const app = await open(entry, launch({ width: 900, height: 640, routes: { "i/notifications": { body: alerts } } }));
  await login(app);
  await app.press("nav-notifications");
  await app.waitFor("inbox-r0-cw-n100");
  await app.waitFor("inbox-r1-cw-n99");
  expect(app.shows("inbox-r2-note-n98")).toBe(false);
  expect(app.shows("这是隐藏的正文0")).toBe(false);
  await app.press("inbox-r0-cw-n100");
  await app.waitFor("这是隐藏的正文0");
  expect(app.shows("这是隐藏的正文1")).toBe(false);
  await app.press("inbox-r1-note-n99");
  await app.waitFor("明天出发！");
  expect(JSON.parse(requests(app, "notes/show")[0].body!)).toMatchObject({ noteId: "n99" });
});

test("headless IME preedit keeps the draft intact, return inserts a line and Ctrl+Enter sends once", async () => {
  const app = await open(entry, launch());
  await login(app);
  await app.press("nav-compose");
  await app.waitFor("post-text");
  await app.compose("post-text", "lvren");
  expect(app.value("post-text")).toBe("");
  await app.compose("post-text", "");
  await app.type("post-text", "旅人营地");
  await app.keyboard.press("Enter");
  await app.paste("post-text", { text: "你好，魔王大人！" });
  expect(requests(app, "notes/create").length).toBe(0);
  await app.keyboard.press("Ctrl+Enter");
  await app.waitUntil(() => requests(app, "notes/create").length > 0);
  const sent = requests(app, "notes/create");
  expect(sent.length).toBe(1);
  expect(JSON.parse(sent[0].body!)).toMatchObject({ text: "旅人营地\n你好，魔王大人！" });
});

test("a freshly posted note reads just now between shared clock ticks", async () => {
  const now = Date.UTC(2026, 11, 14, 14);
  const created = new Date(now + 5000).toISOString();
  const app = await open(entry, {
    ...launch({ routes: {
      "notes/create": { body: { createdNote: post(81, { text: "夜空", createdAt: created }) } },
    } }),
    clock: { time: now },
  });
  await login(app);
  await app.press("nav-compose");
  await app.type("post-text", "夜空");
  app.clock!.setSystemTime(now + 5000);
  await app.press("post-send");
  await app.waitFor("note-n81");
  expect(app.texts()).toContain("刚刚");
  expect(app.texts().some(text => /^\d+秒后$/.test(text))).toBe(false);
});

test("headless a cancelled picker leaves the post editable", async () => {
  const app = await open(entry, launch({ width: 900, height: 640, scheme: "dark" }));
  await login(app);
  app.onPick(() => null);
  await app.press("nav-compose");
  await app.waitFor("post-text");
  await app.type("post-text", "雨后");
  await app.press("post-attach");
  expect(app.value("post-text")).toBe("雨后");
  expect(app.picks().length).toBe(1);
  expect(requests(app, "drive/files/create").length).toBe(0);
});

test("favorites use the Web icon dialog without any success text", async () => {
  const app = await open(entry, { ...launch({ routes: {
    "notes/state": { body: { isFavorited: false, isMutedThread: false } },
    "notes/favorites/create": { status: 204 },
  } }), clock: {}, reducedMotion: true });
  await login(app);
  await app.press("note-menu-n80");
  await app.waitUntil(() => app.enabled("favorite-n80"));
  await app.press("favorite-n80");
  await app.waitFor("waiting-dialog");
  await app.waitUntil(() => !app.shows("waiting-spinner"));
  for (const [width, height] of [[1440, 900], [900, 640]]) {
    await app.setViewport(width, height);
    const rect = app.layout("waiting-dialog")!;
    expect(rect.width).toBe(96);
    expect(rect.height).toBe(96);
    expect(Math.abs(rect.x + 48 - width / 2) < 1).toBe(true);
    expect(Math.abs(rect.y + 48 - height / 2) < 1).toBe(true);
    expect(app.shows("notice-message")).toBe(false);
  }
  await app.clock!.fastForward(990);
  expect(app.shows("waiting-dialog")).toBe(true);
  await app.clock!.fastForward(20);
  expect(app.shows("waiting-dialog")).toBe(false);
  expect(requests(app, "notes/favorites/create")).toHaveLength(1);
});

test("the desktop connection bar follows the network, not streaming reconnects", async () => {
  const app = await open(entry, { ...launch(), clock: {}, reducedMotion: true });
  await login(app);
  await app.clock!.fastForward(6000);
  expect(app.shows("desktop-status")).toBe(false);
  await app.setNetworkState({ kind: "none" });
  await app.waitFor("连接已断开，正在尝试重连。");
  await app.waitFor("reconnect");
  expect(app.shows("notice-message")).toBe(false);
  await app.clock!.fastForward(8000);
  const rect = app.layout("desktop-status")!;
  expect(Math.abs(rect.x + rect.width / 2 - 720) < 1).toBe(true);
  expect(Math.abs(rect.y + rect.height - 884) < 1).toBe(true);
  await app.setNetworkState({ kind: "wifi" });
  await app.waitUntil(() => !app.shows("desktop-status"));
  expect(app.shows("notice-message")).toBe(false);
});

test("Web renote toast stays centered and does not block the card underneath", async () => {
  const app = await open(entry, { ...launch({ routes: {
    "notes/create": { body: { createdNote: post(82, { renoteId: "n80", renote: post(80), text: null }) } },
  } }), clock: {}, reducedMotion: true });
  await login(app);
  await app.press("renote-n80");
  await app.waitFor("renote-send-n80");
  await app.press("renote-send-n80");
  await app.waitFor("已转发。");
  for (const [width, height] of [[1440, 900], [900, 640]]) {
    await app.setViewport(width, height);
    noticeLayout(app, "notice-message", width);
  }
  await app.press("note-n82", { position: { x: 346, y: 15 } });
  await app.waitFor("detail");
  await app.clock!.fastForward(4400);
  expect(app.shows("notice-message")).toBe(false);
});

test("a lost receipt resolves in place with one create, no extra controls or success overlay", async () => {
  let text = "";
  const app = await open(entry, { ...launch({ routes: {
    "notes/create": req => { text = JSON.parse(req.body!).text; return { status: 503, body: {} }; },
    "users/notes": () => ({ body: [post(83, { text, createdAt: new Date().toISOString() })] }),
  } }), reducedMotion: true });
  await login(app);
  await app.press("nav-compose");
  await app.type("post-text", "星空与山间");
  await app.press("post-send");
  await app.waitFor("note-n83");
  expect(requests(app, "notes/create")).toHaveLength(1);
  expect(requests(app, "users/notes")).toHaveLength(1);
  for (const id of ["notice-message", "notice-error", "desktop-status", "waiting-dialog", "post-dialog"]) {
    expect(app.shows(id)).toBe(false);
  }
  await app.press("nav-compose");
  expect(app.value("post-text")).toBe("");
});

test("the top of the timeline follows incoming notes without showing a prompt", async () => {
  const app = await open(entry, {
    ...launch({ routes: {
      "notes/local-timeline": req => ({ body: JSON.parse(req.body || "{}").sinceId
        ? [post(81)] : Array.from({ length: 12 }, (_, i) => post(80 - i)) }),
    } }), reducedMotion: true,
  });
  await login(app);
  const top = app.layout("note-n80")!.y;
  await app.setLifecycle("background");
  await app.setLifecycle("active");
  await app.waitFor("note-n81");
  await app.waitUntil(() => Math.abs(app.layout("note-n81")!.y - top) < 1);
  expect(app.shows("new-notes")).toBe(false);
});

test("new notes stay centered on the timeline through resize and a catch-up burst", async () => {
  const app = await open(entry, {
    ...launch({ routes: {
      "notes/local-timeline": req => ({ body: JSON.parse(req.body || "{}").sinceId
        ? Array.from({ length: 36 }, (_, i) => post(116 - i))
        : Array.from({ length: 12 }, (_, i) => post(80 - i)) }),
    } }), reducedMotion: true, clock: {},
  });
  await login(app);
  await app.scroll("timeline", 32);
  await app.clock!.fastForward(500);
  await app.setLifecycle("background");
  await app.setLifecycle("active");
  await app.waitFor("new-notes");
  expect(app.shows("新帖子")).toBe(true);
  for (const [width, height] of [[1440, 900], [900, 640], [1280, 800]]) {
    await app.setViewport(width, height);
    newNotesLayout(app);
    expect(app.shows("note-n116")).toBe(false);
  }
  // The full-width positioning view must not intercept clicks around the pill.
  for (const x of [18, app.layout("note-n80")!.width - 18]) {
    await app.press("note-n80", { position: { x, y: 50 } });
    await app.waitFor("detail");
    await app.press("back");
    await app.waitFor("new-notes");
  }
  await app.press("new-notes");
  await app.waitFor("note-n116");
  await app.waitUntil(() => Math.abs(app.layout("note-n116")!.y - app.layout("timeline")!.y - 24) < 1);
  expect(app.shows("new-notes")).toBe(false);
});
