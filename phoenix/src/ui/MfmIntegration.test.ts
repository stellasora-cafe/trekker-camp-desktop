// SPDX-License-Identifier: Apache-2.0

import { expect, open, test } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import type { DriveFile, Note } from "../camp";

const file = (id: string, sensitive = false): DriveFile => ({
  id, name: id + ".png", url: "http://localhost:3000/" + id + ".png", thumbnailUrl: null,
  type: "image/png", isSensitive: sensitive, properties: { width: 500, height: 220 },
});

async function read(card: Note, platform: "windows" | "macos" | "linux" = "windows") {
  const app = await open("../../App.tsx", launch({
    platform, routes: {
      "notes/timeline": { body: [card] },
      "notes/local-timeline": { body: [card] },
      "notes/show": { body: card },
      "users/show": { body: { id: "guide", name: "向导", username: "guide", avatarUrl: "" } },
      "users/notes": { body: [] },
    },
  }));
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  return app;
}

for (const platform of ["windows", "macos", "linux"] as const) {
  test("MFM headless " + platform + " nested note spans, links and reaction permissions", async () => {
    const app = await read(post(80, {
      text: "$[ruby **東京** とうきょう] $[spin.speed=3s $[fg.color=08a 旅人]] [查看营地](https://camp.stellasora.cafe/) 🌙",
      reactionAcceptance: "likeOnly",
    }), platform);
    expect(app.spanStyle("id:note-n80 >> text:東京").fontWeight).toBe(700);
    expect(app.spanStyle("id:note-n80 >> text:旅人").color).toBe("#0088aaff");
    await app.press("mfm-emoji-🌙");
    await app.waitFor("mfm-emoji-copy");
    expect(app.shows("mfm-emoji-react")).toBe(false);
    await app.press("mfm-emoji-copy");
    await app.waitUntil(() => app.clipboard() === "🌙");
    expect(app.requests().filter(req => req.url.endsWith("/notes/reactions/create"))).toHaveLength(0);
    await app.press("id:note-n80 >> text:查看营地");
    expect(app.openedUrls()).toContain("https://camp.stellasora.cafe/");
    expect(app.requests().filter(req => req.url.endsWith("/notes/show"))).toHaveLength(0);
  });
}

test("MFM reveals annotations only on disclosure and keeps nested actions accessible", async () => {
  const app = await read(post(80, {
    cw: "路书", text: "夜 $[bounce $[sparkle $[ruby 旅 たび]] @guide] $[blur $[ruby 星 ほし]] :camp:",
  }));
  const label = "夜 旅（たび） @guide 模糊内容 :camp:";
  expect(app.shows("id:note-n80 >> label:" + label)).toBe(false);
  await app.press("cw-n80");
  await app.waitFor("id:note-n80 >> label:" + label);
  expect(app.accessibility("mfm-mention-@guide")?.label).toBe("@guide");
  const note = () => JSON.stringify(app.accessibility("note-n80"));
  expect(note().includes("ほし")).toBe(false);
  await app.hover("id:note-n80 >> label:模糊内容");
  await app.waitFor("id:note-n80 >> label:星（ほし）");
  await app.hover("cw-n80");
  await app.waitUntil(() => !note().includes("ほし"));
  await app.press("id:mfm-emoji-:camp:");
  await app.press("mfm-emoji-mute");
  await app.press("emoji-mute-confirm");
  await app.waitFor("id:note-n80 >> label:" + label.replace(":camp:", "已屏蔽的表情符号"));
  expect(app.accessibility("id:mfm-emoji-:camp:")?.label).toBe("已屏蔽的表情符号");
  await app.press("id:mfm-emoji-:camp:");
  await app.press("mfm-emoji-unmute");
  await app.press("emoji-mute-confirm");
  await app.waitFor("id:note-n80 >> label:" + label);
  await app.press("cw-n80");
  expect(note().includes("たび")).toBe(false);
});

