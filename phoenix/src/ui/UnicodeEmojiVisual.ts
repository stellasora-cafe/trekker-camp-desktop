// SPDX-License-Identifier: Apache-2.0
// Run as UnicodeEmojiVisual.test.ts only against the local Camp development server.
import { expect, open, test } from "nsh/test";

test("Windows decodes four live Camp Twemoji SVGs and preserves the original selection", async () => {
  const app = await open("./UnicodeEmojiProbe.tsx", { platform: "windows", network: "live" });
  await app.setViewport(560, 300);
  await app.waitFor("统计");
  for (let n = 0; n < 10 && !app.shows("4/4/4/0"); n++) {
    await app.wait(100);
    await app.press("统计");
  }
  expect(app.shows("4/4/4/0")).toBe(true);
  await app.screenshot("../unicode-loaded.png");
  await app.press("选择");
  await app.waitFor("旅人🌙❤👩‍💻🏳️‍🌈营地");
  await app.screenshot("../unicode-selected.png");
});
