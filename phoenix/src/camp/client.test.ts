// SPDX-License-Identifier: Apache-2.0

import { platform } from "nsh";
import { expect, test } from "nsh/test";
import { createCampClient, mergeById } from "./index";
import type { Account, CampOptions } from "./types";

const origin = "http://127.0.0.1:3000";
const user: Account = { id: "test-a", username: "local", name: "旅人", avatarUrl: origin + "/a.png" };
const auth = { requestId: "request-1", authorizeUrl: origin + "/client-auth/request-1", secret: "private" };
const approved = { status: "approved", i: "cs_test", id: user.id };
const note = { id: "post", userId: user.id, user, text: "你好" };

function pending() {
  return { ...auth, expiresAt: new Date(Date.now() + 60_000).toISOString() };
}

type Call = { path: string; method: string; headers: Record<string, string>; body: unknown; redirect?: string };

function clientWith(
  respond: (call: Call) => Response | Promise<Response>,
  options: Partial<CampOptions> = {},
) {
  const calls: Call[] = [];
  const opened: string[] = [];
  let saved: string | null = "cs_device";
  const client = createCampClient({
    origin,
    openBrowser: async url => { opened.push(url); },
    vault: {
      async load() { return saved; },
      async save(token) { saved = token; },
      async clear() { saved = null; },
    },
    ...options,
  }, {
    fetch: async (url, init) => {
      const call = {
        path: String(url).slice(origin.length).replace(/^\/api\/client\//, ""),
        method: init?.method ?? "",
        headers: init?.headers as Record<string, string>,
        body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body,
        redirect: init?.redirect,
      };
      calls.push(call);
      return respond(call);
    },
  });
  return { client, calls, opened, saved: () => saved };
}

function error(status: number, code: string): Response {
  return Response.json({ error: { code } }, { status });
}

test("匿名接口与版本握手隔离设备凭据，独立客户端可在网页归档未发布时工作", async () => {
  const { client, calls } = clientWith(({ path }) => {
    if (path === "/_desktop/frontend/manifest.json") return error(503, "DESKTOP_FRONTEND_UNAVAILABLE");
    if (path === "ping") return Response.json({ pong: Date.now() });
    if (path === "charts/active-users") return Response.json({ read: [42, 7, 0] });
    if (path === "i") return Response.json(user);
    return Response.json([]);
  });
  await client.handshake();
  await client.timeline("local");
  await expect(client.timeline("home")).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
  await client.restore();
  await client.site();
  await client.trends();
  expect(await client.visitors()).toEqual([42, 7, 0]);
  expect(calls.at(-1)?.body).toEqual({ limit: 30, span: "day" });
  await client.featured();
  await client.resources();
  await client.timeline("home");
  expect(calls.map(call => call.path)).toEqual([
    "/_desktop/frontend/manifest.json", "ping", "notes/local-timeline", "i",
    "meta", "stats", "hashtags/trend", "charts/active-users", "notes/featured", "client-resources", "notes/timeline",
  ]);
  for (const call of calls) {
    expect(call.redirect).toBe("manual");
    expect(call.method).toBe(call.path.startsWith("/") ? "GET" : "POST");
    expect(call.headers).toMatchObject({
      "X-Camp-Client": "desktop-v1", "X-Camp-Desktop-Version": "0.1.0", "X-Camp-Host-Api": "2",
    });
    expect(call.headers.Authorization).toBe(["i", "notes/timeline"].includes(call.path) ? "Bearer cs_device" : undefined);
  }
  client.dispose();
});

test("一次性领取的浏览器授权经过账号核对再持久化，视图中没有私密字段", async () => {
  const { client, calls, opened, saved } = clientWith(({ path }) => {
    if (path === "client-auth/start") return Response.json(pending());
    if (path === "client-auth/check") return Response.json(approved);
    return Response.json({ ...user, token: "private", email: "test@example.invalid" });
  });
  const account = await client.login();
  expect(opened).toEqual([auth.authorizeUrl]);
  expect((calls[0].body as { platform: string }).platform.toLowerCase()).toBe(platform.os);
  expect(calls[1].body).toEqual({ requestId: auth.requestId, secret: auth.secret });
  expect(calls[1].headers.Authorization).toBeUndefined();
  expect(calls[2].headers.Authorization).toBe("Bearer cs_test");
  expect(account).toMatchObject(user);
  expect(JSON.stringify(account)).not.toContain("private");
  expect(JSON.stringify(account)).not.toContain("email");
  expect(client.persistent).toBe(true);
  expect(saved()).toBe("cs_test");
  expect(await client.reopenLogin()).toBe(false);
  client.dispose();
});

test("跨站授权、附带密钥的授权地址、拒绝、过期和账号不匹配均不会覆盖凭据", async () => {
  for (const [reply, result, code] of [
    [{ ...pending(), authorizeUrl: "https://example.invalid/client-auth/request-1" }, approved, "BAD_RESPONSE"],
    [{ ...pending(), authorizeUrl: auth.authorizeUrl + "?secret=private" }, approved, "BAD_RESPONSE"],
    [pending(), { status: "denied" }, "AUTH_DENIED"],
    [pending(), { status: "expired" }, "AUTH_EXPIRED"],
    [pending(), { ...approved, id: "another" }, "BAD_RESPONSE"],
  ] as const) {
    const { client, opened, saved } = clientWith(({ path }) =>
      Response.json(path === "client-auth/start" ? reply : path === "client-auth/check" ? result : user));
    await expect(client.login()).rejects.toMatchObject({ code });
    if (reply.authorizeUrl !== auth.authorizeUrl) expect(opened).toHaveLength(0);
    expect(saved()).toBe("cs_device");
    expect(client.persistent).toBe(false);
    client.dispose();
  }
});

test("已取消的授权即使迟到也不会污染下一次登录", async () => {
  let resolveCheck!: (reply: Response) => void;
  let started!: () => void;
  const ready = new Promise<void>(resolve => { started = resolve; });
  const { client, opened, saved } = clientWith(({ path }) => {
    if (path === "client-auth/start") return Response.json(pending());
    started();
    return new Promise<Response>(resolve => { resolveCheck = resolve; });
  });
  const pendingLogin = client.login();
  await ready;
  expect(await client.reopenLogin()).toBe(true);
  expect(opened).toEqual([auth.authorizeUrl, auth.authorizeUrl]);
  await client.cancelLogin();
  resolveCheck(Response.json(approved));
  await expect(pendingLogin).rejects.toMatchObject({ code: "CANCELLED" });
  expect(saved()).toBe("cs_device");
  client.dispose();
});

for (const scenario of ["清理成功", "清理受阻", "立即重新授权"] as const) {
  test("浏览器授权写入凭据时取消并" + scenario, async () => {
    let begin!: () => void;
    let release!: () => void;
    const writing = new Promise<void>(resolve => { begin = resolve; });
    const hold = new Promise<void>(resolve => { release = resolve; });
    const events: string[] = [];
    const errors: string[] = [];
    let current: string | null = null;
    let attempt = 0;
    const { client } = clientWith(({ path }) => {
      if (path === "client-auth/start") return Response.json(pending());
      if (path === "client-auth/check") return Response.json({ ...approved, i: ++attempt === 1 ? "first" : "second" });
      return Response.json(user);
    }, {
      vault: {
        async load() { return current; },
        async save(value) {
          if (value === "first") { begin(); await hold; }
          current = value;
          events.push(value);
        },
        async clear() {
          events.push("clear");
          if (scenario === "清理受阻") throw Error("locked");
          current = null;
        },
      },
      onPersistenceError: issue => errors.push(issue.code),
    });
    const first = client.login();
    await writing;
    await expect(client.me()).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    const cancelled = client.cancelLogin();
    const next = scenario === "立即重新授权" ? client.login() : undefined;
    release();
    await expect(first).rejects.toMatchObject({ code: "CANCELLED" });
    await cancelled;
    if (next) {
      expect((await next).id).toBe(user.id);
      expect(client.persistent).toBe(true);
      expect(current).toBe("second");
      expect(events).toEqual(["first", "clear", "second"]);
    } else {
      expect(events).toEqual(["first", "clear"]);
      expect(current).toBe(scenario === "清理受阻" ? "first" : null);
      expect(await client.restore()).toBeNull();
      await expect(client.me()).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    }
    expect(errors).toEqual(scenario === "清理受阻" ? ["VAULT_CLEAR_FAILED"] : []);
    client.dispose();
  });
}

test("系统凭据保存失败时保留内存会话并明确告知", async () => {
  const errors: string[] = [];
  const { client } = clientWith(({ path }) => {
    if (path === "client-auth/start") return Response.json(pending());
    if (path === "client-auth/check") return Response.json(approved);
    return Response.json(user);
  }, {
    vault: {
      async load() { return null; },
      async save() { throw new Error("unavailable"); },
      async clear() {},
    },
    onPersistenceError: e => errors.push(e.code),
  });
  await client.login();
  expect(client.persistent).toBe(false);
  expect(errors).toEqual(["VAULT_SAVE_FAILED"]);
  expect((await client.me()).id).toBe(user.id);
  client.dispose();
});

test("会话撤销清理本机身份，普通断网不清理", async () => {
  let revoked = 0;
  let online = true;
  const { client, saved } = clientWith(({ path }) => {
    if (!online) throw new Error("offline");
    return path === "i" ? Response.json(user) : error(401, "AUTHENTICATION_FAILED");
  }, { onRevoked: () => revoked++ });
  await client.restore();
  online = false;
  await expect(client.me()).rejects.toMatchObject({ code: "NETWORK" });
  expect(saved()).toBe("cs_device");
  online = true;
  await expect(client.timeline("home")).rejects.toMatchObject({ code: "SESSION_REVOKED" });
  expect(revoked).toBe(1);
  expect(saved()).toBeNull();
  await expect(client.me()).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
  client.dispose();
});

test("注销只撤销标记为当前的桌面会话，不会注销别的设备", async () => {
  const { client, calls, saved } = clientWith(({ path }) => {
    if (path === "i") return Response.json(user);
    if (path === "i/client-sessions") return Response.json([
      { id: "browser", kind: "web", isCurrent: false },
      { id: "other", kind: "desktop", isCurrent: false },
      { id: "only", kind: "desktop", isCurrent: true },
    ]);
    return new Response(null, { status: 204 });
  });
  await client.restore();
  expect(await client.logout()).toEqual({ revoked: true });
  expect(calls[2]).toMatchObject({ path: "i/revoke-client-session", body: { sessionId: "only" } });
  expect(saved()).toBeNull();
  client.dispose();
});

test("维护和外站跳转分开处理，426 暂停业务调用直到新握手", async () => {
  let upgrades = 0;
  let ready = false;
  const { client, calls } = clientWith(({ path }) => {
    if (path === "i") return Response.json(user);
    if (path === "notes/timeline") return Response.redirect(origin + "/__camp-maintenance/v1.html", 302);
    if (path === "notes/local-timeline") return Response.redirect("https://example.invalid/", 307);
    return ready ? Response.json({ hostApi: 2 }) : error(426, "CLIENT_UPDATE_REQUIRED");
  }, { onUpdateRequired: () => upgrades++ });
  await client.restore();
  await expect(client.timeline("home")).rejects.toMatchObject({ code: "MAINTENANCE" });
  await expect(client.timeline("local")).rejects.toMatchObject({ code: "REDIRECT" });
  await expect(client.handshake()).rejects.toMatchObject({ status: 426 });
  await expect(client.createNote({ text: "未发送", visibility: "home" })).rejects.toMatchObject({ status: 426 });
  expect(upgrades).toBe(1);
  expect(calls).toHaveLength(4);
  ready = true;
  await client.handshake();
  expect((await client.me()).id).toBe(user.id);
  client.dispose();
});

test("按 ID 合并分页、保留当前阅读位置、更新已存在的内容", async () => {
  const current = [{ id: "b", count: 1 }, { id: "a", count: 0 }];
  expect(mergeById(current, [{ id: "c", count: 1 }, { id: "b", count: 2 }])).toEqual([
    { id: "c", count: 1 }, { id: "b", count: 2 }, { id: "a", count: 0 },
  ]);
  const { client } = clientWith(({ path, body }) => {
    if (path === "i") return Response.json(user);
    const first = Number((body as { sinceId: string }).sinceId) + 1;
    return Response.json(Array.from({ length: first === 1 ? 100 : 2 }, (_, i) => ({ id: String(first + i) })));
  });
  await client.restore();
  const gap = await client.catchUp("home", "0");
  expect(gap).toHaveLength(102);
  expect(gap[0].id).toBe("102");
  expect(gap.at(-1)?.id).toBe("1");
  client.dispose();
});

test("网盘、提及、纯投票及投票提交沿用设备授权", async () => {
  const { client, calls } = clientWith(({ path, body }) => {
    if (path === "i") return Response.json(user);
    if (path === "drive/files") return Response.json([
      { id: "clip", type: "video/mp4", url: origin + "/video.mp4" },
      { id: "file", type: "image/jpeg", url: origin + "/image.jpg" },
    ]);
    if (path === "users/search-by-username-and-host") return Response.json([user]);
    if (path === "emojis") return Response.json({ emojis: [{ name: "camp", url: origin + "/emoji/camp.webp" }] });
    if (path === "notes/create") return Response.json({ createdNote: { ...note, ...(body as object) } });
    if (path === "notes/polls/vote") return new Response(null, { status: 204 });
    throw Error("Unexpected API " + path);
  });
  await client.restore();
  expect((await client.driveFiles({ limit: 12, untilId: "next" })).map(row => row.id)).toEqual(["file"]);
  expect(calls[1].body).toEqual({ limit: 12, untilId: "next", type: "image/*" });
  expect(await client.searchLocalUsers("@local")).toEqual([user]);
  expect(calls[2].body).toEqual({ username: "local", host: null, detail: false, limit: 10 });
  const poll = { choices: ["日落", "星空"], multiple: true, expiredAfter: 60000 };
  await client.createNote({ visibility: "home", poll });
  expect(calls[3].body).toEqual({ visibility: "home", poll });
  await client.vote("post", 1);
  expect(calls[4]).toMatchObject({ path: "notes/polls/vote", body: { noteId: "post", choice: 1 } });
  expect(calls.slice(1).every(call => call.headers.Authorization === "Bearer cs_device")).toBe(true);
  for (const choices of [["日落"], ["日落", " 日落 "], ["星空", "月".repeat(51)]]) {
    await expect(client.createNote({ poll: { choices, multiple: false }, visibility: "home" }))
      .rejects.toMatchObject({ code: "INVALID_POLL" });
  }
  await expect(client.createNote({ poll: { ...poll, expiredAfter: 0 }, visibility: "home" }))
    .rejects.toMatchObject({ code: "ALREADY_EXPIRED" });
  expect(calls.length).toBe(5);
  expect((await client.listEmojis())[0].name).toBe("camp");
  expect(calls[5].headers.Authorization).toBeUndefined();
  client.dispose();
});

test("发送核对包含本人回复、转帖和频道帖，保留附件、可见范围及时间", async () => {
  const reply = {
    ...note, replyId: "original", visibility: "specified", visibleUserIds: ["friend"],
    createdAt: "2026-12-01T01:02:03.000Z", fileIds: ["photo"],
  };
  const { client, calls } = clientWith(({ path }) => path === "i" ? Response.json(user) : Response.json([reply]));
  await expect(client.userNotes(user.id)).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
  await client.restore();
  expect(await client.userNotes(user.id, { limit: 30 })).toEqual([reply]);
  expect(calls[1]).toMatchObject({
    path: "users/notes",
    body: { userId: user.id, limit: 30, withReplies: true, withRenotes: true, withChannelNotes: true },
    headers: { Authorization: "Bearer cs_device" },
  });
  client.dispose();
});

test("通知补取不会自动设为已读，用户明确操作才清空未读", async () => {
  const { client, calls } = clientWith(({ path }) => {
    if (path === "i") return Response.json(user);
    if (path === "i/notifications" || path === "i/notifications-grouped") return Response.json([]);
    return new Response(null, { status: 204 });
  });
  await client.restore();
  await client.notifications({ untilId: "older" });
  await client.catchUpNotifications("latest");
  await client.notifications({ limit: 20 }, ["mention"]);
  await client.notifications({ limit: 20 }, ["reply"], false);
  await client.catchUpNotifications("plain", false);
  await client.markNotificationsRead();
  expect(calls.slice(1).map(call => call.path)).toEqual([
    "i/notifications-grouped", "i/notifications-grouped", "i/notifications-grouped",
    "i/notifications", "i/notifications", "notifications/mark-all-as-read",
  ]);
  expect(calls[1].body).toEqual({ markAsRead: false, untilId: "older" });
  expect(calls[2].body).toMatchObject({ markAsRead: false, sinceId: "latest" });
  expect(calls[3].body).toEqual({ markAsRead: false, limit: 20, excludeTypes: ["mention"] });
  expect(calls[4].body).toEqual({ markAsRead: false, limit: 20, excludeTypes: ["reply"] });
  expect(calls[5].body).toMatchObject({ markAsRead: false, sinceId: "plain" });
  client.dispose();
});

test("分组补取按聚合前的 100 条计页，连续满页后从最新页继续取前一页", async () => {
  const reactions = Array.from({ length: 100 }, () => ({ user, reaction: "👍" }));
  const users = Array.from({ length: 100 }, () => user);
  const { client, calls } = clientWith(({ path, body }) => {
    if (path === "i") return Response.json(user);
    const page = body as { sinceId?: string; untilId?: string };
    if (page.sinceId === "start") return Response.json([{ id: "a", type: "reaction:grouped", reactions }]);
    if (page.sinceId === "a") return Response.json([{ id: "b", type: "renote:grouped", users }]);
    if (page.untilId === "head") return Response.json([{ id: "before", type: "reply" }]);
    return Response.json([{ id: "head", type: "reaction:grouped", reactions }]);
  });
  await client.restore();
  const rows = await client.catchUpNotifications("start");
  expect(rows.map(item => item.id)).toEqual(["head", "before"]);
  expect(calls.slice(1).map(call => call.body)).toEqual([
    { sinceId: "start", limit: 100, markAsRead: false }, { sinceId: "a", limit: 100, markAsRead: false },
    { limit: 100, markAsRead: false }, { untilId: "head", limit: 100, markAsRead: false },
  ]);
  expect(calls.slice(1).every(call => call.path === "i/notifications-grouped")).toBe(true);
  client.dispose();
});

test("图片用 multipart 上传，可取消，回复使用上传的 ID，拒绝重复点击", async () => {
  const { client, calls } = clientWith(({ path }) => {
    if (path === "i") return Response.json(user);
    if (path === "drive/files/create") return Response.json({ id: "image", url: origin + "/image" });
    return Response.json({ createdNote: note });
  });
  await client.restore();
  const file = new File(["local test"], "照片.jpg", { type: "image/jpeg" });
  await expect(client.upload(file, AbortSignal.abort())).rejects.toMatchObject({ code: "CANCELLED" });
  const uploaded = await client.upload(file);
  expect(calls[1].headers["Content-Type"]).toBeUndefined();
  expect(((calls[1].body as FormData).get("file") as File).name).toBe(file.name);
  const payload = { fileIds: [uploaded.id], visibility: "followers", replyId: "original", cw: "剧透" } as const;
  const post = client.createNote({ ...payload, fileIds: [uploaded.id] });
  await expect(client.createNote({ ...payload, fileIds: [uploaded.id] })).rejects.toMatchObject({ code: "SUBMIT_BUSY" });
  expect((await post).id).toBe(note.id);
  expect(calls[2].body).toEqual(payload);
  expect(calls).toHaveLength(3);
  client.dispose();
});

test("发送结果未知和限流均不会自动重放，回应与撤销保留各自协议", async () => {
  const { client, calls } = clientWith(({ path }) => {
    if (path === "i") return Response.json(user);
    if (path === "notes/create") throw new Error("connection lost");
    if (path === "notes/reactions/delete") return new Response(null, { status: 429, headers: { "Retry-After": "7" } });
    return new Response(null, { status: 204 });
  });
  await client.restore();
  await expect(client.createNote({ text: "请核对", visibility: "public" })).rejects.toMatchObject({ code: "SUBMISSION_UNKNOWN" });
  await client.react(note.id, "⭐");
  await expect(client.react(note.id, null)).rejects.toMatchObject({ status: 429, retryAfter: 7 });
  expect(calls[2]).toMatchObject({ path: "notes/reactions/create", body: { noteId: note.id, reaction: "⭐" } });
  expect(calls[3]).toMatchObject({ path: "notes/reactions/delete", body: { noteId: note.id } });
  expect(calls).toHaveLength(4);
  client.dispose();
});
