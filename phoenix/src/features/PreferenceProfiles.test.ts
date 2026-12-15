// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App, type OpenOptions } from "nsh/test";
import { author, launch } from "../../tests/fixtures";
import { profileFileName, profileKey, updateProfile } from "../app/preferenceProfiles";
import { LOCAL } from "../app/resources";
import { createPreferenceProfiles, readProfile, type PreferencesProfile } from "../camp/preferenceProfiles";
import { CampError } from "../camp/errors";

const scope = ["client", "preferences", "backups"];
const owner = { server: new URL(LOCAL).host, account: author.id };
const desktopKey = JSON.stringify(["phoenix", LOCAL, "desktop", author.id]);
const profile = {
  id: "id-cloud", name: "小屋", version: "0.2.0", type: "main", modifiedAt: 123,
  preferences: {
    animation: [[{}, true, {}], [{ ...owner, account: "other" }, true, {}], [owner, false, { sync: true }]],
    "chat.sendOnEnter": [[{}, true, {}]],
    emojiPalettes: [[{ server: owner.server }, [{ id: "1", name: "营地", emojis: ["🏕️"] }], {}]],
    menu: [[{}, ["notifications", "future-feature"], {}]],
    "web.extra": [[{ device: "browser" }, { opaque: [1, 2, 3] }, { custom: true }]],
  },
  future: "retained",
};
const state = (app: App) => JSON.parse(app.storage()[profileKey(LOCAL, author.id)] ?? "{}");
const prefs = (app: App) => JSON.parse(app.storage()[desktopKey] ?? "{}").ui;
const calls = (app: App, action: string) => app.requests().filter(v => v.url.endsWith("/api/client/i/registry/" + action));
const missing = { status: 400, body: { error: { code: "NO_SUCH_KEY" } } };

async function openProfiles(options: Parameters<typeof launch>[0] = {}, extra: Pick<OpenOptions, "clock" | "modules"> = {}) {
  const base = launch({ height: 1650, ...options });
  const app = await open("../../App.tsx", { ...base, reducedMotion: true, ...extra });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-settings");
  await app.waitFor("settings-profiles");
  await app.press("settings-profiles");
  return app;
}

test("Web profile menu names the device, creates the first explicitly enabled backup and stops when disabled", async () => {
  const app = await openProfiles({ routes: { "i/registry/get": missing, "i/registry/set": { status: 204 } } });
  await app.press("profile-auto");
  await app.waitFor("profile-dialog-unnamed");
  await app.press("profile-ok");
  expect(calls(app, "get")).toHaveLength(0);
  await app.press("settings-profiles");
  await app.press("profile-rename");
  await app.type("preference-profile-name", "电脑");
  await app.press("profile-ok");
  await app.waitUntil(() => state(app).profile?.name === "电脑");
  expect(calls(app, "set")).toHaveLength(0);
  await app.press("settings-profiles");
  await app.press("profile-auto");
  await app.waitUntil(() => state(app).auto === true);
  const saved = JSON.parse(calls(app, "set")[0].body!);
  expect(saved).toEqual({ scope, key: "电脑", value: state(app).profile });
  expect(saved.value.preferences.emojiPalettes[0][0]).toEqual({ server: owner.server });
  expect(saved.value.preferences.animation).toEqual([[{}, true, {}]]);
  expect(saved.value.preferences["chat.sendOnEnter"]).toEqual([[{}, false, {}]]);
  await app.press("settings-profiles");
  await app.press("profile-auto");
  await app.waitUntil(() => state(app).auto === false);
  expect(calls(app, "set")).toHaveLength(1);
});

test("Web backup restoration uses the owner override, keeps foreign records and never opts into sync", async () => {
  const app = await openProfiles({ routes: {
    "i/registry/keys": { body: ["小屋"] }, "i/registry/get": { body: profile },
  } });
  await app.press("profile-restore");
  await app.waitFor("profile-selection");
  await app.press("profile-selection");
  await app.press("小屋");
  await app.press("profile-ok");
  await app.waitUntil(() => prefs(app)?.animation === false);
  expect(JSON.parse(calls(app, "get")[0].body!)).toEqual({ scope, key: "小屋" });
  expect(prefs(app).chatSendOnEnter).toBe(true);
  expect(prefs(app).emojiPalette.palettes[0].name).toBe("营地");
  expect(prefs(app).emojiPalette.sync).toBe(false);
  expect(state(app).auto).toBe(false);
  expect(state(app).linked).toBe(true);
  expect(updateProfile(state(app), prefs(app), owner)).toEqual(profile);
  const changed = updateProfile(state(app), { ...prefs(app), animation: true }, owner);
  expect(changed.preferences.animation[2]).toEqual([owner, true, { sync: true }]);
  expect(changed.preferences.animation[1]).toEqual(profile.preferences.animation[1]);
  expect(changed.preferences["web.extra"]).toEqual(profile.preferences["web.extra"]);
  expect(changed.preferences.menu).toEqual(profile.preferences.menu);
  expect(calls(app, "set")).toHaveLength(0);
});

