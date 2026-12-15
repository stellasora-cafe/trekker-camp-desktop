// SPDX-License-Identifier: Apache-2.0
import { expect, open, test } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { createCampClient, type CampClient } from "../camp";
import { createComposer } from "./composer";
import type { Draft } from "./model";
import { CAMP, LOCAL } from "./resources";
import { createUpdates } from "./updates";

type Saved = { draft: Draft; verifyAfter: number };
function pause() {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let entered!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  const hold = () => { entered(); return gate; };
  return { hold, release, started };
}

function fixture() {
  const stored = new Map<string, Saved>();
  const events: string[] = [];
  const errors: string[] = [];
  let user = author;
  let restarts = 0;
  let sent = 0;
  const hooks = {
    read: async (_id: string) => {},
    write: async (_id: string, _value: Saved | null) => {},
  };
  const client: Partial<CampClient> = { createNote: async () => { sent++; return post(81); } };
  const editor = createComposer({
    account: () => user, maxLength: () => 3000,
    client: () => client as CampClient,
    enter() {}, leave() {}, posted() {}, error: value => errors.push(value),
  }, undefined, (origin, id) => {
    const key = origin + "/" + id;
    const commit = async (value: Saved | null) => {
      await hooks.write(id, value);
      events.push(id + ":" + (value?.draft.text ?? "clear"));
      if (value === null) stored.delete(key);
      else stored.set(key, JSON.parse(JSON.stringify(value)));
    };
    return {
      async load() { await hooks.read(id); return stored.get(key) ?? null; },
      save: commit, clear: () => commit(null),
    };
  });
  const updates = createUpdates(editor.beforeQuit, {
    shellInfo: () => ({ packages: true }),
    checkForPackage: async () => ({ version: "0.1.1", build: 2 }),
    downloadPackage: async () => {},
    restartToPackage: async () => { restarts++; },
  } as unknown as Parameters<typeof createUpdates>[1]);
  const login = (id: string, origin = LOCAL) => {
    user = { ...author, id };
    return editor.restore(origin, user);
  };
  const prepare = async () => {
    await updates.check(LOCAL, true);
    expect(updates.update().stage).toBe("ready");
  };
  return { ...editor, ...editor.actions, login, prepare, events, hooks, errors, update: updates.applyUpdate,
    restarts: () => restarts, sent: () => sent, saved: (id: string) => stored.get(LOCAL + "/" + id)?.draft.text };
}

test("a revoked failed save cannot let an update discard A while signed in as B", async () => {
  const e = fixture();
  await e.prepare();
  const write = pause();
  let locked = true;
  e.hooks.write = async id => {
    if (id === "a" && locked) { await write.hold(); throw Error("locked"); }
  };
  const client = createCampClient({
    origin: LOCAL, onRevoked: e.reset,
    vault: { load: async () => "synthetic", save: async () => {}, clear: async () => {} },
  }, {
    fetch: async url => String(url).endsWith("/i") ? Response.json({ ...author, id: "a" }) :
      Response.json({ error: { code: "SESSION_REVOKED" } }, { status: 401 }),
  });
  const account = await client.restore();
  await e.login(account!.id);
  e.setText("A断网");
  const first = e.persist();
  await write.started;
  await expect(client.driveFiles()).rejects.toMatchObject({ code: "SESSION_REVOKED" });
  client.dispose();
  expect(e.draft().text).toBe("");
  await e.login("b");
  expect(e.draft().text).toBe("");
  e.setText("B内容");
  expect(await e.persist()).toBe(true);
  const updating = e.update();
  expect(e.errors).toEqual([]);
  write.release();
  expect(await first).toBe(false);
  expect(e.draft().text).toBe("B内容");
  await updating;
  expect(e.restarts()).toBe(0);
  expect(e.errors).toEqual(["本机仍有未保存的更改，请检查本机存储后重试。"]);
  expect(await e.beforeLogout()).toBe(true);
  locked = false;
  await e.login("a");
  expect(e.draft().text).toBe("A断网");
  await e.update();
  expect(e.restarts()).toBe(1);
  expect(e.saved("a")).toBe("A断网");
  expect(e.saved("b")).toBe("B内容");
});

test("failed clear never revives a discarded draft through an update", async () => {
  const e = fixture();
  await e.login("a");
  await e.prepare();
  e.setText("过期内容");
  expect(await e.persist()).toBe(true);
  let locked = true;
  e.hooks.write = async (_id, value) => {
    if (!value && locked) throw Error("locked");
  };
  e.discard();
  expect(await e.persist()).toBe(false);
  await e.update();
  expect(e.restarts()).toBe(0);
  expect(e.draft().text).toBe("");
  locked = false;
  await e.update();
  expect(e.restarts()).toBe(1);
  await e.login("a");
  expect(e.draft().text).toBe("");
});

test("revocation during the accepted post animation never restores the sent draft", async () => {
  const e = fixture();
  const animation = pause();
  await e.login("a");
  e.setText("已发帖");
  await e.persist();
  let locked = true;
  e.hooks.write = async (_id, value) => {
    if (!value && locked) throw Error("locked");
  };
  const sending = e.send(animation.hold);
  await animation.started;
  e.reset();
  await e.login("b");
  e.setText("切换后继续写");
  animation.release();
  await sending;
  expect(e.draft().text).toBe("切换后继续写");
  expect(e.sent()).toBe(1);
  expect(e.saved("a")).toBe("已发帖");
  await e.login("a");
  expect(e.draft().text).toBe("");
  locked = false;
  expect(await e.beforeQuit()).toBe(true);
  expect(e.saved("a")).toBe(undefined);
});

