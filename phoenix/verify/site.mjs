// SPDX-License-Identifier: Apache-2.0
// This test only writes to the private, isolated localhost fixture.
import { readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { localCamp } from "./local-camp.mjs";

const [dir, lab, cli] = process.argv.slice(2).map(p => resolve(p));
const { base, api, first, second, profile } = await localCamp(lab);
const { chromium } = createRequire(join(lab, "site/packages/frontend/package.json"))("@playwright/test");
async function authorize(file) {
  const id = /^pending-([a-f0-9-]{36})\.png$/.exec(file)?.[1];
  assert(id);
  renameSync(join(dir, file), join(dir, "live-waiting.png"));
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1120, height: 800 },
      locale: "zh-CN", colorScheme: "light", serviceWorkers: "block" });
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      return url.origin === base || ["data:", "blob:"].includes(url.protocol) ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.addInitScript(user => {
      if (location.origin === "http://localhost:3000") localStorage.setItem("account", JSON.stringify(user));
    }, { ...profile, token: first.token });
    await page.goto(base + "/client-auth/" + id);
    await page.locator("#client-auth-title").waitFor();
    const next = page.locator("button").filter({ hasText: "继续" }).first();
    await next.waitFor();
    await page.locator('label[for^="account-"]').first().click();
    await next.click();
    const allow = page.locator("button").filter({ hasText: "允许" }).first();
    await allow.waitFor();
    await page.screenshot({ path: join(dir, "live-approval.png") });
    const response = page.waitForResponse(r => r.url() === base + "/api/client-auth/approve");
    await allow.click();
    assert.equal((await response).status(), 204);
  } finally { await browser.close(); }
}
const channelName = "Phoenix 测试频道";
const channel = (await api(second, "channels/owned", { limit: 20 })).find(c => c.name === channelName)
  ?? await api(second, "channels/create", { name: channelName, description: "本机营地 · 频道时间线" });
assert.match(channel.id, /^[\da-zA-Z_-]+$/);
assert.match(second.id, /^[\da-zA-Z_-]+$/);
const history = await api(first, "channels/timeline", { channelId: channel.id, limit: 10 });
for (let i = history.length; i < 10; i++) {
  await api(second, "notes/create", { channelId: channel.id, text: "频道阅读测试 · " + i, visibility: "public", localOnly: true });
}
if (!(await api(first, "channels/show", { channelId: channel.id })).isFollowing) {
  await api(first, "channels/follow", { channelId: channel.id });
}
const mark = "Phoenix " + Date.now();
const { createdNote: parent } = await api(second, "notes/create", {
  text: "旅人们晚上好！ $[ruby 星空 ほしぞら] **一起去看星星吧** 🌙\n" + mark, visibility: "public", localOnly: true,
  poll: { choices: ["雾海灯塔", "天文台"], multiple: false },
});
assert.match(parent.id, /^[\da-zA-Z_-]+$/);
const src = readFileSync(join(dir, "verify/site.ts"), "utf8").replaceAll("TEST_PARENT", parent.id)
  .replaceAll("TEST_MARK", mark).replaceAll("TEST_CHANNEL", channel.id).replaceAll("TEST_GUIDE", second.id);
writeFileSync(join(dir, "verify/site.test.ts"), src);
const evidence = { mark, authorization: false, vote: false, reaction: false, undo: false, reply: false, upload: false, drive: false, notification: false };
let fileId;
let sentToChannel = false;
let child;
try {
  child = spawn(cli, ["test", "verify/site.test.ts", "--target", "windows", "--junit", "live.xml"],
    { cwd: dir, stdio: "inherit", windowsHide: true });
  const ended = once(child, "exit");
  const end = Date.now() + 400000;
  while (child.exitCode == null && Date.now() < end) {
    await delay(900);
    if (child.exitCode != null) break;
    if (!evidence.authorization) {
      const request = readdirSync(dir).find(name => /^pending-[a-f0-9-]{36}\.png$/.test(name));
      if (!request) continue;
      await authorize(request).catch(() => { throw Error("Local browser authorization failed"); });
      evidence.authorization = true;
    }
    if (!sentToChannel && readdirSync(dir).includes("live-channel.png")) {
      await api(second, "notes/create", { channelId: channel.id, text: "频道动态 · " + mark, visibility: "public", localOnly: true });
      sentToChannel = true;
    }
    if (!evidence.undo) {
      const note = await api(first, "notes/show", { noteId: parent.id });
      if (note.poll?.choices?.[1]?.votes === 1 && note.poll.choices[1].isVoted) evidence.vote = true;
      if (note.myReaction) evidence.reaction = true;
      else if (evidence.reaction) evidence.undo = true;
    }
    if (!evidence.drive) {
      const rows = await api(first, "users/notes", { userId: first.id, limit: 10, withReplies: true });
      if (rows.some(n => n.replyId === parent.id && n.text === "回复 · " + mark)) evidence.reply = true;
      const album = rows.find(n => n.text === "测试相册 · " + mark);
      if (album && !evidence.upload && readdirSync(dir).includes("live-reading.png")) {
        assert.equal(album.files.length, 1);
        assert.equal(album.files[0].type, "image/png");
        assert.equal(album.visibility, "public");
        assert.equal(album.files[0].name, "app-icon-192-v1.png");
        fileId = album.files[0].id;
        evidence.upload = true;
        await api(second, "notes/create", { text: "新消息 · " + mark, visibility: "public", localOnly: true });
        await api(second, "notes/reactions/create", { noteId: album.id, reaction: "🎉" });
        const feed = await api(first, "i/notifications", { markAsRead: false, limit: 10 });
        evidence.notification = feed.some(n => n.note?.id === album.id && n.type === "reaction");
      }
      const drive = rows.find(n => n.text === "网盘复用 · " + mark);
      if (drive && fileId) {
        assert.equal(drive.files.length, 1);
        assert.equal(drive.files[0].id, fileId);
        evidence.drive = true;
      }
    }
  }
  if (child.exitCode == null) throw Error("live test timed out");
  assert.equal((await ended)[0], 0);
  assert(sentToChannel);
  for (const view of ["search", "profile", "drive-selection", "new-notes", "channel-burst", "channel-read"]) {
    assert(readdirSync(dir).includes("live-" + view + ".png"));
    evidence[view] = true;
  }
  for (const key of ["authorization", "vote", "reaction", "undo", "reply", "upload", "drive", "notification"]) assert.equal(evidence[key], true, key);
} finally {
  if (child && child.exitCode == null) child.kill();
  writeFileSync(join(dir, "live-results.json"), JSON.stringify(evidence, null, 2));
  console.log(evidence);
}
