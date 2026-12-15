// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type AccessibilityNode } from "nsh/test";
import { absoluteTime } from "./time";

const entry = "./MfmProbe.tsx";

function labels(view: AccessibilityNode): string[] {
  return [view.label ?? "", ...view.children.flatMap(labels)].filter(Boolean);
}

test("muting skips GIF and Twemoji sources, preserving both codes when the placeholder fails", async () => {
  const app = await open("./MfmMutedProbe.tsx", { platform: "windows", width: 740, height: 400 });
  const unknown = "http://localhost:3000/client-assets/unknown.png";
  await app.failImages(unknown);
  await app.press("显示");
  await app.waitUntil(() => app.count("id:row >> text:?") === 2);
  expect(app.shows("id:row >> label::stella_sora_148934:")).toBe(true);
  expect(app.shows("id:row >> label:🌙")).toBe(true);
  await app.press("资源");
  expect(app.texts().includes(unknown)).toBe(true);
  expect(app.texts().join("").includes("stella_sora_148934.gif")).toBe(false);
  expect(app.texts().join("").includes("1f319.svg")).toBe(false);
  await app.press("复制");
  await app.waitUntil(() => !!app.clipboard());
  expect(app.clipboard()).toBe("出发:stella_sora_148934:🌙归来");
  await app.press("例外");
  await app.press("资源");
  expect(app.texts().join("")).toContain("stella_sora_148934.gif");
  expect(app.texts().join("")).toContain("1f319.svg");
});

test("a nested timestamp copies its visible label through borders, motion, blur and ruby", async () => {
  const app = await open(entry, { platform: "windows", width: 980, height: 900, reducedMotion: true });
  await app.press("时间");
  for (const relative of ["刚刚", "1分钟前"]) {
    if (relative === "1分钟前") await app.press("过一分钟");
    const label = absoluteTime(1700000000000) + " (" + relative + ")";
    await app.waitFor("id:mfm-main >> text:" + label);
    expect(labels(app.accessibility("mfm-main")!)).toContain(
      "集合 " + [label, label, "模糊内容", label + "（しゅうごう）"].join(" · ")
    );
    const expected = "集合 " + [label, label, label, label].join(" · ");
    await app.press("复制选区");
    await app.waitFor("text:" + expected);
    await app.waitUntil(() => app.clipboard() === expected);
    expect(app.clipboard()).toBe(expected);
  }
});

test("a border preserves literal fallbacks, ruby bases and inline emoji in the native selection", async () => {
  const app = await open(entry, { platform: "windows", width: 980, height: 900, reducedMotion: true });
  await app.press("边框");
  expect(app.texts().join(" ")).toContain("$[font 营地]");
  expect(labels(app.accessibility("mfm-main")!)).toContain(
    "$[font 营地] 旅人（たびびと） $[img 0] :camp:（营） $[future 🌙]"
  );
  await app.press("复制选区");
  await app.waitUntil(() => !!app.clipboard());
  expect(app.clipboard()).toBe("$[font 营地] 旅人 $[img 0] :camp: $[future 🌙]");
});

test("short CJK ruby readings share their bases evenly without changing spoken or copied words", async () => {
  const app = await open(entry, { platform: "windows", width: 980, height: 900, reducedMotion: true });
  await app.press("对齐");
  const rect = (word: string) => app.layout("id:mfm-main >> text:" + word)!;
  for (const [word, reading] of [["星塔", "ほし"], ["旅人", "たび"]]) {
    const base = rect(word);
    for (let i = 0; i < reading.length; i++) {
      const glyph = rect(reading[i]);
      const center = base.x + (i + 0.5) * base.width / reading.length;
      expect(Math.abs(glyph.x + glyph.width / 2 - center)).toBeLessThan(1);
      expect(glyph.y).toBeLessThan(base.y);
    }
  }
  expect(app.texts()).toContain("AB");
  expect(labels(app.accessibility("mfm-main")!)).toEqual(["星塔（ほし） 旅人（たび） 山川（AB）"]);
  await app.press("复制选区");
  await app.waitUntil(() => !!app.clipboard());
  expect(app.clipboard()).toBe("星塔 旅人 山川");
});

