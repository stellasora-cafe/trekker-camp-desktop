// SPDX-License-Identifier: Apache-2.0
import { expect, open, test } from "nsh/test";

for (const [width, height] of [[1440, 900], [900, 640]]) {
  test("Linux client viewport " + width, async () => {
    const app = await open("./App.tsx", { platform: "linux", width, height });
    await app.setViewport(width, height);
    await app.waitFor("card-n0000", { timeout: 9000 });
    await app.wait(800);
    await app.screenshot("linux-tsx-" + width + ".png");
    await app.wait(350);
    await app.screenshot("linux-tsx-" + width + "-motion.png");
    await app.type("post-text", "你好，旅人！星がきれいですね。");
    expect(app.value("post-text")).toBe("你好，旅人！星がきれいですね。");
    await app.screenshot("linux-tsx-" + width + "-input.png");
  }, 30000);
}
