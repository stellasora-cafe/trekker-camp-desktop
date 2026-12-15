// SPDX-License-Identifier: Apache-2.0

import { expect, open, test } from "nsh/test";
import { launch, post } from "../../tests/fixtures";
import { LOCAL } from "../app/resources";
import type { DriveFile } from "../camp/types";
import { previewable } from "./MediaPlayer";

const attachment = (id: string, type: string, isSensitive = false): DriveFile => ({
  id, type, isSensitive, url: LOCAL + "/files/" + id, thumbnailUrl: null, name: id + "-独立文件",
});

async function timeline(files: DriveFile[], width = 900) {
  const feed = { body: [post(80, { files })] };
  const app = await open("../../App.tsx", { ...launch({ width, routes: {
    "notes/timeline": feed, "notes/local-timeline": feed,
  } }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  return app;
}

test("headless a mixed gallery only plays the revealed audio and releases it when paging to a video", async () => {
  const music = attachment("private", "audio/mpeg", true);
  const app = await timeline([attachment("image", "image/png"), music, attachment("movie", "video/mp4")]);
  await app.press("media-image");
  await app.waitFor("photo-image");
  await app.press("photo-next");
  await app.waitFor("photo-reveal");
  expect(app.texts().join("")).not.toContain(music.name);
  expect(app.audio()).toHaveLength(0);
  await app.press("photo-reveal");
  await app.waitFor("media-player-private");
  await app.waitUntil(() => app.audio().some(call => call.command === "resume" && call.src === music.url));
  await app.press("media-play");
  expect(app.audio().at(-1)?.command).toBe("pause");
  await app.press("media-resume");
  await app.press("media-mute");
  expect(app.audio().at(-1)).toMatchObject({ command: "set", volume: 0 });
  await app.press("media-settings");
  await app.press("media-speed-1.5");
  expect(app.audio().at(-1)).toMatchObject({ command: "set", rate: 1.5 });
  await app.press("photo-next");
  await app.waitFor("media-screen");
  await app.waitUntil(() => app.audio().at(-1)?.command === "close");
  await app.press("media-play");
  await app.waitFor("media-resume");
  await app.keyboard.press("Escape");
  await app.waitUntil(() => !app.shows("photo-dialog"));
  expect(app.openedUrls()).toHaveLength(1);
});

test("headless hiding, ending and backgrounding the audio viewer release the current player", async () => {
  const app = await timeline([attachment("track", "audio/ogg; codecs=opus", true)], 1440);
  await app.press("media-track");
  await app.waitFor("hide-track");
  expect(app.audio()).toHaveLength(0);
  await app.press("media-track");
  await app.waitFor("media-player-track");
  await app.endAudio();
  await app.waitFor("media-resume");
  await app.press("media-resume");
  await app.waitUntil(() => app.audio().some(call => call.command === "seek" && call.position === 0));
  await app.press("photo-menu");
  await app.press("photo-hide");
  await app.waitFor("photo-reveal");
  expect(app.audio().at(-1)?.command).toBe("close");
  await app.press("photo-reveal");
  await app.waitFor("media-player-track");
  await app.setLifecycle("background");
  await app.waitUntil(() => app.audio().filter(call => call.command === "close").length === 2);
  await app.setLifecycle("active");
  await app.waitFor("显示敏感内容");
  expect(app.shows("photo-dialog")).toBe(false);
  expect(app.audio().at(-1)?.command).toBe("close");
});

test("ordinary attachments use compact download rows, stay out of galleries and retain warnings", async () => {
  const file = attachment("archive", "application/zip", true);
  const app = await timeline([attachment("photo", "image/png"), file]);
  await app.waitFor("media-archive");
  expect(app.layout("media-archive")!.height < 60).toBe(true);
  expect(app.texts().join("")).not.toContain(file.name);
  await app.press("media-photo");
  await app.waitFor("photo-photo");
  expect(app.shows("photo-next")).toBe(false);
  await app.press("photo-close");
  await app.press("media-archive");
  await app.waitFor(file.name);
  expect(app.openedUrls()).toHaveLength(1);
  await app.press("media-archive");
  await app.waitUntil(() => app.openedUrls().includes(file.url));
  expect(app.shows("detail")).toBe(false);
  expect(previewable(attachment("file", "video/x-unknown"))).toBe(false);
  expect(previewable(attachment("vector", "image/svg+xml"))).toBe(true);
});
