// SPDX-License-Identifier: Apache-2.0

import { expect, test } from "nsh/test";
import { author, post } from "../../tests/fixtures";
import { CampError, type CampClient, type CreateNote, type DriveFile } from "../camp";
import { createPostActions } from "../camp/postActions";
import { pasteCells, spreadsheet, tableAt, tableSource } from "../features/ComposerText";
import { createComposer, payload, pollError, postText, sameSubmission } from "./composer";
import type { Draft } from "./model";

type Saved = { draft: Draft; verifyAfter: number };
const photo = (id: string): DriveFile => ({
  id, type: "image/png", name: id + ".png", url: "https://example.invalid/" + id, thumbnailUrl: null, isSensitive: false,
});
function gate<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { resolve, promise };
}
function fixture(changes: Partial<CampClient> = {}, choose?: () => Promise<File[]>) {
  const commits: CreateNote[] = [];
  const errors: string[] = [];
  const posted: string[] = [];
  const memory = new Map<string, Saved>();
  const client: Partial<CampClient> = {
    createNote: async input => { commits.push(input); return post(81); },
    ...changes,
  };
  const backend = { write: async (_state: Saved) => {} };
  const editor = createComposer({
    client: () => client as CampClient, account: () => author, maxLength: () => 3000, error: text => errors.push(text),
    enter() {}, leave() {}, posted: note => posted.push(note.id),
  }, choose, (origin, id) => {
    const key = origin + "/" + id;
    return {
      load: async () => memory.get(key) ?? null,
      save: async state => { await backend.write(state); memory.set(key, JSON.parse(JSON.stringify(state))); },
      clear: async () => { memory.delete(key); },
    };
  });
  const restore = (id = author.id) => editor.restore("https://example.invalid", { ...author, id });
  return { ...editor.actions, restore, beforeQuit: editor.beforeQuit, persist: editor.persist, backend, errors, commits, posted };
}

test("composer restores polls, pending tags, visibility and remapped image attachments per user", async () => {
  const editor = fixture();
  await editor.restore();
  editor.showComposer();
  editor.setVisibility("home");
  editor.setText("开头\n$[img 1]\n$[img 2]\n$[img 3]\n$[img 2]");
  editor.setCw("注意");
  editor.setPoll({ choices: ["日出", "日落"], multiple: true, expiredAfter: 60000 });
  editor.setHashtags("营地  #星空");
  editor.addDriveFiles([photo("a"), photo("b"), photo("a"), photo("c")]);
  editor.removeFile("b");
  expect(await editor.beforeQuit()).toBe(true);
  await editor.restore("other");
  expect(editor.draft().files).toHaveLength(0);
  await editor.restore();
  expect(editor.draft().files.map(file => file.id)).toEqual(["a", "c"]);
  expect(payload(editor.draft(), author.id)).toMatchObject({
    text: "开头\n$[img 1]\n\n$[img 2]\n#营地 #星空",
    cw: "注意", visibility: "home", fileIds: ["a", "c"],
    poll: { choices: ["日出", "日落"], multiple: true, expiredAfter: 60000 },
  });
  editor.discard();
  await editor.beforeQuit();
  await editor.restore();
  expect(editor.draft().files).toEqual([]);
  expect(editor.draft().text).toBe("");
});

test("drafts are independent for a post, a reply, a quote and each channel", async () => {
  const e = fixture();
  const target = post(28);
  const north = { id: "north", name: "北" };
  const south = { id: "south", name: "南" };
  await e.restore();
  e.showComposer();
  e.setText("普通发帖");
  const peer = { ...author, id: "guide", username: "guide" };
  e.showSpecified(peer);
  expect(e.draft().text).toBe("@guide ");
  e.setText("@guide 你好");
  e.showComposer(target);
  expect(e.draft().text).toBe("");
  e.setText("回复");
  e.showQuote(target);
  expect(e.draft().text).toBe("");
  e.setText("引用");
  e.showChannelComposer(north);
  e.setText("频道北");
  e.showChannelComposer(south);
  expect(e.draft().text).toBe("");
  e.setText("频道南");
  expect(await e.beforeQuit()).toBe(true);
  await e.restore();
  e.showComposer();
  expect(e.draft().text).toBe("普通发帖");
  e.showQuote(target);
  expect(e.draft().text).toBe("引用");
  e.discard();
  e.showChannelComposer(south);
  expect(e.draft().text).toBe("频道南");
  await e.send();
  expect(e.commits).toHaveLength(1);
  expect(e.commits[0].channelId).toBe("south");
  expect(await e.beforeQuit()).toBe(true);
  await e.restore();
  e.showQuote(target);
  expect(e.draft().text).toBe("");
  e.showChannelComposer(south);
  expect(e.draft().text).toBe("");
  e.showChannelComposer(north);
  expect(e.draft().text).toBe("频道北");
  e.showComposer(target);
  expect(e.draft().text).toBe("回复");
  e.showSpecified(peer);
  expect(e.draft().text).toBe("@guide 你好");
  e.showComposer();
  expect(e.draft().text).toBe("普通发帖");
  expect(e.errors).toHaveLength(0);
});

