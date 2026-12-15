// SPDX-License-Identifier: Apache-2.0
// In a staged Windows copy, use the NSH account fixture and a real WebView2
// navigation to the loopback fixture. No live user, auth or game data.
import { expect, open, test } from "nsh/test";
import { author, launch } from "../tests/fixtures";

test("profile embed preview and registry editor in a native window", async () => {
  const app = await open("../App.tsx", launch({ width: 1440, height: 900, platform: "windows", routes: {
    "users/show": { body: author }, "users/notes": { body: [] },
    "i/registry/scopes-with-domain": { body: [{ domain: null, scopes: [["client", "examples"]] }] },
    "i/registry/keys-with-type": { body: { stars: "number" } },
    "i/registry/get-detail": { body: { updatedAt: "2026-12-12T01:02:03Z", value: 372 } },
  } }));
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("profile-n80");
  await app.press("profile-n80");
  await app.waitFor("profile-menu");
  await app.press("profile-menu");
  await app.waitFor("profile-embed");
  await app.press("profile-embed");
  await app.waitFor("profile-embed-posts");
  await app.press("profile-embed-posts");
  await app.waitFor("embed-height");
  await app.wait(600);
  await app.waitUntil(() => app.accessibility("embed-generate")?.disabled === false, { timeout: 15000 });
  if (app.shows("embed-preview")) {
    const viewport = app.layout("embed-preview")!;
    expect(viewport.width > 300 && viewport.x + viewport.width <= app.layout("embed-height")!.x).toBe(true);
    await app.screenshot("profile-preview.png");
  }
  await app.press("embed-generate");
  await app.waitFor("embed-copy");
  expect(app.shows("embed-preview")).toBe(false);
  await app.press("post-panel-cancel");
  await app.press("nav-settings");
  await app.waitFor("settings-other");
  await app.press("settings-other");
  await app.waitFor("settings-registry");
  await app.press("settings-registry");
  await app.waitFor("registry-scope-0-0");
  await app.press("registry-scope-0-0");
  await app.waitFor("registry-key-0");
  await app.press("registry-key-0");
  await app.waitFor("registry-editor");
  await app.press("registry-editor-label");
  await app.keyboard.press("End");
  await app.keyboard.press("Backspace");
  await app.wait(300);
  await app.screenshot("registry.png");
  await app.press("registry-save");
  await app.waitFor("registry-save-dialog");
  await app.press("registry-cancel");
  expect(app.requests().some(req => req.url.endsWith("/i/registry/set"))).toBe(false);
});

test("settings, games, QR, Deck and text input through the native window", async () => {
  const app = await open("../App.tsx", launch({ width: 1440, height: 900, platform: "windows",
    routes: { emojis: { body: { emojis: [] } } },
  }));
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("nav-settings");
  await app.press("nav-settings");
  await app.press("settings-theme");
  await app.waitFor("theme-folder");
  const search = app.layout("settings-search")!;
  const theme = app.layout("interface-settings")!;
  expect(search.y >= 50 && search.x + search.width < theme.x && theme.width > 300).toBe(true);
  await app.wait(400);
  await app.screenshot("settings-theme.png");
  await app.type("settings-search", "栏");
  await app.keyboard.press("ArrowDown");
  await app.keyboard.press("ArrowDown");
  await app.keyboard.press("Enter");
  await app.waitFor("statusbar-add");
  await app.press("nav-timeline");
  await app.waitFor("nav-more");
  await app.press("nav-more");
  await app.press("nav-games");
  await app.waitFor("game-bubble-game");
  expect(app.layout("games")!.y >= 50).toBe(true);
  await app.wait(650);
  await app.screenshot("games.png");
  await app.press("game-reversi");
  const opened = () => app.openedUrls().some(url => url.endsWith("/reversi"));
  await app.waitUntil(() => app.shows("web-page") || opened(), { timeout: 15000 });
  if (app.shows("web-page")) {
    const bounds = app.layout("web-page")!;
    expect(bounds.width > 300 && bounds.height > 300 && bounds.y >= 50).toBe(true);
    await app.waitFor("web-loaded", { timeout: 15000 });
    await app.press("back");
    await app.waitFor("game-reversi");
    expect(app.shows("web-page")).toBe(false);
  } else {
    expect(opened()).toBe(true);
    expect(app.shows("game-reversi")).toBe(true);
  }
  await app.press("back");
  await app.waitFor("note-n80");
  await app.press("nav-more");
  await app.press("nav-qr");
  await app.waitFor("qr-code");
  await app.wait(450);
  await app.screenshot("qr.png");
  await app.press("back");
  await app.press("nav-ui");
  await app.press("ui-deck");
  await app.waitFor("deck-add");
  await app.press("deck-add");
  await app.press("deck-add-tl");
  await app.waitFor("deck-target-local");
  await app.press("deck-target-local");
  await app.waitFor("deck-add");
  await app.press("deck-add");
  await app.press("deck-add-notifications");
  await app.waitFor("inbox-alert-note-n80");
  await app.wait(350);
  await app.screenshot("deck.png");
  await app.press("nav-ui");
  await app.press("ui-default");
  await app.waitFor("note-n80");
  await app.press("nav-compose");
  await app.waitFor("post-text");
  await app.type("post-text", "星野");
  // Move the native caret between the two characters. Keep the
  // palette open across two surrogate pairs and restore the caret on Escape.
  await app.keyboard.press("ArrowLeft");
  await app.press("post-emoji");
  await app.waitFor("post-emoji-0");
  await app.press("post-emoji-0");
  await app.press("post-emoji-9");
  expect(app.value("post-text")).toBe("星👍🍮野");
  await app.screenshot("emoji-palette.png");
  await app.keyboard.press("Escape");
  await app.waitUntil(() => !app.shows("post-emoji-picker"));
  await app.keyboard.press("Backspace");
  expect(app.value("post-text")).toBe("星👍野");
  await app.press("post-close");
});
