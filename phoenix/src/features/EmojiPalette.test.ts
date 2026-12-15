// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { LOCAL } from "../app/resources";
import { canReactWith, emojiPaletteSettings, insertEmojiAt, mergePalettes, moveEmoji, selectedEmojis, type EmojiPaletteSettings } from "../app/emojiPalette";
import { createPaletteRegistry } from "../camp/emojiPalette";
import { CampError } from "../camp/errors";
import { createEmojiMute } from "../ui/emojiMute";

const one = { id: "1", name: "出发", emojis: ["👍", "🏕️"] };
const two = { id: "2", name: "营火", emojis: [":camp_heart:", "🍮"] };
const key = (id = author.id) => JSON.stringify(["phoenix", LOCAL, "desktop", id]);
const value = (settings: Partial<EmojiPaletteSettings>) => JSON.stringify({ ui: { emojiPalette: settings } });
const prefs = (app: App) => JSON.parse(app.storage()[key()] ?? "{}").ui?.emojiPalette as EmojiPaletteSettings | undefined;
const requests = (app: App, path: string) => app.requests().filter(item => item.url.endsWith("/api/client/" + path));
const custom = { name: "camp_heart", aliases: ["爱心"], category: "营地", url: LOCAL + "/emoji/test.webp" };

async function signedIn(settings: Partial<EmojiPaletteSettings>, routes: Parameters<typeof launch>[0] = {}) {
  const base = launch({ height: 1500, ...routes, routes: { emojis: { body: { emojis: [custom] } }, ...routes.routes } });
  const app = await open("../../App.tsx", {
    ...base, reducedMotion: true, clipboard: "🎉 :camp_heart:", storage: {
      ...base.storage, [key()]: value(settings), [key("elsewhere")]: value({ palettes: [two] }),
    },
  });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  return app;
}

async function settingsPage(app: App) {
  await app.press("nav-settings");
  await app.waitFor("settings-emoji-palette");
  await app.press("settings-emoji-palette");
  await app.waitFor("palette-0-add");
}

test("palette settings reorder and rename items, add a custom emoji, copy and paste, then clear deleted defaults", async () => {
  const app = await signedIn({ palettes: [one] });
  await settingsPage(app);
  await app.drag("palette-0-emoji-1", { x: -40 });
  await app.waitUntil(() => prefs(app)?.palettes[0].emojis[0] === "🏕️");
  await app.press("palette-add");
  await app.waitFor("palette-1-rename");
  await app.press("palette-1-rename");
  await app.type("palette-name", "雪山");
  await app.press("palette-name-ok");
  await app.waitUntil(() => prefs(app)?.palettes[1]?.name === "雪山");
  await app.press("palette-1-add");
  await app.type("palette-pick-search", "爱心");
  await app.waitFor("palette-pick-custom-camp_heart");
  await app.press("palette-pick-custom-camp_heart");
  await app.waitUntil(() => prefs(app)?.palettes[1]?.emojis[0] === ":camp_heart:");
  await app.press("palette-1-paste");
  await app.waitUntil(() => prefs(app)?.palettes[1]?.emojis[0] === "🎉");
  await app.press("palette-1-emoji-0");
  await app.press("palette-1-remove-0");
  await app.press("palette-1-copy");
  await app.waitUntil(() => app.clipboard() === ":camp_heart:");
  for (const role of ["main", "reaction"]) {
    await app.press("palette-" + role);
    await app.press("palette-" + role + "-1");
  }
  await app.waitUntil(() => !!prefs(app)?.reaction && prefs(app)?.reaction === prefs(app)?.main);
  await app.press("palette-1-delete");
  expect(prefs(app)?.palettes).toHaveLength(2);
  await app.press("palette-1-delete-action");
  await app.waitUntil(() => prefs(app)?.palettes.length === 1);
  expect(prefs(app)?.main).toBe(null);
  expect(prefs(app)?.reaction).toBe(null);
  expect(app.storage()[key("elsewhere")]).toBe(value({ palettes: [two] }));
  expect(requests(app, "i/registry/set")).toHaveLength(0);
});

test("saved reaction and main defaults drive one reaction and consecutive insertions at the draft caret", async () => {
  const app = await signedIn({ palettes: [one, two], main: one.id, reaction: two.id });
  await app.press("react-n80");
  await app.waitFor("reaction-0");
  await app.waitUntil(() => requests(app, "emojis").length === 1);
  await app.press("reaction-0");
  await app.waitUntil(() => requests(app, "notes/reactions/create").length === 1);
  expect(JSON.parse(requests(app, "notes/reactions/create")[0].body!)).toMatchObject({ reaction: ":camp_heart:", noteId: "n80" });
  expect(app.shows("reaction-picker")).toBe(false);
  await app.press("nav-compose");
  await app.type("post-text", "星野");
  await app.keyboard.press("Ctrl+A");
  await app.press("post-emoji");
  await app.press("post-emoji-0");
  await app.press("post-emoji-1");
  expect(app.value("post-text")).toBe("👍🏕️");
  await app.keyboard.press("Escape");
  await app.keyboard.press("a");
  expect(app.value("post-text")).toBe("👍🏕️a");
  expect(requests(app, "i/registry/get")).toHaveLength(0);
});