test("late A reads or writes do not replace B and a generation change cancels the pending restart", async () => {
  const e = fixture();
  const read = pause();
  const write = pause();
  await e.login("a");
  await e.prepare();
  e.setText("A");
  e.hooks.write = id => id === "a" ? write.hold() : Promise.resolve();
  const updating = e.update();
  await write.started;
  e.reset();
  await e.login("b");
  e.setText("B");
  await e.persist();
  write.release();
  await updating;
  expect(e.restarts()).toBe(0);
  expect(e.events).toEqual(["b:B", "a:A"]);
  expect(e.draft().text).toBe("B");
  e.hooks.read = id => id === "a" ? read.hold() : Promise.resolve();
  const opening = e.login("a");
  await read.started;
  await e.login("b");
  read.release();
  await opening;
  expect(e.draft().text).toBe("B");
});

test("update waits for a newer edit and retries a failed write before restarting", async () => {
  const e = fixture();
  await e.login("a");
  await e.prepare();
  const write = pause();
  let locked = true;
  e.hooks.write = async (_id, value) => {
    if (value?.draft.text === "第一版") await write.hold();
    else if (locked) throw Error("locked");
  };
  e.setText("第一版");
  const updating = e.update();
  await write.started;
  e.setText("第二版");
  expect(e.restarts()).toBe(0);
  write.release();
  await updating;
  expect(e.restarts()).toBe(0);
  expect(e.saved("a")).toBe("第一版");
  expect(e.draft().text).toBe("第二版");
  locked = false;
  await e.update();
  expect(e.restarts()).toBe(1);
  expect(e.saved("a")).toBe("第二版");
});

test("same account can reopen while a write is pending and only the newest edit survives", async () => {
  const e = fixture();
  const first = pause();
  e.hooks.write = async (_id, value) => {
    if (value?.draft.text === "1") await first.hold();
  };
  await e.login("a");
  e.setText("1");
  const save = e.persist();
  await first.started;
  e.reset();
  await e.login("a");
  expect(e.draft().text).toBe("1");
  e.setText("2");
  const middle = e.persist();
  e.setText("3");
  const latest = e.persist();
  first.release();
  await Promise.all([save, middle, latest]);
  expect(e.events).toEqual(["a:1", "a:3"]);
  let reads = 0;
  e.hooks.read = async () => { reads++; };
  await e.login("a");
  expect(reads).toBe(1);
  expect(e.draft().text).toBe("3");
});

test("a failed draft stays scoped by both site and id and can be explicitly discarded", async () => {
  const e = fixture();
  await e.login("a");
  e.hooks.write = async (_id, value) => {
    if (value) throw Error("locked");
  };
  e.setText("同名不同站");
  expect(await e.persist()).toBe(false);
  e.reset();
  await e.login("a", CAMP);
  expect(e.draft().text).toBe("");
  expect(await e.beforeLogout()).toBe(true);
  await e.login("a");
  expect(e.draft().text).toBe("同名不同站");
  e.discard();
  expect(await e.beforeQuit()).toBe(true);
  await e.login("a");
  expect(e.draft().text).toBe("");
});

// Headless desktop hosts have no native data directory. A real 401 in the
// client must still reset the controller without losing a failed draft.
const localText = "未同步的中日文草稿・星";
for (const platform of ["windows", "linux", "macos"] as const) {
  test("offline draft survives revocation, a different login and logout in " + platform, async () => {
    let id = "a";
    const app = await open("../../App.tsx", {
      ...launch({ platform, routes: {
        "client-auth/check": () => ({ body: { status: "approved", i: "test-" + id, id } }),
        "i": () => ({ body: { ...author, id, username: "user-" + id } }),
        "drive/files": { status: 401, body: { error: { code: "SESSION_REVOKED" } } },
      } }),
      clock: {}, reducedMotion: true,
    });
    const login = async () => {
      await app.waitFor("login");
      await app.press("login");
      await app.waitFor("note-n80");
      await app.press("nav-compose");
      await app.waitFor("post-text");
      return app.value("post-text");
    };
    expect(await login()).toBe("");
    await app.setNetworkState({ kind: "none" });
    await app.type("post-text", localText);
    await app.wait(100);
    await app.setNetworkState({ kind: "wifi" });
    await app.press("post-drive");
    await app.waitFor("login");
    id = "b";
    expect(await login()).toBe("");
    expect(app.requests().filter(item => item.url.endsWith("/drive/files"))).toHaveLength(1);
    expect(JSON.stringify(app.storage())).not.toContain(localText);
    await app.press("post-close");
    await app.press("nav-settings");
    await app.waitFor("logout");
    await app.press("logout");
    id = "a";
    expect(await login()).toBe(localText);
    await app.window("main").pressClose();
    await app.waitFor("草稿尚未保存。请重试，或复制内容后丢弃草稿再退出。");
    expect(app.quit()).toBe(false);
    expect(app.value("post-text")).toBe(localText);
    expect(app.requests().filter(item => item.url.endsWith("/notes/create"))).toHaveLength(0);
  });
}
