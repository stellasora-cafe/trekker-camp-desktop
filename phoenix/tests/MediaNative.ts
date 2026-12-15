// SPDX-License-Identifier: Apache-2.0

// Staged by MediaNative.mjs alongside the Windows development host. Playback
// uses Windows Media Foundation, while account and timeline data are synthetic.
import { expect, open, test } from "nsh/test";
import { launch, post } from "./fixtures";

test("Phoenix Windows native audio and video", async () => {
  const files = ["wav", "mp4"].map((id, index) => ({
    id, name: id, type: index ? "video/mp4" : "audio/wav", thumbnailUrl: null, isSensitive: index === 1,
    url: "http://127.0.0.1:__PORT__/sample." + id,
  }));
  const feed = { body: [post(80, { files })] };
  const app = await open("../App.tsx", { ...launch({ width: 900, height: 790, routes: {
    "notes/timeline": feed, "notes/local-timeline": feed,
  } }), reducedMotion: true });
  const playing = () => app.texts().some(text => text.includes("00:01 / 00:02")) || app.shows("media-external");
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("media-wav");
  await app.press("media-wav");
  await app.waitFor("media-player-wav");
  await app.waitUntil(playing, { timeout: 10000 });
  await app.screenshot("wav.png");
  const wave = !app.shows("media-external");

  await app.press("photo-next");
  await app.waitFor("photo-reveal");
  expect(app.shows("media-player-mp4")).toBe(false);
  await app.press("photo-reveal");
  await app.waitFor("media-screen");
  expect(app.shows("media-player-wav")).toBe(false);
  await app.waitUntil(playing, { timeout: 10000 });
  await app.screenshot("h264.png");
  const video = !app.shows("media-external");
  await app.press("photo-close");
  await app.waitUntil(() => !app.shows("photo-dialog"));
  expect(app.shows("media-screen")).toBe(false);
  await app.waitFor("media-wav");
  expect({ wave, video }).toEqual({ wave: true, video: true });
});