test("MFM table exposes headers and data cells, selection retains the ruby base once", async () => {
  const app = await open(entry, { platform: "windows", width: 980, height: 900, reducedMotion: true });
  await app.press("表格");
  const table = "id:mfm-main >> role:table";
  await app.waitFor(table);
  expect(app.count(table + " >> role:row")).toBe(2);
  expect(app.count(table + " >> role:columnheader")).toBe(2);
  expect(app.count(table + " >> role:cell")).toBe(2);
  expect(app.accessibility(table + " >> role:columnheader[地点]")?.name).toBe("地点");
  expect(app.accessibility(table + " >> role:cell[東京（とうきょう）]")).toMatchObject({
    name: "東京（とうきょう）", children: [],
  });
  await app.press("复制选区");
  await app.waitUntil(() => !!app.clipboard());
  expect(app.clipboard()).toBe("日期\t地点\n今天\t東京");
});

test("ruby headers are announced once, interactive and mixed cells retain their controls", async () => {
  const app = await open(entry, { platform: "linux", width: 980, height: 900, reducedMotion: true });
  await app.press("注音表");
  const table = "id:mfm-main >> role:table";
  await app.waitFor(table);
  expect(app.accessibility(table + " >> role:columnheader[日付（ひづけ）]")).toMatchObject({
    name: "日付（ひづけ）", children: [],
  });
  await app.press(table + " >> role:cell >> id:mfm-mention-@traveler");
  await app.waitFor("text:http://localhost:3000/@traveler");
  await app.press(table + " >> role:cell >> text:查看地图详情", { position: { x: 12, y: 10 } });
  await app.waitFor("text:https://example.com/");
});

test("MFM visible rows share their AST and release it on recycling", async () => {
  const app = await open(entry, { platform: "windows", width: 980, height: 900, clock: {} });
  // The next finite sparkle starts before the previous one finishes.
  app.clock!.pause();
  await app.waitFor("统计");
  await app.press("统计");
  await app.waitFor("1/1/1/0");
  await app.press("动画");
  await app.waitFor("动画数 11");
  await app.setLifecycle("background");
  await app.press("动画");
  await app.waitFor("动画数 0");
  await app.setLifecycle("active");
  await app.press("动画");
  await app.waitFor("动画数 11");
  await app.press("收起窗口");
  await app.press("动画");
  await app.waitFor("动画数 0");
  await app.press("收起窗口");
  await app.press("动画");
  await app.waitFor("动画数 11");
  await app.press("缩放");
  expect(app.texts().join("\n")).toContain("(刚刚)");
  await app.press("切页");
  await app.press("动画");
  await app.waitFor("动画数 0");
  await app.press("过一分钟");
  expect(app.texts().join("\n")).toContain("(刚刚)");
  await app.press("切页");
  expect(app.texts().join("\n")).toContain("(1分钟前)");
  await app.press("动画");
  await app.waitFor("动画数 11");
  await app.press("统计");
  await app.waitFor("1/1/1/0");
  await app.press("更换");
  await app.press("统计");
  await app.waitFor("2/1/2/0");
  await app.press("卸载");
  await app.press("统计");
  await app.waitFor("2/0/2/0");
});

test("positive delays leave jitter and rainbow neutral, including while the composer covers a card", async () => {
  const app = await open("./MfmDelayProbe.tsx", { platform: "windows", width: 640, height: 400, clock: {} });
  app.clock!.pause();
  await app.press("挂载");
  const sample = async (ms: number) => {
    await app.clock!.runFor(ms);
    await app.press("读数");
    await app.clock!.runFor(18);
    return app.accessibility("phases")?.name ?? "";
  };
  const waiting = "等待/等待/等待";
  expect(await sample(300)).toBe(waiting);
  await app.press("遮挡");
  expect(await sample(1500)).toBe(waiting);
  await app.press("遮挡");
  expect(await sample(300)).toBe(waiting);
  const phase = async (ms: number) => {
    const values = (await sample(ms)).split("/").map(Number);
    expect(values).toEqual([values[0], values[0], values[0]]);
    return values[0];
  };
  const early = await phase(600);
  expect(early).toBeGreaterThan(5);
  expect(early).toBeLessThan(25);
  const late = await phase(1000);
  expect(late - early).toBeGreaterThan(47);
  expect(late - early).toBeLessThan(55);
  await app.press("遮挡");
  expect(Math.abs((await phase(1500)) - late)).toBeLessThan(4);
  await app.press("遮挡");
  expect((await phase(300)) - late).toBeGreaterThan(10);
});

