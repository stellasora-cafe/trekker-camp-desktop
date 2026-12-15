// SPDX-License-Identifier: Apache-2.0
// Copy to composer.visual.test.ts in an isolated project to run a native target.
import { expect, open, test } from "nsh/test";
import { launch } from "../../tests/fixtures";

for (const [width, height] of [[900, 640], [1440, 900]]) {
  test("Windows composer and nested tools at " + width, async () => {
    const options = launch({ width, height, routes: { emojis: { body: { emojis: [] } } } });
    const app = await open("../../App.tsx", { ...options, clock: {} });
    await app.setViewport(width, height);
    await app.waitUntil(() => app.shows("login") || app.shows("nav-compose"));
    if (app.shows("login")) await app.press("login");
    await app.waitFor("note-n80");
    await app.press("nav-compose");
    await app.waitFor("post-text");
    await app.wait(480);
    const box = app.layout("post-dialog")!;
    console.log("Windows composer", width, box);
    expect(Math.round(box.width)).toBe(520);
    expect(Math.round(box.height)).toBe(269);
    expect(Math.round(box.x)).toBe((width - 520) / 2);
    expect(Math.round(box.y)).toBe(32);
    await app.screenshot("nsh-composer-" + width + ".png");

    if (width === 900) {
      await app.type("post-text", "a");
      for (let i = 0; i < 10; i++) await app.keyboard.press("Tab");
      await app.keyboard.press("Shift+Tab");
      await app.keyboard.press("Enter");
      await app.waitFor("post-emoji-heart");
      await app.keyboard.press("Escape");
      await app.keyboard.press("Tab");
      await app.keyboard.press("Enter");
      await app.waitUntil(() => !app.shows("post-text"));
      await app.press("nav-compose");
      expect(app.value("post-text")).toBe("a");
    } else {
      await app.press("post-table");
      await app.waitFor("post-cell-0-0");
      await app.type("post-cell-0-0", "结果");
      await app.type("post-cell-0-1", "星星");
      await app.type("post-cell-1-0", "晴天");
      await app.type("post-cell-1-1", "放假");
      await app.screenshot("nsh-composer-table.png");
      await app.press("post-table-insert");
      expect(app.value("post-text")).toContain("$[table 结果|星星\n晴天|放假]");
      await app.press("post-poll");
      await app.type("post-poll-choice-0", "日出");
      await app.type("post-poll-choice-1", "星空");
      await app.screenshot("nsh-composer-poll.png");
      await app.press("post-emoji");
      await app.waitFor("post-emoji-heart");
      await app.screenshot("nsh-composer-emoji.png");
      await app.press("post-emoji-heart");
      expect(app.value("post-text")).toContain("❤");
    }
    await app.press("post-more");
    await app.press("post-discard");
    await app.waitFor("post-reset-confirm");
    await app.press("post-reset-confirm");
    await app.press("post-close");
    await app.waitUntil(() => !app.shows("post-text"));
    expect(app.requests().filter(req => req.url.endsWith("/notes/create"))).toHaveLength(0);
    await app.press("nav-settings");
    await app.press("logout");
    await app.waitFor("login");
    expect(JSON.stringify(app.storage())).not.toContain("test-device");
  }, 260000);
}