test("composer validates CW independently, counts final hashtags and admits valid poll-only notes", async () => {
  const editor = fixture();
  await editor.restore();
  editor.setText("旅".repeat(3000));
  editor.setCw("提示");
  expect(editor.canSend()).toBe(true);
  editor.setHashtags("营地");
  expect(editor.canSend()).toBe(false);
  editor.setText("正文");
  expect(postText(editor.draft())).toBe("正文 #营地");
  editor.setCw("预".repeat(101));
  expect(editor.canSend()).toBe(false);
  editor.setCw(" ");
  expect(editor.canSend()).toBe(false);
  editor.discard();
  editor.setPoll({ choices: ["A", " A "], multiple: false });
  expect(editor.canSend()).toBe(false);
  for (const choices of [["单个"], ["一", ""], ["一", "二".repeat(51)], Array.from({ length: 11 }, (_, i) => String(i))]) {
    expect(!!pollError({ choices, multiple: false })).toBe(true);
  }
  editor.setPoll({ choices: ["月", "星"], multiple: false });
  expect(editor.canSend()).toBe(true);
  await editor.send();
  expect(editor.commits).toHaveLength(1);
});

test("flushing a long note while closing creates one server draft and keeps newer edits in the next update", async () => {
  const first = gate<void>();
  const writes: { endpoint: string; body?: object }[] = [];
  const postActions = createPostActions(async <T>(endpoint: string, body?: object) => {
    writes.push({ endpoint, body });
    if (endpoint.endsWith("/create")) await first.promise;
    return { createdDraft: { id: "long" }, updatedDraft: { id: "long" } } as T;
  });
  const editor = fixture({ postActions });
  await editor.restore();
  editor.showComposer();
  editor.setText("星".repeat(499));
  await editor.persist();
  expect(writes).toHaveLength(0);
  editor.setText("星".repeat(500));
  await editor.persist();
  expect(editor.draftSaveState()).toBe("saving");
  editor.setText("旅".repeat(501));
  first.resolve();
  await editor.saveDraft();
  expect(writes.map(row => row.endpoint)).toEqual(["notes/drafts/create", "notes/drafts/update"]);
  expect(writes[1].body).toMatchObject({ draftId: "long", text: "旅".repeat(501), isActuallyScheduled: false });
  await editor.beforeQuit();
  await editor.restore();
  expect(editor.draft().serverDraftId).toBe("long");
  expect(editor.draft().text).toBe("旅".repeat(501));
});

test("composer waits for edits made during save, then refuses a restart on write failure", async () => {
  const editor = fixture();
  await editor.restore();
  const pause = gate<void>();
  const writes: string[] = [];
  editor.backend.write = async state => { writes.push(state.draft.text); if (writes.length === 1) await pause.promise; };
  editor.setText("一");
  const quitting = editor.beforeQuit();
  editor.setText("二");
  pause.resolve();
  expect(await quitting).toBe(true);
  expect(writes).toEqual(["一", "二"]);
  await editor.restore();
  expect(editor.draft().text).toBe("二");
  editor.backend.write = async () => { throw Error("locked"); };
  editor.setText("保留");
  expect(await editor.beforeQuit()).toBe(false);
  expect(editor.draft().text).toBe("保留");
  editor.backend.write = async () => {};
  expect(await editor.beforeQuit()).toBe(true);
  await editor.restore();
  expect(editor.draft().text).toBe("保留");
});