test("a blurred composer backdrop parks native animation clocks and reuses the mounted tree", async () => {
  const app = await open(entry, { platform: "linux", width: 980, height: 900, clock: {} });
  app.clock!.pause();
  await app.waitFor("遮挡");
  await app.clock!.runFor(310);
  for (let i = 0; i < 3; i++) {
    await app.press("遮挡");
    await app.clock!.runFor(2000);
    await app.press("动画");
    await app.waitFor("动画数 0");
    await app.press("遮挡");
    await app.clock!.runFor(50);
    await app.press("动画");
    await app.waitFor("动画数 11");
    await app.press("统计");
    await app.waitFor("1/1/1/0");
  }
  await app.press("遮挡");
  await app.press("卸载");
  await app.press("遮挡");
  await app.clock!.runFor(3000);
  await app.press("动画");
  await app.waitFor("动画数 0");
  await app.press("统计");
  await app.waitFor("1/0/1/0");
});

test("MFM matches the MiSans weights for ruby, body and table without reparsing", async () => {
  const app = await open(entry, { platform: "windows", width: 980, height: 900, reducedMotion: true });
  await app.waitFor("とうきょう");
  const weight = (text: string) => app.spanStyle("id:mfm-main >> text:" + text).fontWeight;
  expect(weight("東京")).toBe(700);
  await app.press("字体");
  expect(weight("東京")).toBe(630);
  expect(weight("とうきょう")).toBe(380);
  expect(weight("携带")).toBe(630);
  expect(weight("雨伞")).toBe(380);
  expect(weight("0123")).toBe(400);
  expect(weight("BOLD")).toBe(700);
  await app.press("统计");
  await app.waitFor("1/1/1/0");
});

test("MFM headless native spans, interactions, accessibility and background", async () => {
  const app = await open(entry, { platform: "windows", width: 980, height: 900, reducedMotion: true });
  await app.waitFor("とうきょう");
  const text = app.texts().join("\n");
  expect(text).toContain("星塔");
  expect(text).toContain("找不到第 1 张插图");
  expect(text).toContain("let camp = true;");
  expect(text).toContain("钓竿");
  expect(app.spanStyle("id:mfm-main >> text:東京").fontWeight).toBe(700);
  expect(app.spanStyle("id:mfm-main >> text:钓竿").color).toBe("#00aaccff");
  const names = labels(app.accessibility("mfm-main")!);
  expect(names.filter(name => name.includes("とうきょう"))).toHaveLength(1);
  expect(names.join(" ")).toContain("旅人营地 · 東京（とうきょう） 与 星塔（せいとう）  🌙");
  expect(names.join(" ").includes("\ufffc")).toBe(false);
  await app.press("id:mfm-main >> id:mfm-mention-@traveler");
  await app.waitFor("text:http://localhost:3000/@traveler");
  await app.press("id:mfm-main >> text:营地链接");
  await app.waitFor("text:https://camp.stellasora.cafe/");
  await app.press("id:mfm-main >> text:点击");
  await app.waitFor("travel");
  await app.press("使用 Google 搜索");
  await app.waitFor("text:https://www.google.com/search?q=" + encodeURIComponent("星塔"));
  await app.press("动画");
  await app.waitFor("动画数 0");
  await app.setLifecycle("background");
  await app.setLifecycle("active");
  await app.press("更换");
  await app.press("选择");
  await app.waitFor("从旅人到:camp:");
});
