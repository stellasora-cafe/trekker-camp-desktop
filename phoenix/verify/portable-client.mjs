// SPDX-License-Identifier: Apache-2.0
// Run each checkpoint beside the unmodified ZIP client, never inside the application.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { localCamp } from "./local-camp.mjs";

const [folder, step, signed] = process.argv.slice(2);
const stages = ["prepare", "voted", "heart", "undo", "reply", "image", "notify", "read", "restored", "updated", "revoke", "revoked"];
const index = stages.indexOf(step);
assert(index >= 0 && process.platform === "win32");
const run = resolve(folder);
assert.match(basename(run), /^portable-ui-\d{13}$/);
const since = Number(basename(run).slice("portable-ui-".length));
assert(since <= Date.now() && Date.now() - since < 86400000);
const tag = String(since).slice(-6);
const journal = join(run, "operations.json");
const read = path => JSON.parse(readFileSync(path, "utf8"));
const state = existsSync(journal) ? read(journal) : { tag, checked: {} };
assert.equal(state.tag, tag);
assert.deepEqual(Object.keys(state.checked), stages.slice(0, index));
const { api, first, second, profile } = await localCamp(dirname(run));
const sessions = async () => (await api(first, "i/client-sessions")).filter(device =>
  !device.isCurrent && device.kind === "desktop" && device.name === "旅人营地 Phoenix" && Date.parse(device.createdAt) >= since);
const devices = await sessions();
const report = { devices: devices.length };
const save = () => writeFileSync(journal, JSON.stringify(state, null, 2));

if (step === "prepare") {
  assert(!state.parent && !devices.length);
  const { createdNote } = await api(second, "notes/create", {
    text: "今晚去哪里看星星？ 🌙\n$[ruby 星空 ほしぞら] **旅人们** $[jelly 一起出发吧] · " + tag,
    visibility: "public", localOnly: true, poll: { choices: ["港口", "山顶"], multiple: false },
  });
  state.parent = createdNote.id;
} else {
  assert(state.parent);
  if (step === "revoked") assert.equal(devices.length, 0);
  else {
    assert.equal(devices.length, 1);
    if (step === "voted") state.device = devices[0].id;
    assert.equal(devices[0].id, state.device);
  }
  const parent = await api(first, "notes/show", { noteId: state.parent });
  assert(parent.text.includes(tag) && parent.userId === second.id);
  assert.deepEqual(parent.poll.choices.map(option => option.votes), [0, 1]);
  assert(parent.poll.choices[1].isVoted);
  assert.equal(!!parent.myReaction, step === "heart");
  if (step === "reply" || step === "image") {
    const posts = await api(first, "users/notes", { userId: first.id, limit: 30, withReplies: true });
    const replies = posts.filter(note => note.replyId === state.parent && note.text === "好，等我一起！ · " + tag);
    assert.equal(replies.length, 1);
    if (step === "image") {
      const photos = posts.filter(note => note.text === "今夜的营地 🌙 · " + tag);
      assert.equal(photos.length, 1);
      const [photo] = photos;
      assert.equal(photo.visibility, "public");
      assert.equal(photo.files.length, 1);
      assert.equal(photo.files[0].name, "app-icon-192-v1.png");
      assert.equal(photo.files[0].type, "image/png");
      state.photo = photo.id;
    }
  }
  if (step === "notify") {
    if (!state.live) {
      state.live = (await api(second, "notes/create", {
        text: "出发啦！ · " + tag, visibility: "public", localOnly: true,
      })).createdNote.id;
      save();
    }
    if (!state.reacted) {
      await api(second, "notes/reactions/create", { noteId: state.photo, reaction: "🎉" });
      state.reacted = true;
      save();
    }
    for (let i = 0; i < 40; i++) {
      const inbox = await api(first, "i/notifications", { limit: 16, markAsRead: false });
      if (inbox.some(n => n.note?.id === state.photo && n.type === "reaction" && n.userId === second.id)) {
        report.received = true;
        break;
      }
      await delay(250);
    }
    assert(report.received);
  }
  if (step === "read") {
    assert.equal(profile.hasUnreadNotification, false);
    assert.equal(profile.unreadNotificationsCount ?? 0, 0);
  }
  const home = join(run, "Roaming/cafe.stellasora.camp.phoenix");
  const vault = join(home, "phoenix-vault");
  const files = readdirSync(vault);
  assert(files.every(file => /^[a-f0-9]{64}\.dat$/.test(file)));
  report.vault = files.length;
  const stored = [readFileSync(join(home, "storage.json")), ...files.map(file => readFileSync(join(vault, file)))];
  const markers = ["离线编辑", "あした", "月明かり", "Bearer ", first.token, second.token];
  report.plaintext = stored.some(buffer => markers.some(text => buffer.includes(text)));
  assert(!report.plaintext);
  if (step === "restored" || step === "updated") assert.equal(report.vault, 2);
  if (step === "updated") {
    const bytes = readFileSync(join(home, "updates/current.nshpkg"));
    assert(bytes.equals(readFileSync(signed)));
    report.signedBytes = bytes.length;
  }
  if (step === "revoke") {
    await api(first, "i/revoke-client-session", { sessionId: state.device });
    assert.equal((await sessions()).length, 0);
  }
  if (step === "revoked") assert.equal(report.vault, 1);
}
state.checked[step] = report;
save();
if (step === "revoked") writeFileSync(join(run, "zip-client.json"), JSON.stringify(state.checked, null, 2) + "\n");
console.log({ step, tag, parent: state.parent, ...report });
