// SPDX-License-Identifier: Apache-2.0

import { expect, test } from "nsh/test";
import { createCampClient } from "./index";
import { createFeedWatches, type Dial } from "./stream";

const origin = "https://camp.example.invalid";
const me = { id: "local-user", username: "local", avatarUrl: origin + "/a.png" };

function frame(id: string, type: string, body?: unknown): string {
  return JSON.stringify({ type: "channel", body: { id, type, body } });
}

function socket(messages: string[], writes: string[], closeCode: number | null) {
  return {
    async read() { return messages.shift() ?? null; },
    async write(data: string | Uint8Array) { writes.push(String(data)); },
    async close() {},
    closeCode,
    dispose() {},
  };
}

test("作业统计与服务器指标各自订阅，重连只取一个作业样本", () => {
  const watches = createFeedWatches();
  const frames: { type: string; body?: unknown }[] = [];
  const received: string[] = [];
  const gauge = watches.serverStats(type => received.push("server " + type), false);
  const first = watches.queueStats(type => received.push("queue " + type));
  const detach = watches.bind(frame => frames.push(frame));
  const second = watches.queueStats(type => received.push("second " + type));
  expect(frames).toHaveLength(3);
  expect(frames[1]).toMatchObject({ type: "connect", body: { id: "queue-2", channel: "queueStats" } });
  expect(frames[2]).toMatchObject({ type: "ch", body: { id: "queue-2", type: "requestLog", body: { length: 1 } } });
  watches.receiveStats({ id: "queue-2", type: "statsLog", body: [{}] });
  first();
  watches.receiveStats({ id: "queue-2", type: "stats", body: {} });
  watches.receiveStats({ id: "server-1", type: "stats", body: {} });
  expect(received).toEqual(["queue statsLog", "second statsLog", "second stats", "server stats"]);
  detach();
  watches.bind(frame => frames.push(frame));
  expect(frames[5]).toMatchObject({ type: "ch", body: { id: "queue-4", type: "requestLog", body: { length: 1 } } });
  expect(watches.receiveStats({ id: "queue-2", type: "stats", body: {} })).toBe(false);
  second();
  gauge();
  expect(frames.slice(6)).toEqual([
    { type: "disconnect", body: { id: "queue-4" } },
    { type: "disconnect", body: { id: "server-3" } },
  ]);
});

test("服务器指标在同一连接共享频道，图表重连取历史，仪表只接收当前值", () => {
  const views = createFeedWatches();
  const frames: { type: string; body?: unknown }[] = [];
  const changes: string[] = [];
  const gauge = views.serverStats(type => changes.push("gauge " + type), false);
  const detach = views.bind(frame => frames.push(frame));
  expect(frames).toEqual([{ type: "connect", body: { id: "server-1", channel: "serverStats", params: {} } }]);
  const plot = views.serverStats(type => changes.push("plot " + type), true);
  const second = views.serverStats(type => changes.push("second " + type), true);
  expect(frames).toHaveLength(2);
  expect(frames[1]).toMatchObject({ type: "ch", body: { id: "server-1", type: "requestLog", body: { length: 50 } } });
  views.receiveStats({ id: "server-1", type: "statsLog", body: [{ cpu: 0.42 }] });
  second();
  views.receiveStats({ id: "server-1", type: "stats", body: { cpu: 0.51 } });
  expect(changes).toEqual(["plot statsLog", "second statsLog", "gauge stats", "plot stats"]);
  detach();
  views.bind(frame => frames.push(frame));
  expect(frames).toHaveLength(4);
  expect(frames[3]).toMatchObject({ type: "ch", body: { id: "server-2", type: "requestLog", body: { length: 50 } } });
  expect(views.receiveStats({ id: "server-1", type: "stats", body: {} })).toBe(false);
  gauge();
  views.receiveStats({ id: "server-2", type: "statsLog", body: [] });
  expect(changes.slice(4)).toEqual(["plot statsLog"]);
  plot();
  plot();
  expect(frames.slice(4)).toEqual([{ type: "disconnect", body: { id: "server-2" } }]);
  expect(views.receiveStats({ id: "server-2", type: "stats", body: {} })).toBe(false);
});

