// SPDX-License-Identifier: Apache-2.0
import { expect, open, test, type App } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { changeLayout, columnsByStack } from "../app/deck";
import type { DeckColumn, InterfaceSettings } from "../app/interface";
import { lookupTarget } from "./NavMenu";

const entry = "../../App.tsx";
async function login(app: App) {
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
}
function prefs(app: App) {
  const key = JSON.stringify(["phoenix", "http://localhost:3000", "desktop", author.id]);
  return JSON.parse(app.storage()[key] ?? "{}").ui as InterfaceSettings | undefined;
}
test("Deck adds a live source and a notification column, keeps the choice and restores the ordinary shell", async () => {
  const app = await open(entry, launch({ routes: {
    "notes/timeline": { body: [post(94)] },
    "i/notifications": { body: [{ id: "hello", type: "mention", note: post(96), createdAt: post(96).createdAt }] },
  } }));
  await login(app);
  await app.press("nav-ui");
  await app.press("ui-deck");
  await app.waitFor("deck-add");
  await app.press("deck-add");
  await app.press("deck-add-tl");
  await app.waitFor("deck-target-home");
  await app.press("deck-target-home");
  await app.waitUntil(() => prefs(app)?.columns[0]?.target === "home");
  const column = prefs(app)!.columns[0];
  await app.waitFor("deck-" + column.id + "-note-n94");
  await app.press("deck-add");
  await app.press("deck-add-notifications");
  await app.waitFor("inbox-hello-note-n96");
  await app.waitUntil(() => prefs(app)?.columns.length === 2);
  const other = prefs(app)!.columns[1];
  await app.press("deck-menu-" + other.id);
  await app.press("deck-stack-" + other.id);
  await app.waitUntil(() => prefs(app)?.columns[1]?.group === column.id);
  await app.press("nav-ui");
  await app.press("ui-default");
  await app.waitFor("note-n80");
  expect(app.shows("deck")).toBe(false);
  await app.press("nav-ui");
  await app.press("ui-deck");
  await app.waitFor("deck-" + column.id + "-note-n94");
  expect(app.shows("inbox-hello-note-n96")).toBe(true);
});

test("moving or popping a stacked column never leaves a stale group after deleting the first member", () => {
  const rows: DeckColumn[] = ["a", "b", "c"].map(id => ({ id, type: "tl", width: 330 }));
  const both = changeLayout(changeLayout(rows, "b", "stack"), "c", "stack");
  expect(columnsByStack(both)).toHaveLength(1);
  const removed = changeLayout(both, "a", "remove");
  expect(removed.map(row => row.group)).toEqual(["b", "b"]);
  const moved = changeLayout(removed, "b", "down");
  expect(moved.map(row => row.id)).toEqual(["c", "b"]);
  expect(columnsByStack(changeLayout(moved, "b", "pop"))).toHaveLength(2);
});

test("Web navbar saves drag ordering, adds a QR reader and leaves profile display native", async () => {
  const app = await open(entry, launch({ width: 1440, height: 1400 }));
  await login(app);
  await app.press("nav-settings");
  await app.press("settings-preferences");
  await app.press("settings-navbar");
  await app.waitFor("navbar-drag-clips");
  await app.drag("navbar-drag-clips", { y: -43 });
  await app.press("navbar-add");
  await app.press("navbar-add-qr");
  await app.press("navbar-save");
  await app.waitUntil(() => prefs(app)?.menu.includes("qr") === true);
  expect(prefs(app)?.menu[0]).toBe("clips");
  await app.waitUntil(() => !app.shows("waiting-dialog"));
  await app.press("nav-qr");
  await app.waitFor("qr-code");
  expect(app.shows("web-page")).toBe(false);
  expect(app.layout("qr-code")!.height).toBe(230);
  await app.press("qr-read");
  await app.waitFor("web-page");
  await app.press("back");
  await app.waitFor("profile-qr");
});

