// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import type { CampClient, Note } from "../camp";
import { createComposer } from "../app/composer";
import { fetchThread } from "./NoteDetailThreads";

const peer = { ...author, id: "reader", username: "reader", name: "访客" };
const requests = (app: App, path: string) => app.requests().filter(req => req.url.endsWith("/api/client/" + path));
const body = (app: App, path: string) => JSON.parse(requests(app, path).at(-1)!.body!);
async function openNote(note: Note, routes: NonNullable<Parameters<typeof launch>[0]>["routes"], width = 1440) {
  const list = { body: [note] };
  const app = await open("../../App.tsx", { ...launch({ width, height: 1140, routes: {
    "notes/timeline": list, "notes/local-timeline": list, "notes/show": { body: note }, "notes/replies": { body: [] }, ...routes,
  } }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-" + note.id);
  await app.press("note-" + note.id);
  await app.waitFor("detail");
  return app;
}

test("fixed detail waits for a delayed receipt across release and reopen without replaying a draft", async () => {
  let finish!: (note: Note) => void;
  const receipt = new Promise<Note>(resolve => { finish = resolve; });
  let writes = 0;
  const posted: string[] = [];
  const api = { createNote() { writes++; return receipt; } } as unknown as CampClient;
  const main = createComposer({ account: () => author, client: () => api, maxLength: () => 3000,
    enter() {}, leave() {}, error() {}, posted(note) { posted.push(note.id); } });
  const original = post(80);
  const first = main.actions.inlineReply(original);
  first.setText("等待回执");
  await main.persist();
  const sending = first.send();
  first.release();
  const again = main.actions.inlineReply(original);
  expect(again.sending()).toBe(true);
  expect(again.canSend()).toBe(false);
  again.release();
  finish(post(90, { replyId: "n80" }));
  await sending;
  const after = main.actions.inlineReply(original);
  expect(after.draft().text).toBe("");
  expect(posted).toEqual(["n90"]);
  expect(writes).toBe(1);
  after.release();
  main.reset();
});

test("fixed detail replies stay targeted after posting and keep the footer modal draft separate", async () => {
  const app = await openNote(post(80, { user: peer, userId: peer.id, visibility: "home" }), {}, 900);
  await app.waitFor("detail-reply");
  await app.type("post-text", "原位回复");
  await app.press("reply-n80");
  await app.waitFor("post-dialog");
  expect(app.value("post-text")).toBe("");
  await app.type("post-text", "弹窗草稿");
  await app.press("post-close");
  await app.waitFor("detail-reply");
  expect(app.value("post-text")).toBe("原位回复");
  await app.press("post-send");
  await app.waitUntil(() => requests(app, "notes/create").length === 1 && app.value("post-text") === "");
  expect(body(app, "notes/create")).toMatchObject({ replyId: "n80", text: "原位回复", visibility: "home" });
  await app.type("post-text", "连续回复");
  await app.press("post-send");
  await app.waitUntil(() => requests(app, "notes/create").length === 2 && app.value("post-text") === "");
  expect(body(app, "notes/create").replyId).toBe("n80");
  await app.press("reply-n80");
  await app.waitFor("post-dialog");
  expect(app.value("post-text")).toBe("弹窗草稿");
});

test("fixed detail replies follow the displayed note and restore each target independently", async () => {
  const root = post(1);
  const subject = post(80, { replyId: root.id, reply: root });
  const app = await openNote(subject, {
    "notes/show": req => ({ body: JSON.parse(req.body!).noteId === root.id ? root : subject }),
  });
  await app.waitFor("detail-reply");
  await app.type("post-text", "子帖");
  await app.press("detail-parent-n1");
  await app.waitFor("note-n1");
  await app.waitFor("detail-reply");
  expect(app.value("post-text")).toBe("");
  await app.type("post-text", "父帖");
  await app.press("back");
  await app.waitFor("detail-parent-n1");
  expect(app.value("post-text")).toBe("子帖");
  await app.press("post-send");
  await app.waitUntil(() => requests(app, "notes/create").length === 1);
  expect(body(app, "notes/create")).toMatchObject({ replyId: "n80", text: "子帖" });
});

test("fixed detail and the post widget do not change one another's text or reply target", async () => {
  const key = JSON.stringify(["phoenix", "http://localhost:3000", "desktop", author.id]);
  const options = launch({ width: 1440, height: 1140 });
  const app = await open("../../App.tsx", { ...options, reducedMotion: true,
    storage: { ...options.storage, [key]: JSON.stringify({ widgets: ["postForm"] }) } });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.type("id:mkw-postForm >> id:post-text", "普通发帖");
  await app.press("note-n80");
  await app.waitFor("detail-reply");
  await app.type("id:detail-reply >> id:post-text", "详情回复");
  await app.press("id:mkw-postForm >> id:post-send");
  await app.waitUntil(() => requests(app, "notes/create").length === 1);
  expect(body(app, "notes/create").text).toBe("普通发帖");
  expect(body(app, "notes/create").replyId).toBe(undefined);
  expect(app.value("id:detail-reply >> id:post-text")).toBe("详情回复");
  await app.press("id:detail-reply >> id:post-send");
  await app.waitUntil(() => requests(app, "notes/create").length === 2);
  expect(body(app, "notes/create")).toMatchObject({ replyId: "n80", text: "详情回复" });
});

test("a note follows its parent chain and returns from the selected parent with its original tab", async () => {
  const root = post(1);
  const parent = post(2, { replyId: root.id });
  const subject = post(80, { replyId: parent.id, reply: parent });
  const app = await openNote(subject, {
    "notes/conversation": { body: [root] }, "notes/renotes": { body: [] },
    "notes/show": req => ({ body: JSON.parse(req.body!).noteId === root.id ? root : subject }),
  });
  await app.waitFor("detail-parent-n1");
  expect(app.shows("detail-parent-n2")).toBe(true);
  expect(body(app, "notes/conversation")).toMatchObject({ noteId: "n2", limit: 10, offset: 0 });
  await app.press("detail-tab-renotes");
  await app.waitUntil(() => requests(app, "notes/renotes").length === 1);
  await app.press("detail-parent-n1");
  await app.waitFor("note-n1");
  await app.press("back");
  await app.waitFor("detail-parent-n2");
  await app.waitUntil(() => requests(app, "notes/renotes").length === 2);
  expect(body(app, "notes/show").noteId).toBe("n80");
});

test("thread previews three oldest replies, expands in place, skips quote-only children and collapses", async () => {
  const comment = post(81, { replyId: "n80", repliesCount: 3 });
  const nested = post(82, { replyId: comment.id, repliesCount: 1 });
  const branch = [post(84, { replyId: comment.id }), post(83, { replyId: comment.id }), nested,
    post(88, { renoteId: comment.id, renote: comment })];
  const leaf = post(85, { replyId: nested.id, reply: nested });
  const app = await openNote(post(80), {
    "notes/replies": { body: [comment] },
    "notes/children": req => ({ body: JSON.parse(req.body!).noteId === comment.id ? branch : [leaf] }),
  });
  await app.waitFor("共 4 条回复，点击查看");
  expect(app.shows("note-n82")).toBe(true);
  expect(app.shows("note-n85")).toBe(false);
  expect(app.shows("note-n88")).toBe(false);
  await app.press("thread-toggle-n81");
  await app.waitFor("note-n85");
  await app.press("thread-toggle-n81");
  await app.waitUntil(() => !app.shows("note-n85"));
  expect(requests(app, "notes/children")).toHaveLength(2);
  expect(body(app, "notes/children")).toEqual({ noteId: "n82", limit: 100 });
});

test("reaction details use the selected local emoji key, with separate pure reposts and quotations", async () => {
  const note = post(80, { reactions: { ":star@.:": 1, "❤": 1 }, reactionCount: 2 });
  const app = await openNote(note, {
    "notes/reactions": req => ({ body: [{ id: "reaction", type: JSON.parse(req.body!).type, user: peer }] }),
    "notes/renotes": { body: [post(100, { text: null, renote: note, renoteId: note.id }),
      post(101, { renote: note, renoteId: note.id, text: "引用" })] },
  }, 900);
  await app.press("detail-tab-reactions");
  await app.waitFor("detail-reaction-0");
  expect(requests(app, "notes/reactions")).toHaveLength(0);
  await app.press("detail-reaction-0");
  await app.waitFor("detail-person-reaction");
  expect(body(app, "notes/reactions")).toEqual({ noteId: "n80", limit: 10, type: ":star@.:" });
  await app.press("detail-reaction-1");
  await app.waitUntil(() => requests(app, "notes/reactions").length === 2);
  expect(body(app, "notes/reactions").type).toBe("❤");
  await app.press("detail-tab-renotes");
  await app.waitFor("detail-person-n100");
  await app.waitFor("note-n101");
  expect(body(app, "notes/renotes")).toEqual({ noteId: "n80", limit: 10 });
  expect(requests(app, "notes/reactions/create")).toHaveLength(0);
  await app.press("detail-tab-replies");
  await app.waitFor("还没有回复");
  expect(app.shows("note-n101")).toBe(false);
});

test("detail loads linked clips and adjacent notes with scoped channel and author cursors", async () => {
  const note = post(80, { channelId: "c1", clippedCount: 1 });
  const app = await openNote(note, {
    "notes/clips": { body: [{ id: "clip1", name: "笔记", user: peer, userId: peer.id, isPublic: true }] },
    "users/notes": { body: [post(79)] }, "channels/timeline": { body: [post(81)] },
  });
  await app.waitFor("detail-clip-clip1");
  expect(body(app, "notes/clips")).toEqual({ noteId: "n80" });
  await app.press("detail-newer-channel");
  await app.waitFor("detail-newer-note-n81");
  expect(body(app, "channels/timeline")).toEqual({ channelId: "c1", sinceId: "n80", limit: 10 });
  await app.press("detail-older-user");
  await app.waitFor("detail-older-note-n79");
  expect(body(app, "users/notes")).toEqual({ userId: author.id, untilId: "n80", limit: 10 });
});

test("thread traversal caps nested replies and stops requesting when the host row is released", async () => {
  let pages = 0;
  const read = async (parent: string) => {
    const start = 100 * pages++;
    return Array.from({ length: 100 }, (_, i) => post(501 - i - start, { replyId: parent }));
  };
  const replies = await fetchThread("root", read);
  expect(replies).toHaveLength(300);
  expect(replies[0].id).toBe("n202");
  expect(pages).toBe(3);
  let active = true;
  const detached = await fetchThread("root", async id => { active = false; return read(id); }, () => active);
  expect(detached).toHaveLength(0);
  expect(pages).toBe(4);
});