test("实时连接按桌面版本、设备头鉴权，去重通知与帖子并分派热更新", async () => {
  const writes: string[] = [];
  const notes: string[] = [];
  const notifications: string[] = [];
  const resources: string[] = [];
  let cleared = 0;
  let readAll = 0;
  let revoked!: () => void;
  const done = new Promise<void>(resolve => { revoked = resolve; });
  const attempts: { url: string; headers: Record<string, string> }[] = [];
  const dial: Dial = async (url, { headers }) => {
    attempts.push({ url, headers });
    return socket([
      "invalid",
      JSON.stringify({ type: "pong", body: {} }),
      frame("feed", "note", { id: "a", user: me }),
      frame("feed", "note", { id: "a", user: me }),
      frame("unsubscribed", "note", { id: "b", user: me }),
      frame("main", "notification", { id: "n" }),
      frame("main", "unreadNotification", { id: "n" }),
      frame("main", "readAllNotifications"),
      JSON.stringify({ type: "clientResourcesUpdated", body: { revision: "12", paths: ["/static-assets/icon.png"] } }),
      JSON.stringify({ type: "clientSessionRevoked", body: {} }),
      frame("main", "notification", { id: "late" }),
    ], writes, 4001);
  };

  const client = createCampClient({
    origin,
    vault: {
      async load() { return "cs_test"; },
      async save() {},
      async clear() { cleared++; },
    },
    onRevoked: revoked,
  }, { fetch: async () => Response.json(me), connect: dial });
  await client.restore();
  client.subscribe("home", {
    onNote: item => notes.push(item.id),
    onNotification: item => notifications.push(item.id),
    onReadAll: () => readAll++,
    onResources: event => resources.push(event.revision),
  });
  await done;
  expect(attempts).toEqual([{
    url: "wss://camp.example.invalid/client-streaming",
    headers: {
      "X-Camp-Client": "desktop-v1", "X-Camp-Desktop-Version": "0.1.0", "X-Camp-Host-Api": "2", Authorization: "Bearer cs_test",
    },
  }]);
  expect(writes.map(item => JSON.parse(item))).toEqual([
    { type: "connect", body: { id: "main", channel: "main", params: {} } },
    { type: "connect", body: { id: "feed", channel: "homeTimeline", params: {} } },
    { type: "ping" },
  ]);
  expect(notes).toEqual(["a"]);
  expect(notifications).toEqual(["n"]);
  expect(resources).toEqual(["12"]);
  expect(readAll).toBe(1);
  expect(cleared).toBe(1);
  expect(client.persistent).toBe(false);
  client.dispose();
});

test("断线恢复后重新订阅本地时间线，触发补漏，遇到 4001 立即停止", async () => {
  let attempts = 0;
  let catchUps = 0;
  const antenna: string[] = [];
  let revoked!: () => void;
  const done = new Promise<void>(resolve => { revoked = resolve; });
  const writes: string[] = [];
  const events: string[] = [];
  const notes: string[] = [];
  const dial: Dial = async () => {
    const first = ++attempts === 1;
    return socket([
      JSON.stringify({ type: "pong" }),
      frame("feed", "note", { id: "same", user: me }),
      frame("feed", "note", { id: first ? "before" : "after", user: me }),
      frame("view-1", "note", { id: "same", user: me }),
      frame("view-1", "note", { id: first ? "before" : "after", user: me }),
    ], writes, first ? 1006 : 4001);
  };
  const client = createCampClient({
    origin,
    vault: {
      async load() { return "cs_test"; },
      async save() {},
      async clear() {},
    },
    onRevoked: revoked,
  }, { fetch: async () => Response.json(me), connect: dial });
  await client.restore();
  client.watchFeed("antenna", "hills", note => antenna.push(note.id));
  client.subscribe("local", {
    onState: state => events.push(state),
    onNote: note => notes.push(note.id),
    onReconnect: () => catchUps++,
  });
  await done;
  expect(attempts).toBe(2);
  expect(catchUps).toBe(1);
  expect(notes).toEqual(["same", "before", "after"]);
  expect(events).toEqual(["connecting", "online", "offline", "reconnecting", "online"]);
  expect(writes.filter(item => item.includes("localTimeline"))).toHaveLength(2);
  expect(writes.filter(item => item.includes("antennaId"))).toHaveLength(2);
  expect(antenna).toEqual(["same", "before", "after"]);
  client.dispose();
});

test("匿名实时连接关闭时忽略迟到的握手，既不发送令牌也不发起订阅", async () => {
  let answer!: (connection: ReturnType<typeof socket>) => void;
  let closed!: () => void;
  const done = new Promise<void>(resolve => { closed = resolve; });
  const writes: string[] = [];
  const client = createCampClient({ origin }, {
    connect: (_url, { headers }) => {
      expect(headers.Authorization).toBeUndefined();
      return new Promise(resolve => { answer = resolve; });
    },
  });
  const stop = client.subscribe("local", {});
  stop();
  answer({ ...socket([], writes, null), dispose: closed });
  await done;
  expect(writes).toHaveLength(0);
  client.dispose();
});

