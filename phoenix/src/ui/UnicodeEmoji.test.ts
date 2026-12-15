// SPDX-License-Identifier: Apache-2.0

import { expect, open, test } from "nsh/test";
import { twemojiSource } from "./UnicodeEmoji";

const origin = "http://localhost:3000";
test("Unicode symbols use the Web Twemoji file names and reject arbitrary text", () => {
  for (const [code, file] of [
    ["🌙", "1f319"], ["❤️", "2764"], ["❤", "2764"], ["👩‍💻", "1f469-200d-1f4bb"],
    ["🏳️‍🌈", "1f3f3-fe0f-200d-1f308"], ["🇨🇳", "1f1e8-1f1f3"], ["👋🏼", "1f44b-1f3fc"],
    ["1️⃣", "31-20e3"], ["1⃣", "31-20e3"],
  ]) expect(twemojiSource(code, origin)).toBe(origin + "/twemoji/" + file + ".svg");
  for (const value of ["", "*", "1", "#", "A", "营地", "a/b", ":camp:", "🌙月", "🌙🌙", "🇯", "🏻", "🌙‍🌙"]) {
    expect(twemojiSource(value, origin)).toBe(undefined);
  }
});

for (const platform of ["windows", "macos", "linux"] as const) {
  test("Unicode " + platform + " inline metrics, copy text and unavailable-image fallback", async () => {
    const app = await open("./UnicodeEmojiProbe.tsx", { platform, width: 560, height: 300 });
    await app.waitFor("统计");
    const moon = app.layout("id:line >> label:🌙")!;
    expect(moon.width).toBe(30);
    expect(moon.height).toBe(30);
    await app.press("选择");
    await app.waitFor("旅人🌙❤👩‍💻🏳️‍🌈营地");
    await app.failImages(origin + "/twemoji/2b50.svg");
    await app.press("换图");
    await app.waitUntil(() => app.texts()[0]?.startsWith("旅人⭐"));
    await app.press("选择");
    await app.waitFor("旅人⭐❤👩‍💻🏳️‍🌈营地");
    expect(app.shows("id:line >> label:⭐")).toBe(false);
  });
}
