// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch } from "../../tests/fixtures";
import { LOCAL } from "./resources";

const entry = "../../App.tsx";
const requests = (app: App, path: string) => app.requests().filter(req => req.url.endsWith("/" + path));
const image = (id: string) => ({
  id, name: id + ".png", type: "image/png", url: LOCAL + "/test.png", thumbnailUrl: null, isSensitive: false,
});
async function signedIn(overrides: Parameters<typeof launch>[0] = {}) {
  const app = await open(entry, { ...launch({ width: 900, height: 640, ...overrides }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  return app;
}
async function compose(app: App) {
  await app.press("nav-compose");
  await app.waitFor("post-text");
}
async function submitted(app: App) {
  await app.waitUntil(() => requests(app, "notes/create").length > 0);
  expect(requests(app, "notes/create")).toHaveLength(1);
  return JSON.parse(requests(app, "notes/create")[0].body!);
}

test("composer UI inserts a table, expands spreadsheet cells and supports a raw paste", async () => {
  const app = await signedIn();
  await compose(app);
  await app.type("post-text", "开头");
  await app.press("post-table");
  await app.waitFor("post-cell-0-0");
  await app.paste("post-cell-0-0", { text: "日期\t计划\t心情\n周一\t露营\t期待" });
  expect(app.value("post-cell-1-2")).toBe("期待");
  await app.press("post-table-del-col-2");
  await app.press("post-table-insert");
  expect(app.value("post-text")).toBe("开头\n$[table 日期|计划\n周一|露营]\n");
  await app.paste("post-text", { text: "A\tB\n一\t二" });
  await app.press("post-paste-table");
  expect(app.value("post-text")).toContain("$[table A|B\n一|二]");
  await app.paste("post-text", { text: "保留\t制表符" });
  await app.press("post-paste-plain");
  expect(app.value("post-text")).toContain("保留\t制表符");
  expect(requests(app, "notes/create")).toHaveLength(0);
});

test("composer UI picks drive images, inserts inline images and renumbers after removal", async () => {
  const app = await signedIn({ routes: { "drive/files": { body: [image("a"), image("b")] } } });
  await compose(app);
  await app.press("post-drive");
  await app.waitFor("post-drive-a");
  await app.press("post-drive-a");
  await app.press("post-drive-b");
  await app.press("post-drive-insert");
  await app.waitFor("remove-a");
  await app.press("post-inline");
  await app.press("post-inline-b");
  expect(app.value("post-text")).toContain("$[img 2]");
  await app.press("remove-a");
  expect(app.value("post-text")).toContain("$[img 1]");
  await app.press("post-send");
  expect((await submitted(app)).fileIds).toEqual(["b"]);
  expect(requests(app, "drive/files/create")).toHaveLength(0);
});

test("composer uploads a pasted local image and keeps its finished attachment on reopen", async () => {
  const app = await signedIn();
  await compose(app);
  await app.paste("post-text", { files: ["assets/app-icon-512-v1.png"] });
  await app.waitFor("remove-image");
  await app.press("post-close");
  await compose(app);
  expect(app.shows("remove-image")).toBe(true);
  expect(requests(app, "drive/files/create")).toHaveLength(1);
  await app.press("post-send");
  expect((await submitted(app)).fileIds).toEqual(["image"]);
});

test("composer UI submits a poll, tags and a local mention with a single shortcut", async () => {
  const app = await signedIn({ routes: {
    "users/search-by-username-and-host": { body: [{ ...author, id: "friend", username: "friend" }] },
  } });
  await compose(app);
  await app.press("post-at");
  await app.type("post-mention-query", "fr");
  await app.waitFor("post-mention-friend");
  await app.press("post-mention-friend");
  await app.press("post-tags");
  await app.type("post-hashtags", "投票 #星塔");
  await app.press("post-poll");
  await app.type("post-poll-choice-0", "晴");
  await app.type("post-poll-choice-1", "雨");
  await app.press("post-poll-multiple");
  await app.press("post-poll-expiry-2");
  await app.press("post-poll-unit-2");
  await app.keyboard.press("Ctrl+Enter");
  const sent = await submitted(app);
  expect(sent).toMatchObject({ text: "@friend #投票 #星塔", poll: { choices: ["晴", "雨"], multiple: true, expiredAfter: 60000 } });
});

test("composer UI searches custom emoji aliases lazily and preserves the reaction fallback", async () => {
  const app = await signedIn({ routes: {
    emojis: { body: { emojis: [{ name: "camp_heart", aliases: ["爱心"], category: "营地", url: LOCAL + "/emoji/test.webp" }] } },
  } });
  expect(requests(app, "emojis")).toHaveLength(0);
  await app.press("react-n80");
  await app.waitFor("reaction-heart");
  await app.press("reaction-heart");
  await app.waitUntil(() => requests(app, "notes/reactions/create").length === 1);
  await compose(app);
  await app.type("post-text", "星空");
  await app.press("post-emoji");
  await app.type("post-emoji-search", "爱心");
  await app.waitFor("post-emoji-custom-camp_heart");
  await app.press("post-emoji-custom-camp_heart");
  expect(app.value("post-text")).toBe("星空:camp_heart:");
  expect(requests(app, "emojis")).toHaveLength(2);
});

test("composer searches and browses Unicode emoji offline without fetching account data", async () => {
  const app = await signedIn();
  await compose(app);
  await app.setNetworkState({ kind: "none" });
  await app.press("post-emoji");
  await app.type("post-emoji-search", "grinning");
  await app.press("post-emoji-unicode-grinning");
  expect(app.value("post-text")).toBe("😀");
  expect(app.shows("post-emoji-picker")).toBe(true);
  await app.press("post-emoji-tab-2");
  await app.press("post-emoji-group-0");
  await app.press("post-emoji-unicode-grimacing");
  expect(app.value("post-text")).toBe("😀😬");
  await app.keyboard.press("Escape");
  expect(requests(app, "emojis")).toHaveLength(0);
  await app.press("post-at");
  await app.type("post-mention-query", "星野");
  await app.press("post-mention-camper");
  expect(app.value("post-text")).toBe("😀😬@traveller ");
  expect(requests(app, "users/search-by-username-and-host")).toHaveLength(0);
});

test("composer preserves hidden warnings and tags without submitting disabled fields", async () => {
  const app = await signedIn();
  await compose(app);
  await app.type("post-text", "游记");
  for (const [toggle, field, value] of [["post-cw", "post-cw-text", "轻微剧透"], ["post-tags", "post-hashtags", "地图"]]) {
    await app.press(toggle);
    await app.type(field, value);
    await app.press(toggle);
    await app.press(toggle);
    expect(app.value(field)).toBe(value);
    await app.press(toggle);
  }
  await app.press("post-send");
  const sent = await submitted(app);
  expect(sent.text).toBe("游记");
  expect(sent.cw ?? null).toBe(null);
});

test("composer UI wraps the selected text in MFM and leaves plain text editable after cancelling a panel", async () => {
  const app = await signedIn();
  await compose(app);
  await app.type("post-text", "星星");
  await app.keyboard.press("Ctrl+A");
  await app.press("post-more");
  await app.press("post-mfm");
  await app.press("post-mfm-spin");
  expect(app.value("post-text")).toBe("$[spin 星星]");
  await app.press("post-table");
  await app.keyboard.press("Escape");
  expect(app.shows("post-text")).toBe(true);
  expect(app.shows("post-cell-0-0")).toBe(false);
  expect(requests(app, "notes/create")).toHaveLength(0);
});

test("composer UI keeps the draft during offline editing and IME composition then sends once", async () => {
  const app = await signedIn();
  await compose(app);
  await app.type("post-text", "未完成");
  await app.compose("post-text", "lvren");
  await app.keyboard.press("Ctrl+Enter");
  await app.keyboard.press("Escape");
  await app.compose("post-text", "");
  expect(requests(app, "notes/create")).toHaveLength(0);
  await app.setNetworkState({ kind: "none" });
  await app.paste("post-text", { text: "草稿" });
  await app.keyboard.press("Ctrl+Enter");
  expect(requests(app, "notes/create")).toHaveLength(0);
  expect(app.value("post-text")).toBe("未完成草稿");
  await app.setNetworkState({ kind: "wifi" });
  await app.keyboard.press("Ctrl+Enter");
  expect((await submitted(app)).text).toBe("未完成草稿");
});

test("composer toolbar exposes nine labelled actions in visual and keyboard order", async () => {
  const app = await signedIn();
  app.onPick(() => null);
  await compose(app);
  const buttons = [
    ["post-attach", "添加图片"], ["post-drive", "从网盘选择图片"], ["post-poll", "投票"],
    ["post-cw", "内容提示"], ["post-tags", "话题标签"], ["post-at", "提及"],
    ["post-inline", "在正文中插入图片"], ["post-table", "插入表格"], ["post-emoji", "表情符号"],
  ];
  expect(app.accessibility("post-toolbar")).toMatchObject({ role: "toolbar", name: "发帖工具栏" });
  let previous = -1;
  for (const [id, name] of buttons) {
    expect(app.accessibility(id)).toMatchObject({ role: "button", name });
    const current = app.layout(id)!;
    expect(current.x).toBeGreaterThan(previous);
    previous = current.x;
  }
  await app.type("post-text", "键盘");
  await app.keyboard.press("Tab");
  await app.keyboard.press("Enter");
  expect(app.picks().length).toBe(1);
  await app.keyboard.press("Tab");
  await app.keyboard.press("Enter");
  await app.waitFor("post-drive-insert");
  await app.keyboard.press("Escape");
  expect(app.shows("post-drive-insert")).toBe(false);
  expect(app.value("post-text")).toBe("键盘");
});

test("composer wraps Tab and Shift+Tab between its header and last tool", async () => {
  const app = await signedIn();
  await compose(app);
  await app.keyboard.press("a");
  expect(app.value("post-text")).toBe("a");
  for (let i = 0; i < 10; i++) await app.keyboard.press("Tab");
  await app.keyboard.press("Shift+Tab");
  await app.keyboard.press("Enter");
  expect(app.shows("post-emoji-heart")).toBe(true);
  await app.keyboard.press("Escape");
  await app.keyboard.press("Tab");
  await app.keyboard.press("Enter");
  expect(app.shows("post-text")).toBe(false);
  expect(requests(app, "notes/create")).toHaveLength(0);
});

test("composer table keeps focus inside the dialog and protects IME composition", async () => {
  const app = await signedIn();
  await compose(app);
  await app.type("post-text", "键盘");
  await app.press("post-table");
  await app.compose("post-cell-0-0", "xing");
  await app.keyboard.press("Escape");
  await app.keyboard.press("Ctrl+Enter");
  expect(app.shows("post-cell-0-0")).toBe(true);
  expect(requests(app, "notes/create")).toHaveLength(0);
  await app.compose("post-cell-0-0", "");
  await app.type("post-cell-1-1", "末格");
  await app.keyboard.press("Tab");
  await app.keyboard.press("Tab");
  await app.keyboard.press("Enter");
  expect(app.shows("post-cell-1-1")).toBe(false);
  expect(app.value("post-text")).toBe("键盘");
});

test("composer menus dismiss before the editor and an offline reaction retains the quick heart", async () => {
  const app = await signedIn({ routes: { emojis: { status: 503, body: {} } } });
  await app.press("react-n80");
  await app.waitFor("reaction-heart");
  await app.waitFor("营地表情暂时不可用");
  await app.keyboard.press("Escape");
  await compose(app);
  await app.type("post-text", "正在选择");
  for (const [trigger, option] of [
    ["post-more", "post-mfm"], ["post-visibility", "visibility-public"],
    ["post-inline", "请先添加附件，再插入到正文中"], ["post-emoji", "post-emoji-heart"],
  ]) {
    await app.press(trigger);
    await app.waitFor(option);
    await app.keyboard.press("Ctrl+Enter");
    expect(requests(app, "notes/create")).toHaveLength(0);
    await app.keyboard.press("Escape");
    expect(app.shows(option)).toBe(false);
    expect(app.shows("post-text")).toBe(true);
  }
  await app.keyboard.press("Escape");
  await app.waitUntil(() => !app.shows("post-text"));
});

test("composer drag resizes the editor and pressing the grip returns to its content height", async () => {
  const app = await signedIn();
  await compose(app);
  const start = app.layout("post-text")!.height;
  await app.drag("post-resize", { x: 0, y: 45 });
  expect(app.layout("post-text")!.height).toBeGreaterThan(start);
  await app.press("post-resize");
  expect(app.layout("post-text")!.height).toBe(start);
});