test("关闭访客时间线仍能接收资源热更新，且不加入帖子频道", async () => {
  const sent: string[] = [];
  const events: string[] = [];
  let updated!: () => void;
  const seen = new Promise<void>(resolve => { updated = resolve; });
  const client = createCampClient({ origin }, {
    connect: async () => socket([
      JSON.stringify({ type: "pong" }),
      frame("feed", "note", { id: "stale", user: me }),
      JSON.stringify({ type: "clientResourcesUpdated", body: { revision: "8", paths: [] } }),
    ], sent, null),
  });
  const stop = client.subscribe(null, {
    onResources: data => { events.push(data.revision); updated(); },
    onNote: item => events.push(item.id),
  });
  await seen;
  stop();
  expect(sent.map(line => JSON.parse(line))).toEqual([{ type: "ping" }]);
  expect(events).toEqual(["8"]);
  client.dispose();
});

test("频道、列表与天线复用已登录的主连接，按视图去重并在最后一个观察者离开时退订", async () => {
  const writes: string[] = [];
  const notes: string[] = [];
  let attempts = 0;
  let revoked!: () => void;
  const done = new Promise<void>(resolve => { revoked = resolve; });
  const client = createCampClient({
    origin, onRevoked: revoked,
    vault: { async load() { return "cs_test"; }, async save() {}, async clear() {} },
  }, {
    fetch: async () => Response.json(me),
    connect: async () => {
      attempts++;
      return socket([
        JSON.stringify({ type: "pong" }),
        frame("feed", "note", { id: "a", user: me }),
        frame("view-1", "note", { id: "a", user: me }),
        frame("view-1", "note", { id: "a", user: me }),
        frame("view-2", "note", { id: "a", user: me, channelId: "other" }),
        frame("view-2", "note", { id: "a", user: me, channelId: "blue" }),
        frame("view-2", "note", { id: "late", user: me, channelId: "blue" }),
        frame("view-3", "update", { id: "b", user: me }),
        frame("view-3", "note", { id: "b", user: me }),
        frame("view-1", "note", { id: "late", user: me }),
        JSON.stringify({ type: "clientSessionRevoked" }),
      ], writes, 4001);
    },
  });
  expect(() => client.watchFeed("list", "friends", () => {})).toThrow("请先登录。");
  await client.restore();
  const release = client.watchFeed("list", "friends", note => notes.push("list:" + note.id));
  const extra = client.watchFeed("list", "friends", note => notes.push("extra:" + note.id));
  extra();
  client.subscribe("home", {
    onNote: note => notes.push("home:" + note.id),
    onState(state) {
      if (state !== "online") return;
      const stop = client.watchFeed("channel", "blue", note => {
        notes.push("channel:" + note.id);
        stop();
        stop();
      });
      client.watchFeed("antenna", "moon", note => { notes.push("antenna:" + note.id); release(); });
    },
  });
  await done;
  expect(attempts).toBe(1);
  expect(notes).toEqual(["home:a", "list:a", "channel:a", "antenna:b"]);
  expect(writes.map(line => JSON.parse(line)).filter(line => line.body?.id?.startsWith("view-"))).toEqual([
    { type: "connect", body: { id: "view-1", channel: "userList", params: { listId: "friends" } } },
    { type: "connect", body: { id: "view-2", channel: "channel", params: { channelId: "blue" } } },
    { type: "connect", body: { id: "view-3", channel: "antenna", params: { antennaId: "moon" } } },
    { type: "disconnect", body: { id: "view-2" } },
    { type: "disconnect", body: { id: "view-1" } },
  ]);
  client.dispose();
});

test("重新登录后不会恢复上个账号的频道，迟到的清理也不影响新账号", async () => {
  const writes: string[] = [];
  const notes: string[] = [];
  let account = "a";
  let finished!: () => void;
  const done = new Promise<void>(resolve => { finished = resolve; });
  const client = createCampClient({
    origin, onRevoked: finished,
    vault: { async load() { return "cs_" + account; }, async save() {}, async clear() {} },
  }, {
    fetch: async url => Response.json(String(url).endsWith("/client-sessions") ? [] : { ...me, id: account }),
    connect: async () => socket([
      frame("view-1", "note", { id: "stale", user: me }),
      frame("view-2", "note", { id: "fresh", user: me }),
      JSON.stringify({ type: "clientSessionRevoked" }),
    ], writes, 4001),
  });
  await client.restore();
  const release = client.watchFeed("list", "friends", note => notes.push("A:" + note.id));
  await client.logout();
  account = "b";
  await client.restore();
  client.watchFeed("list", "friends", note => notes.push("B:" + note.id));
  release();
  client.subscribe("local", {});
  await done;
  expect(notes).toEqual(["B:fresh"]);
  expect(writes.filter(line => line.includes("userList"))).toHaveLength(1);
  client.dispose();
});