test("composer retains completed uploads and ignores a cancelled upload's late completion", async () => {
  const first = new File(["a"], "a.png");
  const second = new File(["b"], "b.png");
  const started = gate<void>();
  const last = gate<DriveFile>();
  let signal: AbortSignal | undefined;
  const editor = fixture({
    upload: async (file, cancel) => {
      if (file === first) return photo("a");
      signal = cancel;
      started.resolve();
      return last.promise;
    },
  }, async () => [first, second]);
  await editor.restore();
  editor.setText("继续编辑");
  const upload = editor.pickImages();
  await started.promise;
  expect(await editor.beforeQuit()).toBe(false);
  editor.cancelUpload();
  expect(signal?.aborted).toBe(true);
  last.resolve(photo("b"));
  await upload;
  expect(await editor.beforeQuit()).toBe(true);
  await editor.restore();
  expect(editor.draft().files).toEqual([photo("a")]);
  expect(editor.draft().text).toBe("继续编辑");
});

test("composer validates pasted bytes and never uploads a renamed non-image", async () => {
  const calls: File[] = [];
  const editor = fixture({ upload: async file => { calls.push(file); return photo("real"); } });
  await editor.restore();
  await editor.attachFiles([new File(["wrong"], "fake.png", { type: "image/png" })]);
  expect(calls).toHaveLength(0);
  expect(editor.errors.length).toBe(1);
  await editor.attachFiles([new File([new Uint8Array([255, 216, 255, 0])], "actual.png")]);
  expect(calls[0].type).toBe("image/jpeg");
  expect(editor.draft().files[0].id).toBe("real");
});

test("composer verifies uncertain poll submissions after restart without sending twice", async () => {
  let calls = 0, reads = 0;
  const sent = post(83, {
    text: "一 #营地", createdAt: new Date().toISOString(),
    poll: { choices: [{ text: "甲", votes: 2, isVoted: false }, { text: "乙", votes: 1, isVoted: false }], multiple: true },
  });
  const editor = fixture({
    createNote: async () => { calls++; throw new CampError("SUBMISSION_UNKNOWN"); },
    userNotes: async () => {
      if (++reads === 1) throw new CampError("NETWORK");
      return [sent];
    },
  });
  await editor.restore();
  editor.setText("一");
  editor.setHashtags("营地");
  editor.setPoll({ choices: ["甲", "乙"], multiple: true });
  expect(sameSubmission({ ...sent, poll: null }, editor.draft(), author.id, Date.now())).toBe(false);
  await editor.send();
  await editor.beforeQuit();
  await editor.restore();
  expect(editor.verifyPost()).toBe(true);
  await editor.send();
  expect(calls).toBe(1);
  expect(reads).toBe(2);
  expect(editor.posted).toEqual([sent.id]);
});

test("composer never repeats a successful send while its exit animation runs", async () => {
  const editor = fixture();
  await editor.restore();
  editor.setText("只发一次");
  const animation = gate<void>();
  const started = gate<void>();
  const first = editor.send(async () => { started.resolve(); await animation.promise; });
  await started.promise;
  expect(editor.canSend()).toBe(false);
  expect(await editor.beforeQuit()).toBe(false);
  await editor.send();
  animation.resolve();
  await first;
  expect(editor.commits).toHaveLength(1);
  expect(editor.draft().text).toBe("");
});

test("composer tables preserve rectangular data, sanitize separators and replace only the selected table", () => {
  const rows = spreadsheet("列一\t列二\r\n|[]\t星空\r\n")!;
  const filled = pasteCells([["起点"]], 1, 1, rows);
  expect(tableSource(filled)).toBe("$[table 起点||\n|列一|列二\n|｜［］|星空]");
  const text = "🌟 $[table A|B]\n$[table C|D\n$[spin 星]|月]";
  const found = tableAt(text, text.indexOf("星"))!;
  expect(text.slice(found.replace!.start, found.replace!.end)).toBe("$[table C|D\n$[spin 星]|月]");
  expect(tableAt(text, 0)).toBeNull();
  expect(spreadsheet("普通\n正文")).toBeNull();
});