test("the composer's nested font and border keep the same annotated emoji label after posting", async () => {
  const app = await read(post(80));
  await app.press("nav-compose");
  await app.waitFor("post-text");
  const text = "营地 $[ruby :camp: たび] 🌙";
  await app.type("post-text", text);
  for (const decoration of ["font", "border"]) {
    await app.keyboard.press("Ctrl+A");
    await app.press("post-more");
    await app.press("post-mfm");
    await app.press("post-mfm-" + decoration);
  }
  const source = "$[border $[font " + text + "]]";
  expect(app.value("post-text")).toBe(source);
  await app.press("post-more");
  await app.press("post-preview");
  const label = "$[font 营地 :camp:（たび） 🌙]";
  await app.waitFor("label:" + label);
  await app.press("post-send");
  await app.waitFor("id:note-n82 >> label:" + label);
  const sent = app.requests().filter(req => req.url.endsWith("/notes/create"));
  expect(sent).toHaveLength(1);
  expect(JSON.parse(sent[0].body!).text).toBe(source);
  await app.press("id:note-n82 >> id:mfm-emoji-:camp:");
  await app.press("mfm-emoji-copy");
  await app.waitUntil(() => app.clipboard() === ":camp:");
});

test("MFM styles bare URLs, shows local paths and opens the original link", async () => {
  const href = "https://example.com:8443/a%20b?q=%E8%90%A5%E5%9C%B0#stars";
  const app = await read(post(80, { text: "<" + href + "> <http://localhost:3000/notes/42>" }));
  const display = "https://example.com:8443/a b?q=营地#stars";
  const text = app.texts().find(line => line.includes(display)) ?? "";
  expect(text).toContain(display);
  expect(text).toContain("notes/42");
  expect(text.includes("localhost:3000/notes/42")).toBe(false);
  // The inline spans precede any matching text in the link preview.
  expect(app.spanStyle("id:note-n80 >> text:example.com >> nth=0").fontWeight).toBe(700);
  expect(app.spanStyle("id:note-n80 >> text:#stars >> nth=0").italic).toBe(true);
  // Press the hostname in the text run. The enclosing line also contains an external-link icon and a second URL.
  await app.press("id:note-n80 >> text:" + display, { position: { x: 88, y: 10 } });
  expect(app.openedUrls()).toContain(href);
  expect(app.requests().filter(req => req.url.endsWith("/notes/show"))).toHaveLength(0);
});

test("MFM mentions distinguish the signed-in user, keep an avatar and open the account", async () => {
  const app = await read(post(80, { text: "出发 @Traveller 带上 @guide" }));
  const mine = "id:mfm-mention-@Traveller";
  const guide = "id:mfm-mention-@guide";
  await app.waitFor(mine);
  expect(app.accessibility(mine)?.label).toBe("@Traveller");
  const color = (id: string, name: string) => app.spanStyle(id + " >> text:" + name).color;
  expect(color(mine, "@Traveller")).toBe("#d2577aff");
  expect(color(guide, "@guide")).toBe("#087f85ff");
  await app.setColorScheme("dark");
  expect(color(mine, "@Traveller")).toBe("#f29bb0ff");
  expect(color(guide, "@guide")).toBe("#3cc6cbff");
  await app.press(guide);
  await app.waitFor("profile-card");
  expect(app.openedUrls()).toEqual(["http://localhost:3000/client-auth/demo"]);
  const request = app.requests().find(req => req.url.endsWith("/users/show"));
  expect(JSON.parse(request!.body!)).toEqual({ username: "guide" });
  await app.press("back");
  await app.waitFor(guide);
  expect(app.requests().filter(req => req.url.endsWith("/notes/show"))).toHaveLength(0);
});

