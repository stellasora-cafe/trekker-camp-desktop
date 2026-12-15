// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, open, test, type App } from "nsh/test";
import { author, launch } from "../../tests/fixtures";
import { LOCAL } from "../app/resources";
import { soundSettings, type SoundSettings } from "../platform/sound";

const key = JSON.stringify(["phoenix", LOCAL, "desktop", author.id]);
const saved = (app: App): SoundSettings => JSON.parse(app.storage()[key]!).ui.sounds;
const audio = (id: string) => ({
  id, name: id + ".mp3", type: "audio/mpeg", url: LOCAL + "/files/" + id, thumbnailUrl: null, isSensitive: false,
});
async function login() {
  const sounds = soundSettings();
  sounds.on.reaction = { type: "_driveFile_", fileId: "chime", volume: 0.5 };
  const options = launch({ width: 1440, height: 1600, routes: {
    "drive/files/show": req => ({ body: audio(JSON.parse(req.body!).fileId) }),
    "drive/files": { body: [audio("wave")] }, "drive/folders": { body: [] },
  } });
  const app = await open("../../App.tsx", {
    ...options, reducedMotion: true, storage: { ...options.storage, [key]: JSON.stringify({ ui: { sounds } }) },
  });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  return app;
}

test("Web sounds listen respects mute and gains, releases active audio and resets only event choices", async () => {
  const app = await login();
  await app.press("nav-settings");
  await app.press("settings-sounds");
  await app.press("sound-reaction");
  await app.waitFor("chime.mp3");
  expect(app.audio()).toHaveLength(0);
  await app.press("sound-mute");
  await app.press("sound-reaction-listen");
  expect(app.audio()).toHaveLength(0);
  await app.press("sound-active");
  await app.press("sound-mute");
  await app.press("sound-reaction-listen");
  await app.waitUntil(() => app.audio().some(c => c.command === "resume" && c.src === audio("chime").url));
  expect(app.audio().find(c => c.command === "open")?.volume).toBe(0.25);
  await app.press("sound-mute");
  await app.waitUntil(() => app.audio().at(-1)?.command === "close");
  await app.press("sound-reset");
  await app.waitUntil(() => saved(app).on.reaction.type === "syuilo/bubble2");
  expect(saved(app).notUseSound).toBe(true);
  expect(saved(app).useSoundOnlyWhenActive).toBe(true);
});

test("drive audio preloads silently, a long file awaits confirmation and remains a draft up to Save", async () => {
  const app = await login();
  await app.press("nav-settings");
  await app.press("settings-sounds");
  await app.press("sound-reaction");
  await app.waitFor("chime.mp3");
  for (const action of ["cancel", "continue"]) {
    await app.press("sound-reaction-file");
    await app.press("sound-reaction-choose");
    await app.waitFor("sound-reaction-pick-wave");
    await app.press("sound-reaction-pick-wave");
    await app.waitFor("sound-reaction-duration");
    await app.press("sound-reaction-" + action);
    await app.waitFor(action === "cancel" ? "chime.mp3" : "wave.mp3");
  }
  expect(app.audio().filter(c => c.command === "preload")).toHaveLength(2);
  expect(app.audio().filter(c => c.command === "resume")).toHaveLength(0);
  expect(saved(app).on.reaction.fileId).toBe("chime");
  await app.press("sound-reaction-save");
  await app.waitUntil(() => saved(app).on.reaction.fileId === "wave");
  expect(saved(app).on.reaction).toEqual({ type: "_driveFile_", fileId: "wave", volume: 0.5 });
  expect(app.storage()[key]).not.toContain(audio("wave").url);
});

test("adding a reaction plays the account's sound once and undo stays quiet", async () => {
  const app = await login();
  expect(app.audio()).toHaveLength(0);
  await app.press("react-n80");
  await app.waitFor("reaction-heart");
  await app.press("reaction-heart");
  await app.waitUntil(() => app.audio().some(c => c.command === "resume" && c.src === audio("chime").url));
  await app.wait(80);
  await app.press("react-n80");
  expect(app.audio().filter(c => c.command === "resume")).toHaveLength(1);
});

test("short sounds decode once per asset revision and release every buffer on sign out", async () => {
  const app = await open("./SoundSettingsProbe.tsx", { platform: "windows", width: 480, height: 300 });
  for (let i = 1; i <= 3; i++) {
    if (i === 3) await app.press("更换资源");
    await app.press("发帖");
    await app.waitUntil(() => app.audio().filter(c => c.command === "play").length === i);
    await app.wait(40);
  }
  expect(app.audio().filter(c => c.command === "load")).toHaveLength(2);
  expect(app.audio().filter(c => c.command === "play").map(c => c.volume)).toEqual([0.25, 0.25, 0.25]);
  await app.press("试听长音频");
  await app.waitUntil(() => app.audio().some(c => c.command === "resume" && c.src.endsWith("/syuilo/queue-jammed.mp3")));
  await app.press("退出登录");
  await app.waitUntil(() => app.audio().filter(c => c.command === "unload").length === 2);
});
