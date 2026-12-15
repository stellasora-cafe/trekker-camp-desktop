// SPDX-License-Identifier: Apache-2.0
import { expect, open, test } from "nsh/test";
import { sparkleParticle } from "./MfmMotion";

test("MFM sparkle samples Web positions, coupled lifetime and size, weighted color and next delay", () => {
  function sample(...values: number[]) {
    let i = 0;
    return sparkleParticle(() => values[i++]);
  }
  expect(sample(0.125, 0.875, 0, 0.12, 0)).toEqual({
    x: 0.125, y: 0.875, size: 0.2, duration: 1000, color: "#ff1493", next: 500,
  });
  expect(sample(0.875, 0.125, 0.5, 0.3, 0.5)).toEqual({
    x: 0.875, y: 0.125, size: 0.35, duration: 1500, color: "#00ffff", next: 750,
  });
  for (const color of [0.4, 0.65, 0.999]) {
    const star = sample(0.15, 0.5, 0.999, color, 0.999);
    expect(star.color).toBe("#ffe202");
    expect(star.size).toBeLessThan(0.5);
    expect(star.size).toBeGreaterThan(0.499);
    expect(star.duration).toBe(1999);
    expect(star.next).toBe(999.5);
  }
});

test("MFM sparkle reuses four native channels and stops timers without remounting the child", async () => {
  const app = await open("./MfmSparkleProbe.tsx", { platform: "windows", clock: {}, width: 480, height: 280 });
  app.clock!.pause();
  await app.waitFor("读数");
  await app.press("挂载开关");
  const report = async (value: string) => {
    await app.press("读数");
    expect(app.texts()).toContain(value);
  };
  await report("1/1/0/1/1");
  await app.clock!.runFor(4090);
  await report("9/4/0/1/1");
  await app.press("切页");
  await report("9/0/4/1/0");
  await app.clock!.runFor(3000);
  await report("9/0/4/1/0");
  await app.press("切页");
  await report("10/1/4/1/1");
  await app.press("隐藏");
  await app.clock!.runFor(3000);
  await report("10/0/5/1/0");
  await app.press("隐藏");
  await report("11/1/5/1/1");
  await app.setLifecycle("background");
  await app.clock!.runFor(3000);
  await report("11/0/6/1/0");
  await app.setLifecycle("active");
  await report("12/1/6/1/1");
  await app.press("挂载开关");
  await app.clock!.runFor(3000);
  await report("12/0/7/1/0");
});

test("MFM reduced motion never starts a sparkle timer or native channel", async () => {
  const app = await open("./MfmSparkleProbe.tsx", { platform: "windows", clock: {}, reducedMotion: true });
  app.clock!.pause();
  await app.waitFor("读数");
  await app.press("挂载开关");
  await app.clock!.runFor(4000);
  await app.press("读数");
  expect(app.texts()).toContain("0/0/0/1/0");
  expect(app.shows("旅 人 营 地")).toBe(true);
});

test("MFM sparkle keeps four channels across two minutes and skips a backlog on wake", async () => {
  const app = await open("./MfmSparkleProbe.tsx", { platform: "windows", clock: {}, width: 480, height: 280 });
  app.clock!.pause();
  await app.press("挂载开关");
  await app.clock!.runFor(120090);
  await app.press("读数");
  expect(app.texts()).toContain("241/4/0/1/1");
  await app.clock!.fastForward(60000);
  await app.press("读数");
  expect(app.texts()).toContain("242/4/0/1/1");
  await app.press("挂载开关");
  await app.clock!.fastForward(60000);
  await app.press("读数");
  expect(app.texts()).toContain("242/0/4/1/0");
});
