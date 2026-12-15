// SPDX-License-Identifier: Apache-2.0

import { expect, test } from "nsh/test";
import { PhoenixMfm } from "phoenix-native";
import { absoluteTime, relativeTime } from "./time";
import { asText, borderShade, colorArg, copyText, emojiSource, flag, imageIndex, mentionTarget, mfmStats, notePresentation, paragraphLabel, previewNodes, ruby, safeTarget, seconds, tableRows, zoom } from "./mfm";

function fn(source: string) {
  const item = PhoenixMfm.parse(source, false)[0];
  if (item.kind !== "fn") throw new Error("Expected function in " + source);
  return item;
}

test("MFM preserves nested ruby, function arguments and plain text through QuickJS", () => {
  const before = mfmStats();
  const outer = fn("$[spin.left,speed=1s,speed=2.5s,delay=-0.5s $[ruby **東京** とうきょう] :camp:]");
  expect(outer.name).toBe("spin");
  expect(flag(outer, "left")).toBe(true);
  expect(seconds(outer, "speed", 10)).toBe(2500);
  expect(seconds(outer, "delay", 0)).toBe(-500);
  expect(copyText(outer.children, false)).toBe("東京 :camp:");
  const nested = outer.children[0];
  if (nested.kind !== "fn") throw new Error("Missing ruby");
  expect(ruby(nested.children).reading).toBe("とうきょう");
  expect(ruby(fn("$[ruby 旅人 たびびと]").children).reading).toBe("たびびと");
  expect(PhoenixMfm.parse("**旅人** :camp:", true)).toEqual([
    { kind: "text", text: "**旅人** " }, { kind: "emojiCode", text: "camp" },
  ]);
  const after = mfmStats();
  expect(after.parses - before.parses).toBe(3);
  expect(after.nodes).toBeGreaterThan(before.nodes);
  expect(after.parseUs).toBeGreaterThan(before.parseUs);
  expect(after.transferUs).toBeGreaterThan(before.transferUs);
});

test("MFM labels inline attachments from the visible nodes and keeps the copy channel distinct", () => {
  const opts = { origin: "http://localhost:3000" };
  const plain = PhoenixMfm.parse("早安 **旅人** $[fg.color=0088aa 一起出发]", false);
  const nodes = PhoenixMfm.parse("夜 $[bounce.speed=2s $[sparkle $[ruby 旅 たび]]] 🌙 :camp: @guide ?[地图](http://localhost:3000/notes/42) 终", false);
  const before = mfmStats().parses;
  expect(paragraphLabel(plain, false, opts)).toBe(undefined);
  expect(paragraphLabel(nodes, false, opts)).toBe("夜 旅（たび） 🌙 :camp: @guide 地图 终");
  expect(paragraphLabel(nodes, false, { ...opts, muted: () => true })).toBe(
    "夜 旅（たび） 已屏蔽的表情符号 已屏蔽的表情符号 @guide 地图 终"
  );
  expect(copyText(nodes, false)).toBe("夜 旅 🌙 :camp: @guide 地图 终");
  expect(mfmStats().parses).toBe(before);
});

test("MFM borders retain alpha on their shaded edges and nested font fallbacks stay literal", () => {
  for (const variant of ["inset", "outset", "groove", "ridge"]) {
    const border = fn("$[border.style=" + variant + ",width=3,color=f000 营地]");
    expect(borderShade(colorArg(border))).toBe("#8f000000");
  }
  expect(borderShade(colorArg(fn("$[border.color=0ff8 星]")))).toBe("#008f8f88");
  expect(borderShade(colorArg(fn("$[border.color=0ff 星]")))).toBe("#008f8f");
  const body = fn("$[border $[font 星] $[font.monospace 塔] $[font.unknown 营] $[unlisted 地]]");
  expect(copyText(body.children, false)).toBe("$[font 星] 塔 $[font 营] $[unlisted 地]");
});

test("MFM preserves an invalid timestamp's visible fallback through an inline box", () => {
  const badge = fn("$[border 出发 $[unixtime 未定]]");
  expect(copyText(badge.children, false)).toBe("出发 $[unixtime 未定]");
});

test("MFM converts all 20 node kinds and branch-specific fields", () => {
  const samples = [
    "> 旅人", "星塔 Search", "```rs\n123\n```", "\\[\nA\n\\]", "<center>雨</center>",
    "🌙", ":camp:", "**旅**", "<small>旅</small>", "<i>旅</i>", "~~旅~~", "`旅`", "\\(A\\)",
    "@a@local.test", "#营地", "<https://example.com>", "?[链接](https://example.com)",
    "$[tada 开心]", "<plain>**原样**</plain>", "旅人",
  ];
  const tree = samples.map(sample => PhoenixMfm.parse(sample, false)[0]);
  expect(tree.map(node => node.kind)).toEqual([
    "quote", "search", "blockCode", "mathBlock", "center",
    "unicodeEmoji", "emojiCode", "bold", "small", "italic", "strike", "inlineCode", "mathInline",
    "mention", "hashtag", "url", "link", "fn", "plain", "text",
  ]);
  expect(tree[2]).toMatchObject({ lang: "rs", text: "123" });
  expect(tree[13]).toMatchObject({ username: "a", host: "local.test", text: "@a@local.test" });
  expect(tree[15]).toMatchObject({ url: "https://example.com", brackets: true });
  expect(tree[16]).toMatchObject({ silent: true, url: "https://example.com" });
});

