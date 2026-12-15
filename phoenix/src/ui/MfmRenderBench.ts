// SPDX-License-Identifier: Apache-2.0
// Only MfmRenderBench.mjs installs the meter and copies this file to *.test.ts.
import { expect, open, test } from "nsh/test";
import { launch, post } from "../../tests/fixtures";
import type { DriveFile } from "../camp";

const gif: DriveFile = {
  id: "camp-gif", name: "营火.gif", type: "image/gif", url: "http://localhost:3000/media/000.gif",
  thumbnailUrl: null, isSensitive: false, properties: { width: 320, height: 180 },
};
const ruby = "$[ruby **東京** とうきょう] 前往 $[ruby 星塔 せいとう] 的旅人";
const motion = "$[spin.speed=4s,alternate $[bounce.speed=1s $[fg.color=09a6ad **营地**]]]";
const cases = {
  text: "有人也会停在营地听完一整首背景音乐吗？ 星の旅人",
  ruby,
  motion: "夜航 " + motion + " $[sparkle 旅人]",
  emoji: "看星星的旅人 :camp:",
  gif: "山谷里的夜色 $[img 1]",
  mixed: ruby + " :camp: " + motion + " $[sparkle 旅人]$[img 1]",
};

for (const [name, text] of Object.entries(cases)) {
  test("MFM Windows NoteCard render " + name, async () => {
    const hasGif = text.includes("$[img 1]");
    const hasEmoji = text.includes(":camp:");
    const note = post(80, { cw: "旅人手记", text, files: hasGif ? [gif] : [] });
    const app = await open("../../App.tsx", launch({
      width: 900, height: 640, routes: {
        "notes/timeline": { body: [note] }, "notes/local-timeline": { body: [note] },
        "notes/show": { body: note },
      },
    }));
    await app.setViewport(900, 640);
    await app.waitFor("login");
    await app.press("login");
    await app.waitFor("nav-compose");
    await app.waitFor("cw-n80");
    await app.screenshot("../render/" + name + "-closed.png");

    for (let run = 1; run <= 11; run++) {
      const key = "mfm.render." + run;
      const before = Date.now();
      await app.press("cw-n80");
      await app.waitUntil(() => !!app.storage()[key]);
      const ready = Date.now();
      const png = await app.screenshot("../render/" + name + "-" + run + ".png");
      const end = Date.now();
      const m = JSON.parse(app.storage()[key]);
      const report = {
        name, run, ...m, driverMs: ready - before, pngMs: end - ready,
        elapsedMs: end - m.epochUs / 1000, pngBytes: png.length,
      };
      console.log("MFM_RENDER " + JSON.stringify(report));
      expect(m.parses).toBe(1);
      expect(m.fallbacks).toBe(0);
      expect(m.hits).toBe(0);
      expect(m.live).toBe(1);
      expect(m.animations).toBe(text.includes(motion) ? 3 : 0);
      expect(m.mediaMask).toBe(Number(hasEmoji) + 2 * Number(hasGif));
      expect(m.epochUs / 1000 >= before - 1 && m.epochUs / 1000 <= ready + 1).toBe(true);
      expect(m.layoutMs >= 0 && m.frameMs >= m.layoutMs && m.secondMs >= m.frameMs).toBe(true);
      expect(m.width > 0 && m.height > 0).toBe(true);
      expect(png.length > 0).toBe(true);
      if (hasGif) expect(app.count("media-camp-gif")).toBe(1);
      if (hasEmoji) expect(app.shows("id:mfm-emoji-:camp:")).toBe(true);
      if (text.includes(ruby)) {
        expect(app.shows("とうきょう")).toBe(true);
        expect(app.spanStyle("id:note-n80 >> text:東京").fontWeight).toBe(630);
        expect(app.spanStyle("id:note-n80 >> text:とうきょう").fontWeight).toBe(380);
      }
      await app.press("cw-n80");
    }
  }, 180000);
}