test("palette size, rows and bottom drawer apply to the real picker preview", async () => {
  const app = await signedIn({ palettes: [one] });
  await settingsPage(app);
  await app.press("palette-width-4");
  await app.press("palette-height-2");
  await app.press("palette-scale-3");
  await app.press("palette-preview");
  await app.waitFor("palette-preview-picker");
  expect(app.layout("palette-preview-0")!.width).toBe(50);
  expect(app.layout("palette-preview-picker")!.height).toBe(304);
  await app.keyboard.press("Escape");
  await app.press("palette-style");
  await app.press("palette-style-drawer");
  await app.press("palette-preview");
  await app.waitFor("palette-preview-picker");
  expect(app.shows("emoji-drawer")).toBe(true);
  expect(app.layout("palette-preview-picker")!.width).toBeGreaterThan(1000);
  await app.keyboard.press("Escape");
  expect(app.shows("emoji-drawer")).toBe(false);
});

test("successive insertions advance the UTF-16 caret by each emoji and preserve the suffix", () => {
  const first = insertEmojiAt("星野", { start: 1, end: 1 }, "👍");
  const second = insertEmojiAt(first.text, first.selection, "🏕️");
  expect(second.text).toBe("星👍🏕️野");
  expect(second.selection).toEqual({ start: 6, end: 6 });
  expect(insertEmojiAt(second.text, second.selection, "a").text).toBe("星👍🏕️a野");
});

test("palette sync resolves differences only after consent and sends only the selected scope", async () => {
  const other = [{ server: "elsewhere.invalid" }, [one]];
  const app = await signedIn({ palettes: [one] }, { routes: {
    "i/registry/get": { body: [other, [{ server: "localhost:3000" }, [two]]] },
    "i/registry/set": { status: 204 },
  } });
  await settingsPage(app);
  await app.press("palette-sync");
  await app.waitFor("palette-conflict");
  expect(requests(app, "i/registry/set")).toHaveLength(0);
  await app.press("palette-cancel");
  expect(prefs(app)?.sync).toBeUndefined();
  await app.press("palette-sync");
  await app.waitFor("palette-merge");
  await app.press("palette-merge");
  await app.waitUntil(() => prefs(app)?.sync === true);
  expect(prefs(app)?.palettes).toEqual([one, two]);
  expect(JSON.parse(requests(app, "i/registry/set")[0].body!)).toEqual({
    key: "default:emojiPalettes", scope: ["client", "preferences", "sync"],
    value: [other, [{ server: "localhost:3000" }, [one, two]]],
  });
});

test("registry preserves device records and refuses to overwrite a changed account override", async () => {
  let entries = [[{ server: "example.org" }, [two]], [{ server: "example.org", account: "me" }, [one]],
    [{ server: "example.org", device: "phone" }, [two]]];
  let saved = 0;
  const api = createPaletteRegistry(async <T>(endpoint: string, params?: object) => {
    if (endpoint === "i/registry/get") return JSON.parse(JSON.stringify(entries)) as T;
    entries = (params as { value: typeof entries }).value;
    saved++;
    return undefined as T;
  });
  expect(await api.get("example.org", "me")).toEqual([one]);
  expect((await api.save("example.org", "me", [two], [one, two])).saved).toBe(false);
  expect(saved).toBe(0);
  expect((await api.save("example.org", "me", [one], [one, two])).saved).toBe(true);
  expect(entries.map(entry => entry[1])).toEqual([[two], [one, two], [two]]);
  const missing = createPaletteRegistry(async () => { throw new CampError("NO_SUCH_KEY"); });
  expect(await missing.get("example.org", "me")).toBe(null);
});

test("palette merging, cross-list drag, deleting the final choice and restricted reactions match the Web rules", () => {
  expect(mergePalettes([one], [one, two])).toEqual([one, two]);
  expect(mergePalettes([one], [{ ...one, name: "别名" }])).toBe(null);
  const moved = moveEmoji([one, two], one.id, 1, two.id, 0);
  expect(moved[0].emojis).toEqual(["👍"]);
  expect(moved[1].emojis).toEqual(["🏕️", ":camp_heart:", "🍮"]);
  expect(selectedEmojis(emojiPaletteSettings({ main: two.id, palettes: [one] }), false)).toEqual(one.emojis);
  expect(canReactWith({ ...custom, isSensitive: true }, post(80, { reactionAcceptance: "nonSensitiveOnly" }), author)).toBe(false);
  expect(canReactWith({ ...custom, roleIdsThatCanBeUsedThisEmojiAsReaction: ["staff"] }, post(80), author)).toBe(false);
  expect(canReactWith({ ...custom, localOnly: true }, post(80), author)).toBe(true);
  const hidden = createEmojiMute(() => {});
  hidden.toggle("❤️");
  hidden.confirm();
  expect(hidden.has("❤")).toBe(true);
  expect(hidden.has("❤️")).toBe(true);
});