test("manual theme change respects the site's device sync confirmation and switch settings are per account", async () => {
  const app = await open(entry, launch({ width: 1440, height: 1400 }));
  await login(app);
  await app.press("nav-settings");
  await app.press("settings-theme");
  await app.press("theme-toggle");
  await app.press("manual-theme-cancel");
  expect(prefs(app)?.scheme ?? "system").toBe("system");
  await app.press("theme-toggle");
  await app.press("manual-theme-confirm");
  await app.waitUntil(() => prefs(app)?.scheme === "dark");
  await app.press("theme-auto");
  await app.waitUntil(() => prefs(app)?.scheme === "system");
  await app.press("back");
  await app.press("settings-preferences");
  await app.press("prefs-accessibility");
  await app.press("preferences-animatedMfm");
  await app.waitUntil(() => prefs(app)?.animatedMfm === false);
  expect(prefs(app)?.animation).toBe(true);
});

test("narrow Web settings search moves between results and opens a single pane", async () => {
  const app = await open(entry, { ...launch({ width: 670, height: 880 }), reducedMotion: true });
  await login(app);
  await app.press("nav-settings");
  await app.waitFor("settings-search");
  await app.type("settings-search", "栏");
  await app.waitFor("settings-navbar");
  await app.keyboard.press("ArrowDown");
  await app.keyboard.press("ArrowDown");
  await app.keyboard.press("Enter");
  await app.waitFor("statusbar-add");
  expect(app.shows("settings-search")).toBe(false);
  await app.press("back");
  await app.waitFor("settings-search");
});

test("sensitive media asks before revealing only when enabled through the Web preferences", async () => {
  const files = [{ id: "pic", name: "camp.png", url: "http://localhost:3000/pic.png", thumbnailUrl: null,
    type: "image/png", isSensitive: true }];
  const app = await open(entry, { ...launch({ width: 1024, height: 1080, routes: {
    "notes/local-timeline": { body: [post(80, { files })] },
  } }), reducedMotion: true });
  await login(app);
  await app.press("media-pic");
  await app.waitFor("hide-pic");
  expect(app.shows("reveal-sensitive-dialog")).toBe(false);
  await app.press("hide-pic");
  await app.press("nav-settings");
  await app.press("settings-preferences");
  await app.press("prefs-general");
  await app.press("preferences-confirmWhenRevealingSensitiveMedia");
  await app.waitUntil(() => prefs(app)?.confirmWhenRevealingSensitiveMedia === true);
  await app.press("nav-timeline");
  await app.waitFor("media-pic");
  await app.press("media-pic");
  await app.press("reveal-sensitive-cancel");
  expect(app.accessibility("media-pic")?.label).toBe("显示敏感内容");
  await app.press("media-pic");
  await app.press("reveal-sensitive-confirm");
  await app.waitFor("hide-pic");
});

test("canceling a requested reaction confirmation leaves the post untouched", async () => {
  const app = await open(entry, { ...launch({ width: 1024, height: 1040,
    routes: { emojis: { body: { emojis: [] } } },
  }), reducedMotion: true });
  await login(app);
  await app.press("nav-settings");
  await app.press("settings-preferences");
  await app.press("prefs-timeline");
  await app.press("preferences-confirmOnReact");
  await app.press("nav-timeline");
  await app.waitFor("react-n80");
  const reactions = () => app.requests().filter(req => req.url.endsWith("/notes/reactions/create"));
  await app.press("react-n80");
  await app.press("reaction-0");
  await app.press("confirm-reaction-cancel");
  expect(reactions()).toHaveLength(0);
  await app.press("react-n80");
  await app.press("reaction-0");
  await app.press("confirm-reaction-confirm");
  await app.waitUntil(() => reactions().length === 1);
});

test("native lookup goes to local profiles and hashtag routes and keeps federation disabled", () => {
  expect(lookupTarget("  @camp_mio  ")).toBe("/@camp_mio");
  expect(lookupTarget("#旅人")).toBe("/tags/" + encodeURIComponent("旅人"));
  expect(lookupTarget("https://example.com/")).toBeUndefined();
  expect(lookupTarget("@a b")).toBeUndefined();
});