// One mounted card throughout. Reopening a cached GIF can restart the same frame.
test("MFM Windows continuous card animation", async () => {
  const note = post(80, { cw: "旅人手记", text: cases.mixed, files: [gif] });
  const app = await open("../../App.tsx", launch({
    width: 900, height: 640, routes: {
      "notes/timeline": { body: [note] }, "notes/local-timeline": { body: [note] },
      "notes/show": { body: note },
    },
  }));
  await app.setViewport(900, 640);
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("nav-compose");
  await app.waitFor("cw-n80");
  await app.press("cw-n80");
  await app.waitFor("media-camp-gif");
  // The paragraph now owns the accessible name. The visible base and
  // its annotation still occupy two text runs inside the original box.
  const reading = app.layout("id:note-n80 >> text:とうきょう")!;
  const base = app.layout("id:note-n80 >> text:東京")!;
  const x = Math.min(reading.x, base.x);
  const y = Math.min(reading.y, base.y);
  console.log("MFM_BOUNDS " + JSON.stringify({
    ruby: {
      x, y,
      width: Math.max(reading.x + reading.width, base.x + base.width) - x,
      height: Math.max(reading.y + reading.height, base.y + base.height) - y,
    },
    emoji: app.layout("id:mfm-emoji-:camp: >> label::camp:"),
    gif: app.layout("media-camp-gif"),
  }));
  const times: number[] = [];
  for (const [i, delay] of [0, 180, 530].entries()) {
    if (delay) await app.wait(delay);
    const image = await app.screenshot("../render/continuous-" + (i + 1) + ".png");
    times.push(Date.now());
    expect(image.length > 0).toBe(true);
    expect(app.count("media-camp-gif")).toBe(1);
    expect(app.shows("id:mfm-emoji-:camp:")).toBe(true);
    expect(app.shows("とうきょう")).toBe(true);
  }
  console.log("MFM_CONTINUOUS " + JSON.stringify(times.map(t => t - times[0])));
}, 60000);

test("MFM Windows wide emoji survives cached CW reopen with a GIF", async () => {
  const note = post(80, { cw: "旅人手记", text: cases.mixed.replace(":camp:", ":wide:"), files: [gif] });
  const app = await open("../../App.tsx", launch({ width: 900, height: 640, routes: {
    "notes/timeline": { body: [note] }, "notes/local-timeline": { body: [note] }, "notes/show": { body: note },
  }}));
  await app.setViewport(900, 640);
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("nav-compose");
  await app.waitFor("cw-n80");
  for (let run = 1; run <= 3; run++) {
    await app.press("cw-n80");
    await app.waitFor("media-camp-gif");
    const box = app.layout("id:mfm-emoji-:wide: >> label::wide:")!;
    console.log("MFM_WIDE", run, box.width, box.height);
    await app.screenshot("../render/wide-" + run + ".png");
    expect(Math.abs(box.width / box.height - 2164 / 727)).toBeLessThan(0.05);
    await app.press("cw-n80");
  }
}, 100000);

// A paused native clock lets the pixel check inspect each birth and expiry.
test("MFM Windows sparkle particles overlap, expire and stop with their page", async () => {
  const app = await open("./MfmSparkleProbe.tsx", { platform: "windows", clock: {} });
  app.clock!.pause();
  await app.setViewport(480, 280);
  await app.waitFor("读数");
  await app.press("挂载开关");
  console.log("MFM_SPARKLE_BOUNDS " + JSON.stringify(app.layout("text:旅 人 营 地")));
  let previous = 0;
  for (const ms of [0, 250, 750, 1250, 1750, 2250, 2750]) {
    // Commit a timer birth to the native canvas before sampling its motion.
    if (ms - previous === 500) await app.clock!.runFor(250);
    await app.clock!.runFor(Math.min(ms - previous, 250));
    previous = ms;
    await app.screenshot("../render/sparkle-" + ms + ".png");
  }
  await app.press("读数");
  expect(app.texts()).toContain("6/4/0/1/1");
  await app.press("切页");
  await app.clock!.runFor(2500);
  await app.press("读数");
  expect(app.texts()).toContain("6/0/4/1/0");
  await app.screenshot("../render/sparkle-off.png");
}, 60000);