test("MFM mentions show initials if the avatar endpoint fails after expanding a warning", async () => {
  const app = await read(post(80, { cw: "路书", text: "向 @guide 问好" }));
  await app.failImages("http://localhost:3000/avatar/@guide@localhost:3000");
  await app.press("cw-n80");
  await app.waitFor("id:mfm-mention-@guide >> text:G");
  expect(app.accessibility("mfm-mention-@guide")?.label).toBe("@guide");
  expect(app.layout("mfm-mention-@guide")!.height).toBeGreaterThan(28);
});

test("MFM headless Phoenix card gates media, embeds once and reacts via an emoji", async () => {
  const app = await read(post(80, {
    cw: "出发前", text: "$[ruby 東京 とうきょう] 🌙\n$[img 1]", files: [file("inside", true), file("gallery")],
    user: { ...author, name: "**原样昵称**" },
  }));
  expect(app.shows("とうきょう")).toBe(false);
  expect(app.shows("media-inside")).toBe(false);
  expect(app.shows("media-gallery")).toBe(false);
  await app.press("cw-n80");
  await app.waitFor("とうきょう");
  expect(app.texts().join("\n")).toContain("**原样昵称**");
  expect(app.count("media-inside")).toBe(1);
  expect(app.count("media-gallery")).toBe(1);
  expect(app.shows("点击以显示")).toBe(true);
  await app.press("mfm-emoji-🌙");
  await app.waitFor("mfm-emoji-react");
  await app.press("mfm-emoji-react");
  const requests = app.requests().filter(req => req.url.endsWith("/notes/reactions/create"));
  expect(requests).toHaveLength(1);
  expect(JSON.parse(requests[0].body!)).toMatchObject({ noteId: "n80", reaction: "🌙" });
});

test("MFM local custom emoji remains copyable after reacting, including in a warning", async () => {
  const app = await read(post(80, { cw: "看见 :camp:", text: "看见 :night:", myReaction: "🌙" }));
  for (const opened of [false, true]) {
    if (opened) await app.press("cw-n80");
    const code = opened ? ":night:" : ":camp:";
    await app.press("id:mfm-emoji-" + code);
    await app.waitFor("mfm-emoji-copy");
    expect(app.shows("mfm-emoji-react")).toBe(false);
    await app.press("mfm-emoji-copy");
    await app.waitUntil(() => app.clipboard() === code);
  }
  expect(app.requests().filter(req => req.url.endsWith("/notes/reactions/create"))).toHaveLength(0);
});

test("MFM local reader can use custom reactions on likeOnlyForRemote notes", async () => {
  const app = await read(post(80, { text: "营火 :camp:", reactionAcceptance: "likeOnlyForRemote" }));
  await app.press("id:mfm-emoji-:camp:");
  await app.press("mfm-emoji-react");
  const requests = app.requests().filter(req => req.url.endsWith("/notes/reactions/create"));
  expect(requests).toHaveLength(1);
  expect(JSON.parse(requests[0].body!)).toMatchObject({ noteId: "n80", reaction: ":camp:" });
});

test("MFM guest custom emoji opens authentication without creating a reaction", async () => {
  const app = await open("../../App.tsx", launch({
    height: 1400, routes: { "notes/local-timeline": { body: [post(80, { text: "营火 :camp:" })] } },
  }));
  await app.waitFor("id:mfm-emoji-:camp:");
  await app.press("id:mfm-emoji-:camp:");
  await app.press("mfm-emoji-react");
  await app.waitFor("reply-n80");
  expect(app.requests().filter(req => req.url.endsWith("/client-auth/start"))).toHaveLength(1);
  expect(app.requests().filter(req => req.url.endsWith("/notes/reactions/create"))).toHaveLength(0);
});

test("MFM headless Phoenix card mounts a late image only after expanding a long note", async () => {
  const app = await read(post(80, {
    text: "旅".repeat(1001) + "\n$[img 1]", files: [file("late", true)],
  }));
  await app.waitFor("cw-n80");
  expect(app.shows("media-late")).toBe(false);
  await app.press("cw-n80");
  await app.waitFor("media-late");
  expect(app.count("media-late")).toBe(1);
});
