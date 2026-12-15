// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { createComposer, payload, sameSubmission } from "../app/composer";
import { LOCAL } from "../app/resources";
import type { CampClient } from "../camp";

const noteLink = LOCAL + "/notes/n80";
const requests = (app: App, path: string) => app.requests().filter(req => req.url.endsWith("/api/client/" + path));
type Routes = NonNullable<Parameters<typeof launch>[0]>["routes"];
async function start(routes: Routes = {}) {
  const app = await open("../../App.tsx", { ...launch({ width: 1000, height: 950, routes }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await compose(app);
  return app;
}
async function compose(app: App) {
  await app.press("nav-compose");
  await app.waitFor("post-text");
}
async function quote(app: App) {
  await app.paste("post-text", { text: noteLink });
  await app.press("post-paste-quote-confirm");
  await app.waitFor("post-quote-attached");
}
async function body(app: App) {
  await app.waitUntil(() => requests(app, "notes/create").length === 1);
  return JSON.parse(requests(app, "notes/create")[0].body!);
}

test("cancel pastes at the saved selection without a lookup, and missing targets retain the original URL", async () => {
  const app = await start({ "notes/show": { status: 404, body: { error: { code: "NO_SUCH_NOTE" } } } });
  await app.type("post-text", "替换");
  await app.keyboard.press("Ctrl+A");
  await app.paste("post-text", { text: noteLink });
  await app.press("post-paste-quote-cancel");
  expect(app.value("post-text")).toBe(noteLink);
  expect(requests(app, "notes/show")).toHaveLength(0);
  await app.keyboard.press("Ctrl+A");
  await app.paste("post-text", { text: noteLink + "/" });
  await app.press("post-paste-quote-confirm");
  await app.waitUntil(() => app.value("post-text") === noteLink + "/");
  expect(app.shows("post-quote-attached")).toBe(false);
  expect(requests(app, "notes/show")).toHaveLength(1);
  await app.paste("post-text", { text: "https://example.invalid/notes/n80" });
  expect(app.shows("post-paste-quote-dialog")).toBe(false);
});

test("a pasted quote keeps the selection, attachments and ordinary draft, then submits only its target id", async () => {
  const app = await start();
  await app.paste("post-text", { files: ["assets/app-icon-512-v1.png"] });
  await app.waitFor("remove-image");
  await app.type("post-text", "替换");
  await app.keyboard.press("Ctrl+A");
  await quote(app);
  expect(app.value("post-text")).toBe("替换");
  await app.keyboard.press("a");
  expect(app.value("post-text")).toBe("a");
  await app.press("post-close");
  await compose(app);
  expect(app.shows("post-quote-attached")).toBe(true);
  expect(app.shows("remove-image")).toBe(true);
  expect(app.value("post-text")).toBe("a");
  await app.paste("post-text", { text: noteLink });
  expect(app.shows("post-paste-quote-dialog")).toBe(false);
  expect(requests(app, "notes/show")).toHaveLength(1);
  await app.press("post-send");
  expect(await body(app)).toMatchObject({ fileIds: ["image"], renoteId: "n80", text: "a" + noteLink });
});

test("a quote can be detached or submitted on its own", async () => {
  const app = await start();
  await quote(app);
  await app.press("post-quote-remove");
  expect(app.shows("post-quote-attached")).toBe(false);
  await quote(app);
  await app.press("post-send");
  const sent = await body(app);
  expect(sent.renoteId).toBe("n80");
  expect(sent.text).toBe(undefined);
});

test("the instant share composer keeps its link separate from the account draft", async () => {
  const note = post(80, { text: "[打开入口](" + LOCAL + "/share?text=test)" });
  const app = await start({ "notes/timeline": { body: [note] }, "notes/local-timeline": { body: [note] } });
  await app.type("post-text", "普通草稿");
  await app.press("post-close");
  await app.waitFor("note-n80");
  await app.press("id:note-n80 >> text:打开入口 >> nth=1", { position: { x: 16, y: 10 } });
  await app.waitFor("post-fixed");
  await quote(app);
  await app.press("post-send");
  await app.waitFor("share-posted");
  expect(await body(app)).toMatchObject({ text: "test", renoteId: "n80" });
  await app.press("nav-timeline");
  await app.waitFor("note-n80");
  await compose(app);
  expect(app.value("post-text")).toBe("普通草稿");
  expect(app.shows("post-quote-attached")).toBe(false);
});

test("the temporary author reads a pasted target, and a cancelled response cannot change another draft", async () => {
  const other = { ...author, id: "guide", username: "guide" };
  let released = 0;
  const editor = createComposer({
    account: () => author, client: () => { throw Error("unexpected primary client"); }, author: () => other,
    openAuthor: async () => ({ note: async () => post(80), dispose() { released++; } } as unknown as CampClient),
    maxLength: () => 3000, error() {}, enter() {}, leave() {}, posted() {},
  });
  const actions = editor.actions;
  actions.showComposer(post(81));
  actions.setPostAccount(other.id);
  actions.setText("回复");
  expect(await actions.pasteQuote("n80")).toBe(true);
  expect(actions.postAccount().id).toBe(other.id);
  expect(payload(actions.draft(), other.id)).toMatchObject({ replyId: "n81", renoteId: "n80", text: "回复" });
  expect(sameSubmission(post(82, { userId: other.id, text: "回复", replyId: "n81", renoteId: "n80" }),
    actions.draft(), other.id, 0)).toBe(true);
  actions.removePastedQuote();
  const controller = new AbortController();
  const pending = actions.pasteQuote("n80", controller.signal);
  controller.abort();
  actions.showComposer();
  expect(await pending).toBe(false);
  expect(actions.draft().quoteId).toBe(undefined);
  expect(released).toBe(2);
  editor.reset();
});
