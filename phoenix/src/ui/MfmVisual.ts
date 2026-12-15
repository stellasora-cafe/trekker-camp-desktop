// SPDX-License-Identifier: Apache-2.0
// Copy MfmVisual.ts to MfmVisual.test.ts in the isolated Windows verification tree.
import { expect, open, test } from "nsh/test";

test("MFM Windows visual, motion, responsive emotes and native selection", async () => {
  const app = await open("./MfmProbe.tsx", { platform: "windows", width: 980, height: 900 });
  await app.waitFor("统计");
  await app.wait(400);
  await app.screenshot("../motion-1.png");
  await app.wait(240);
  await app.screenshot("../motion-2.png");
  await app.press("统计");
  expect(app.shows("1/1/1/0")).toBe(true);
  await app.press("切页");
  await app.press("动画");
  expect(app.shows("动画数 0")).toBe(true);
  await app.screenshot("../paused.png");
  await app.press("更换");
  await app.press("切页");
  const image = () => app.layout("id:mfm-main >> label::camp:");
  for (let i = 0; i < 30 && (image()?.width ?? 0) <= 30; i++) await app.wait(100);
  const box = image()!;
  expect(box.height).toBe(30);
  expect(Math.abs(box.width / box.height - 2164 / 727)).toBeLessThan(0.05);
  console.log("MFM emote", box.width, box.height);
  await app.screenshot("../emoji.png");
  await app.press("选择");
  await app.waitFor("从旅人到:camp:");
  await app.screenshot("../selected.png");
  await app.press("卸载");
  await app.press("统计");
  expect(app.shows("2/0/2/0")).toBe(true);
});