test("a picked .misskeypreferences file round trips without cloud writes or replacing other settings on malformed input", async () => {
  const files: [string, unknown][] = [];
  const app = await openProfiles({}, { modules: { "phoenix-native": {
    "PhoenixProfiles.save": (name: string, text: string) => { files.push([name, JSON.parse(text)]); return true; },
  } } });
  const pick = (text: string) => app.onPick(() => [{ name: "小屋.misskeypreferences", data: new TextEncoder().encode(text) }]);
  pick(JSON.stringify(profile));
  await app.press("profile-import");
  await app.waitUntil(() => prefs(app)?.chatSendOnEnter === true);
  expect(profileFileName(state(app).profile)).toBe("小屋.misskeypreferences");
  expect(updateProfile(state(app), prefs(app), owner)).toEqual(profile);
  expect(state(app).linked).toBe(false);
  await app.press("settings-profiles");
  await app.press("profile-export");
  await app.waitUntil(() => files.length > 0);
  expect(files).toEqual([["小屋.misskeypreferences", profile]]);
  pick('{"type":"main"}');
  await app.press("settings-profiles");
  await app.press("profile-import");
  await app.waitFor("配置文件格式无效。");
  expect(state(app).profile).toEqual(profile);
  expect(calls(app, "get")).toHaveLength(0);
  expect(calls(app, "set")).toHaveLength(0);
});

test("the three-minute clock backs up only changed preferences and stops on sign-out", async () => {
  const app = await openProfiles({ routes: {
    "i/registry/keys": { body: ["小屋"] }, "i/registry/get": { body: profile },
    "i/registry/set": { status: 204 },
  } }, { clock: {} });
  await app.press("profile-restore");
  await app.waitFor("profile-selection");
  await app.press("profile-selection");
  await app.press("小屋");
  await app.press("profile-ok");
  await app.waitUntil(() => state(app).linked === true);
  await app.press("settings-profiles");
  await app.press("profile-auto");
  await app.waitUntil(() => state(app).auto === true);
  await app.clock!.fastForward(180_001);
  expect(calls(app, "set")).toHaveLength(0);
  await app.press("settings-preferences");
  await app.press("prefs-performance");
  await app.press("preferences-animation");
  await app.clock!.fastForward(180_001);
  await app.waitUntil(() => calls(app, "set").length === 1);
  const saved = JSON.parse(calls(app, "set")[0].body!).value;
  expect(saved.preferences.animation[2]).toEqual([owner, true, { sync: true }]);
  expect(saved.preferences["web.extra"]).toEqual(profile.preferences["web.extra"]);
  await app.press("preferences-animation");
  await app.press("logout");
  await app.waitFor("login");
  const before = calls(app, "get").length;
  await app.clock!.fastForward(180_001);
  expect(calls(app, "get")).toHaveLength(before);
  expect(calls(app, "set")).toHaveLength(1);
});

test("empty backup picker and management folders use the Web registry scope and delete only on command", async () => {
  let list: string[] = [];
  const app = await openProfiles({ routes: {
    "i/registry/keys": () => ({ body: list }), "i/registry/remove": { status: 204 },
  } });
  await app.press("profile-restore");
  await app.waitFor("profile-dialog-empty");
  await app.press("profile-ok");
  list = ["电脑", "手机"];
  await app.press("settings-profiles");
  await app.press("profile-manage");
  await app.waitFor("profile-folder-1");
  await app.press("profile-folder-1");
  expect(calls(app, "remove")).toHaveLength(0);
  await app.press("profile-delete-1");
  await app.waitUntil(() => !app.shows("waiting-dialog") && !app.shows("profile-folder-1"));
  expect(JSON.parse(calls(app, "remove")[0].body!)).toEqual({ scope, key: "手机" });
  expect(JSON.parse(calls(app, "keys")[0].body!)).toEqual({ scope });
  expect(app.shows("profile-folder-0")).toBe(true);
});

test("remote name collisions, concurrent edits, deleted keys and revoked sessions prevent overwriting", async () => {
  const original = readProfile(profile);
  const next = { ...original, modifiedAt: 456 };
  let remote: PreferencesProfile | null = original;
  let writes = 0;
  const registry = createPreferenceProfiles(async <T>(endpoint: string) => {
    if (endpoint === "i/registry/get") {
      if (remote === null) throw new CampError("NO_SUCH_KEY");
      return remote as T;
    }
    writes++;
    return undefined as T;
  });
  expect(await registry.save(next, null, () => true)).toBe(false);
  remote = { ...original, name: "changed" };
  expect(await registry.save(next, original, () => true)).toBe(false);
  remote = null;
  expect(await registry.save(next, original, () => true)).toBe(false);
  const canceled = await registry.save(next, null, () => false).catch(e => e.code);
  expect(canceled).toBe("CANCELLED");
  expect(writes).toBe(0);
  remote = { ...original, preferences: Object.fromEntries(Object.entries(original.preferences).reverse()) };
  expect(await registry.save(next, original, () => true)).toBe(true);
  expect(writes).toBe(1);
});
