// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { LOCAL } from "../app/resources";
import { createShare, shareText } from "../camp/share";
import { shareDraft, shareTitle } from "./Share";

const other = { id: "guide", name: "向导", username: "guide", avatarUrl: "" };
const file = { id: "file1", type: "image/png", url: LOCAL + "/test.png", name: "test.png", isSensitive: false, thumbnailUrl: null };
const requests = (app: App, name: string) => app.requests().filter(req => req.url.endsWith("/api/client/" + name));
type Routes = NonNullable<Parameters<typeof launch>[0]>["routes"];
async function start(path: string, routes: Routes = {}) {
  const note = post(80, { text: "[打开入口](" + LOCAL + path + ")" });
  const app = await open("../../App.tsx", { ...launch({ width: 1000, height: 990, routes: {
    "notes/timeline": { body: [note] }, "notes/local-timeline": { body: [note] },
    "users/show": req => ({ body: JSON.parse(req.body!).userIds ? [other] : other }),
    "users/notes": { body: [] },
    ...routes,
  } }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  return app;
}
const enter = (app: App) => app.press("id:note-n80 >> text:打开入口 >> nth=1", { position: { x: 16, y: 10 } });

test("share follows the Web title and URL rules without applying remote account lookups", async () => {
  expect(shareTitle("/share?url=x")).toBe("分享");
  expect(shareTitle("/lookup?acct=y")).toBe("查找其他魔王");
  expect(shareTitle("/share/other")).toBe(undefined);
  expect(shareTitle("/preview")).toBe(undefined);
  expect(shareText(new URLSearchParams({ title: "营地", text: "营地  分享" }))).toBe("[ 营地 ]\n分享");
  expect(shareText(new URLSearchParams({ text: "出发", url: "https://example.com/旅行" })))
    .toBe("出发\nhttps://example.com/%E6%97%85%E8%A1%8C");
  expect(shareText(new URLSearchParams({ url: "没有协议" }))).toBe("没有协议");
  const api = createShare(async <T>() => { throw new Error("Request made"); });
  expect(await api.lookup(LOCAL + "/notes/n81", LOCAL)).toBe("/notes/n81");
  for (const uri of ["acct:guide@other.invalid", "https://other.invalid/notes/n81"]) {
    const result = await api.lookup(uri, LOCAL).catch(error => error.message);
    expect(result).toBe("Not a user");
  }
});

test("share prepares a scoped reply with inherited recipients, CW, local attachments and a quote", async () => {
  const reply = post(44, { user: other, userId: other.id, cw: "路书", visibility: "specified",
    visibleUserIds: [author.id, "camper2", "guide"] });
  const api = createShare(async <T>(endpoint: string, body?: object) => {
    const data = body as { noteId: string; fileId: string };
    if (endpoint === "drive/files/show" && data.fileId !== "file1") throw new Error("missing");
    return (endpoint === "drive/files/show" ? file : endpoint === "users/show" ? other :
      data.noteId === "n44" ? reply : post(78)) as T;
  });
  const seed = await api.prepare("/share?visibility=specified&localOnly=0&visibleAccts=%40guide&visibleUserIds=guide" +
    "&replyId=n44&renoteUri=" + encodeURIComponent(LOCAL + "/notes/n78") + "&fileIds=file1,bad,file1", LOCAL);
  const initial = shareDraft(seed, author, "public", true);
  expect(initial.visibleUserIds).toEqual(["guide", "camper2"]);
  expect(initial.visibility).toBe("specified");
  expect(initial.files).toEqual([file]);
  expect(initial.reply?.id).toBe("n44");
  expect(initial.quote?.id).toBe("n78");
  expect(initial.cw).toBe("路书");
  expect(initial.localOnly).toBe(true);
  expect(shareDraft({ ...seed, visibility: "public" }, author, "home", false).visibility).toBe("specified");
  expect(shareDraft({ ...seed, visibility: "public" }, author, "home", false).cw).toBe(null);
});

test("share sends only after pressing the fixed form and preserves an existing account draft", async () => {
  const path = "/share?" + new URLSearchParams({ title: "星塔", text: "一起出发", url: "https://example.com/",
    localOnly: "0", visibility: "specified", visibleAccts: "@guide", fileIds: "file1" });
  const app = await start(path, { "drive/files/show": { body: file } });
  await app.press("nav-compose");
  await app.waitFor("post-text");
  await app.type("post-text", "原有草稿");
  await app.press("post-close");
  await app.waitFor("note-n80");
  await enter(app);
  await app.waitFor("post-fixed");
  expect(app.value("post-text")).toBe("[ 星塔 ]\n一起出发\nhttps://example.com/");
  expect(app.shows("recipient-remove-guide")).toBe(true);
  expect(app.shows("remove-file1")).toBe(true);
  expect(requests(app, "notes/create")).toHaveLength(0);
  await app.press("post-send");
  await app.waitFor("share-posted");
  expect(requests(app, "notes/create")).toHaveLength(1);
  expect(JSON.parse(requests(app, "notes/create")[0].body!)).toEqual({
    visibility: "specified", text: "[ 星塔 ]\n一起出发\nhttps://example.com/",
    visibleUserIds: ["guide"], fileIds: ["file1"], localOnly: true,
  });
  await app.press("share-close");
  await app.waitFor("note-n80");
  await app.press("nav-compose");
  await app.waitFor("post-text");
  expect(app.value("post-text")).toBe("原有草稿");
  expect(requests(app, "notes/drafts/create")).toHaveLength(0);
});

test("share reply uses MFM mentions without copying the author, current user or literal code", async () => {
  const app = await start("/share?replyId=n44&visibility=public", {
    "notes/show": { body: post(44, { user: other, userId: other.id, text: "@guide @traveller **@other** `@code` @other",
      visibility: "followers" }) },
  });
  await enter(app);
  await app.waitFor("post-fixed");
  expect(app.value("post-text")).toBe("@other ");
  await app.press("post-send");
  await app.waitFor("share-posted");
  expect(JSON.parse(requests(app, "notes/create")[0].body!)).toMatchObject({
    replyId: "n44", visibility: "followers", text: "@other ", localOnly: true,
  });
});

test("lookup replaces the route with the matching local profile and back returns to the timeline", async () => {
  const app = await start("/lookup?acct=acct%3Aguide");
  const opened = app.openedUrls().slice();
  await enter(app);
  await app.waitFor("profile-card");
  await app.waitUntil(() => !app.shows("waiting-dialog"));
  expect(JSON.parse(requests(app, "users/show")[0].body!)).toMatchObject({ username: "guide" });
  expect(requests(app, "ap/show")).toHaveLength(0);
  await app.press("back");
  await app.waitFor("note-n80");
  expect(app.shows("lookup-page")).toBe(false);
  expect(app.openedUrls()).toEqual(opened);
});

test("lookup without a uri offers the original exit actions and sends no request", async () => {
  const app = await start("/lookup");
  await enter(app);
  await app.waitFor("lookup-done");
  expect(app.shows("share-close")).toBe(true);
  expect(requests(app, "users/show")).toHaveLength(0);
  await app.press("share-home");
  await app.waitFor("note-n80");
});
