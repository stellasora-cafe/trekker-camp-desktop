// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch } from "../../tests/fixtures";
import { canAdminister } from "../camp/administration";
import { createAdminWebhooks, newWebhook, systemEvents, type Recipient } from "../camp/admin-webhooks";
import { matchRecipient } from "./AdministrationWebhooks";

const hooks = "admin/system-webhook/";
const reports = "admin/abuse-report/notification-recipient/";
const hook = { ...newWebhook(), id: "hook1", name: "合成 Hook", secret: "synthetic-only", latestStatus: 204,
  latestSentAt: null, url: "https://example.invalid/fixture" };
const staff = { ...author, isModerator: true };
const mail: Recipient = { id: "a", method: "email", isActive: true, name: "通知 A", userId: "u1",
  user: { id: "u1", username: "tester", name: "合成用户" } };
const relay: Recipient = { id: "b", method: "webhook", isActive: false, name: "通知 B", systemWebhookId: hook.id, systemWebhook: hook };
const sent = (app: App, endpoint: string) => app.requests().filter(r => r.url.endsWith("/api/client/" + endpoint));
const last = (app: App, endpoint: string) => JSON.parse(sent(app, endpoint).at(-1)!.body || "{}");

async function enter(page: "hooks" | "recipients") {
  const app = await open("../../App.tsx", { ...launch({ width: 1060, height: 2100, routes: {
    i: { body: staff }, "admin/abuse-user-reports": { body: [] },
    "admin/show-users": req => ({ body: JSON.parse(req.body || "{}").offset === 0 ? [mail.user] : [] }),
    [hooks + "list"]: { body: [hook] }, [hooks + "show"]: { body: hook },
    [hooks + "create"]: { body: hook }, [hooks + "update"]: { body: hook },
    [hooks + "test"]: { status: 204 }, [hooks + "delete"]: { status: 204 },
    [reports + "list"]: { body: [relay, mail] }, [reports + "show"]: { body: relay },
    [reports + "create"]: { body: mail }, [reports + "update"]: { body: relay }, [reports + "delete"]: { status: 204 },
  } }), clock: {}, reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-admin");
  await app.waitFor("administration");
  if (page === "hooks") {
    await app.press("admin-system-webhook");
    await app.waitFor("system-webhook-hook1");
  } else {
    await app.press("admin-abuses");
    await app.waitFor("admin-report-recipients");
    await app.press("admin-report-recipients");
    await app.waitFor("report-recipient-a");
  }
  return app;
}

test("moderator routes, webhook defaults, and secret-free list models", async () => {
  for (const route of ["/admin/system-webhook", "/admin/abuse-report-notification-recipient"]) {
    expect(canAdminister(author, route)).toBe(false);
    expect(canAdminister(staff, route)).toBe(true);
    expect(canAdminister({ ...author, isAdmin: true }, route)).toBe(true);
  }
  expect(newWebhook().isActive).toBe(true);
  expect(newWebhook().on).toHaveLength(5);
  const api = createAdminWebhooks(async <T>(endpoint: string) =>
    (endpoint === hooks + "list" ? [hook] : endpoint === hooks + "show" ? hook : [relay, mail]) as T);
  const recipients = await api.recipients();
  expect(recipients.map(r => r.id)).toEqual(["a", "b"]);
  expect(JSON.stringify([await api.list(), recipients]).includes(hook.secret)).toBe(false);
  expect((await api.show(hook.id)).secret).toBe(hook.secret);
  let rejected = false;
  try { await api.show("different"); } catch { rejected = true; }
  expect(rejected).toBe(true);
});

test("recipient filters match method or a case-sensitive keyword and delivery fields stay exclusive", async () => {
  expect(matchRecipient(mail, "", "tester")).toBe(true);
  expect(matchRecipient(mail, "", "Tester")).toBe(false);
  expect(matchRecipient(relay, "email", "合成 Hook")).toBe(true);
  expect(matchRecipient(relay, "webhook", "无")).toBe(true);
  expect(matchRecipient(mail, "webhook", "无")).toBe(false);
  const calls: unknown[] = [];
  const api = createAdminWebhooks(async <T>(endpoint: string, body?: object) => {
    calls.push([endpoint, body]);
    return undefined as T;
  });
  await api.saveRecipient({ ...mail, systemWebhookId: hook.id });
  await api.saveRecipient({ ...relay, userId: "ignored" }, relay.id);
  expect(calls).toEqual([
    [reports + "create", { name: "通知 A", isActive: true, method: "email", userId: "u1" }],
    [reports + "update", { id: "b", name: "通知 B", isActive: false, method: "webhook", systemWebhookId: "hook1" }],
  ]);
});

test("system webhook creation uses enabled events and deletion waits for confirmation", async () => {
  const app = await enter("hooks");
  await app.press("system-webhook-create");
  await app.waitFor("system-webhook-name");
  expect(app.shows("system-webhook-test-abuseReport")).toBe(false);
  await app.type("system-webhook-name", "桌面测试");
  await app.type("system-webhook-url", hook.url);
  await app.type("system-webhook-secret", hook.secret);
  await app.press("system-webhook-abuseReport");
  expect(sent(app, hooks + "create")).toHaveLength(0);
  await app.press("system-webhook-save");
  await app.waitUntil(() => sent(app, hooks + "list").length === 2);
  expect(last(app, hooks + "create")).toEqual({ name: "桌面测试", url: hook.url, secret: hook.secret,
    isActive: true, on: systemEvents.slice(1) });
  expect(sent(app, hooks + "test")).toHaveLength(0);
  await app.press("system-webhook-hook1");
  await app.press("system-webhook-hook1-delete");
  await app.press("system-webhook-remove-cancel");
  expect(sent(app, hooks + "delete")).toHaveLength(0);
  await app.press("system-webhook-hook1-delete");
  await app.press("system-webhook-remove-confirm");
  await app.waitUntil(() => sent(app, hooks + "delete").length === 1);
  expect(last(app, hooks + "delete")).toEqual({ id: hook.id });
});

test("editor sends a synthetic test only on click, with the current draft override", async () => {
  const app = await enter("hooks");
  await app.press("system-webhook-hook1");
  await app.press("system-webhook-hook1-edit");
  await app.waitFor("system-webhook-secret");
  await app.clear("system-webhook-secret");
  await app.type("system-webhook-secret", "changed-fixture");
  expect(sent(app, hooks + "test")).toHaveLength(0);
  await app.press("system-webhook-test-abuseReport");
  await app.waitUntil(() => sent(app, hooks + "test").length === 1);
  expect(last(app, hooks + "test")).toEqual({ webhookId: hook.id, type: "abuseReport",
    override: { url: hook.url, secret: "changed-fixture" } });
  expect(sent(app, hooks + "update")).toHaveLength(0);
  await app.clock!.fastForward(1100);
  await app.waitUntil(() => !app.shows("waiting-dialog"));
  await app.press("system-webhook-save");
  await app.waitUntil(() => sent(app, hooks + "update").length === 1);
  expect(last(app, hooks + "update")).toEqual({ ...newWebhook(), id: hook.id, name: hook.name, url: hook.url, secret: "changed-fixture" });
});

test("report notification email chooses the first local moderator and paginates until empty", async () => {
  const app = await enter("recipients");
  expect(last(app, reports + "list")).toEqual({ method: ["email", "webhook"] });
  await app.type("report-recipient-query", "tester");
  expect(app.shows("report-recipient-b")).toBe(false);
  await app.press("report-recipient-create");
  await app.waitFor("report-recipient-user");
  expect(sent(app, "admin/show-users")).toHaveLength(2);
  expect(last(app, "admin/show-users")).toEqual({ limit: 100, offset: 1, state: "adminOrModerator", origin: "local" });
  await app.type("report-recipient-name", "合成通知");
  await app.press("report-recipient-save");
  await app.waitUntil(() => sent(app, reports + "create").length === 1);
  expect(last(app, reports + "create")).toEqual({ name: "合成通知", method: "email", userId: "u1", isActive: true });
  expect(sent(app, hooks + "test")).toHaveLength(0);
});

test("recipient editing can cancel the nested webhook editor without losing the parent draft", async () => {
  const app = await enter("recipients");
  await app.press("report-recipient-b-edit");
  await app.waitFor("report-recipient-hook-open");
  await app.clear("report-recipient-name");
  await app.type("report-recipient-name", "更名");
  await app.press("report-recipient-hook-open");
  await app.waitFor("system-webhook-secret");
  expect(last(app, hooks + "show")).toEqual({ id: hook.id });
  await app.press("system-webhook-cancel");
  await app.waitUntil(() => !app.shows("system-webhook-editor"));
  await app.press("report-recipient-save");
  await app.waitUntil(() => sent(app, reports + "update").length === 1);
  expect(last(app, reports + "update")).toEqual({ id: relay.id, name: "更名", method: "webhook",
    systemWebhookId: hook.id, isActive: false });
  expect(sent(app, hooks + "update")).toHaveLength(0);
  expect(sent(app, hooks + "test")).toHaveLength(0);
});