test("MFM table preserves nested content, attachment indices are one-based", () => {
  const rows = tableRows(fn("$[table 标题|代码\n**旅人**|`a|b`\n]").children);
  expect(rows.length).toBe(2);
  expect(rows[1].length).toBe(2);
  expect(copyText(rows[1][0], false)).toBe("旅人");
  expect(copyText(rows[1][1], false)).toBe("a|b");
  expect(imageIndex(fn("$[img 1]"))).toBe(1);
  expect(imageIndex(fn("$[img -1]"))).toBe(0);
  expect(imageIndex(fn("$[img **1**]"))).toBe(0);
});

test("MFM gallery excludes only rendered attachments and folds long notes safely", () => {
  const prepare = (post: string) => notePresentation(PhoenixMfm.parse(post, false), post);
  const { used, long } = prepare("$[img 1] $[img 1] $[fg.color=ff0 $[img 3]] `$[img 2]` <plain>$[img 4]</plain>");
  expect(Array.from(used)).toEqual([1, 3]);
  expect(long).toBe(false);
  expect(prepare("x".repeat(500) + "\n$[img 1]").long).toBe(false);
  expect(prepare("x".repeat(501)).long).toBe(true);
  expect(prepare("旅\n".repeat(9)).long).toBe(true);
  expect(prepare("https://a.dev https://b.dev https://c.dev https://d.dev").long).toBe(true);
  expect(prepare("https://a.dev https://b.dev https://c.dev ?[d](https://d.dev)").long).toBe(false);
  const content = PhoenixMfm.parse("**旅人营地** 远足\n$[img 1]", false);
  expect(copyText(previewNodes(content, 2), false)).toBe("旅人");
  expect(copyText(previewNodes(content, 1000, 1), false)).toBe("旅人营地 远足");
  const block = PhoenixMfm.parse("```rs\nfn main() {}\n```", false);
  expect(previewNodes(block, 4)).toEqual([{ kind: "blockCode", lang: "rs", text: "fn m" }]);
  expect(copyText(content, false)).toBe("旅人营地 远足\n1");
  expect(copyText(previewNodes([{ kind: "text", text: "旅🌙" }], 2), false)).toBe("旅");
});

test("MFM unixtime and note headers use the same local date and relative time", () => {
  const time = new Date(2026, 0, 1, 2, 3, 4).getTime();
  expect(absoluteTime(time)).toBe("2026/1/1 02:03:04");
  expect(absoluteTime("invalid")).toBe("没有");
  expect(relativeTime(time, time + 1000)).toBe("刚刚");
  expect(relativeTime(time, time + 11000)).toBe("11秒前");
  expect(relativeTime(time, time - 120000)).toBe("2分钟后");
  expect(relativeTime(time, time + 604800000)).toBe("1周前");
  expect(relativeTime(time, time - 3 * 31536000000)).toBe("3年后");
});

test("MFM emoji keeps signed resource URLs and requests still frames only for motion", () => {
  const origin = "https://camp.stellasora.cafe";
  const png = "/client-assets/camp/emojis/stella-sora/stella_sora_3.png?revision=3";
  const gif = "/client-assets/camp/emojis/stella-sora/stella_sora_3.gif";
  expect(emojiSource(":camp@.:", origin)).toBe(origin + "/emoji/camp.webp");
  expect(emojiSource(":camp:", origin, undefined, "local.test")).toBe(origin + "/emoji/camp%40local.test.webp");
  expect(emojiSource(":stella_sora_3:", origin, png, null, true)).toBe(origin + png);
  expect(emojiSource(":stella_sora_3:", origin, gif)).toBe(origin + gif);
  expect(emojiSource(":stella_sora_3:", origin, gif, null, true)).toBe(origin + "/emoji/stella_sora_3.webp?static=1");
  expect(emojiSource(":camp:", origin, "file:///bad")).toBe(origin + "/emoji/camp.webp");
});

test("MFM canonical mentions use the site's avatar endpoint and keep the local port", () => {
  const origin = "http://localhost:3000";
  const local = mentionTarget(origin, "旅人");
  expect(local.account).toBe("@旅人");
  expect(local.href).toBe(origin + "/@旅人");
  expect(local.avatar).toBe(origin + "/avatar/@旅人@localhost:3000");
  expect(mentionTarget(origin, "camp", "LOCALHOST:3000").account).toBe("@camp");
  expect(mentionTarget(origin, "camp", "other.test").href).toBe(origin + "/@camp@other.test");
});

test("MFM validates links, colors, timings and zoom depth", () => {
  const origin = "https://camp.stellasora.cafe";
  expect(safeTarget("/tags/abc", origin)).toBe(origin + "/tags/abc");
  expect(safeTarget("file:///tmp/data", origin)).toBe(undefined);
  expect(safeTarget("https://a:b@local.test", origin)).toBe(undefined);
  expect(colorArg(fn("$[fg.color=0ac 旅人]"))).toBe("#00aacc");
  expect(colorArg(fn("$[bg.color=nope 旅人]"))).toBe("#ff0000");
  expect(seconds(fn("$[shake.speed=2ms 雨]"), "speed", 500)).toBe(500);
  expect(zoom("x3", 0)).toBe(4);
  expect(zoom("x4", 1)).toBe(3.5);
  expect(zoom("x2", 2)).toBe(1);
  expect(asText("な morning", true)).toBe("にゃ mornyan");
  expect(asText("a\r\nb", false, true)).toBe("a b");
});

test("MFM budget fallback keeps all source text and records a counter", () => {
  const long = "🌟".repeat(20001);
  const before = mfmStats();
  expect(PhoenixMfm.parse(long, false)).toEqual([{ kind: "text", text: long }]);
  expect(mfmStats().fallbacks).toBe(before.fallbacks + 1);
});
