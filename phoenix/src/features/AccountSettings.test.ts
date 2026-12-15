// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch } from "../../tests/fixtures";
import { createAccountSettings, parseWordRules } from "../camp/accountSettings";
import { settingsTitle } from "./Settings";

const requests = (app: App, path: string) => app.requests().filter(r => r.url.endsWith("/api/client/" + path));
const body = (app: App, path: string) => JSON.parse(requests(app, path).at(-1)!.body || "{}");
type Routes = NonNullable<Parameters<typeof launch>[0]>["routes"];
async function settings(page: string, routes: Routes = {}) {
  const app = await open("../../App.tsx", { ...launch({ width: 940, height: 1220, routes }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-settings");
  await app.press("settings-" + page);
  await app.waitFor("account-settings");
  return app;
}

test("settings routes and Web word mute syntax retain expressions and grouped words", () => {
  for (const page of ["profile", "avatar-decoration", "privacy", "notifications", "devices", "drive", "drive/cleaner", "mute-block",
    "connect", "apps", "account-data", "webhook/new", "webhook/edit/abc", "other"]) {
    expect(!!settingsTitle("/settings/" + page)).toBe(true);
  }
  for (const path of ["/settings", "/settings/security", "/settings/webhook/edit/", "/settings/webhook/edit/x/y", "/settings/profile/foo", "//other/settings/profile"]) {
    expect(settingsTitle(path)).toBeUndefined();
  }
  expect(parseWordRules("  旅人 营地\n  \n/a b/i\n月亮 ")).toEqual([["旅人", "营地"], "/a b/i", ["月亮"]]);
  let bad = false;
  try { parseWordRules("/[/i"); } catch { bad = true; }
  expect(bad).toBe(true);
});

test("settings projection rejects stale accounts and excludes secret fields", async () => {
  const api = createAccountSettings(async <T>(endpoint: string) => (endpoint === "i/webhooks/list"
    ? [{ id: "hook", name: "测试", url: "https://example.invalid/?private=1", secret: "private" }]
    : { ...author, email: "private", token: "private", notificationRecieveConfig: { mention: { type: "following" } } }) as T);
  expect(JSON.stringify(await api.read(author.id)).includes("private")).toBe(false);
  expect(JSON.stringify(await api.webhooks()).includes("private")).toBe(false);
  let rejected = false;
  try { await api.read("another"); } catch { rejected = true; }
  expect(rejected).toBe(true);
});

test("profile saves only the edited field and refreshes account state", async () => {
  let me = { ...author, location: "营地" };
  const app = await settings("profile", {
    i: () => ({ body: me }),
    "i/update": req => { me = { ...me, ...JSON.parse(req.body || "{}") }; return { body: me }; },
  });
  await app.waitFor("profile-name");
  await app.clear("profile-name");
  await app.type("profile-name", "新旅人");
  expect(requests(app, "i/update")).toHaveLength(0);
  const before = requests(app, "i").length;
  await app.press("profile-name-save");
  await app.waitUntil(() => requests(app, "i").length > before);
  expect(body(app, "i/update")).toEqual({ name: "新旅人" });
  expect(app.value("profile-location")).toBe("营地");
});

test("a privacy switch submits instantly without a second confirmation", async () => {
  const app = await settings("privacy", { "i/update": { body: { ...author, isLocked: true } } });
  await app.waitFor("settings-isLocked");
  await app.press("settings-isLocked");
  await app.waitUntil(() => requests(app, "i/update").length === 1);
  expect(body(app, "i/update")).toEqual({ isLocked: true });
  expect(app.shows("waiting-dialog")).toBe(false);
});

test("blocking menu sends the target account id only after choosing unblock", async () => {
  const app = await settings("mute-block", {
    "blocking/list": { body: [{ id: "record", blockee: { ...author, id: "other", username: "other" } }] },
    "blocking/delete": { status: 204 },
  });
  await app.waitFor("settings-blocking");
  expect(requests(app, "blocking/list")).toHaveLength(0);
  await app.press("settings-blocking");
  await app.waitFor("manage-blocking-other");
  await app.press("manage-blocking-other");
  expect(requests(app, "blocking/delete")).toHaveLength(0);
  await app.press("remove-blocking-other");
  await app.waitUntil(() => !app.shows("manage-blocking-other"));
  expect(body(app, "blocking/delete")).toEqual({ userId: "other" });
});

test("revoking another device requires the Web confirmation and leaves the desktop signed in", async () => {
  const date = "2026-12-10T18:22:06Z";
  const desktop = { id: "this", name: "Phoenix", platform: "Windows", kind: "desktop", createdAt: date, lastActiveAt: date, isCurrent: true };
  const app = await settings("devices", { "i/client-sessions": { body: [desktop,
    { ...desktop, id: "other", name: "浏览器", kind: "web", isCurrent: false }] } });
  await app.waitFor("revoke-other");
  await app.press("revoke-other");
  await app.press("device-revoke-cancel");
  expect(requests(app, "i/revoke-client-session")).toHaveLength(0);
  await app.press("revoke-other");
  await app.press("device-revoke-confirm");
  await app.waitUntil(() => !app.shows("revoke-other"));
  expect(body(app, "i/revoke-client-session")).toEqual({ sessionId: "other" });
  expect(app.shows("revoke-this")).toBe(true);
});

test("account archives map mute and muting and reject Webhook responses from another account", async () => {
  const calls: [string, object | undefined][] = [];
  const api = createAccountSettings(async <T>(path: string, params?: object) => {
    calls.push([path, params]);
    return { ...author, userId: "other", on: ["reaction"], token: "redacted", secret: "redacted" } as T;
  });
  await api.exportData("mute");
  await api.importData("mute", "file1");
  expect(calls).toEqual([["i/export-mute", {}], ["i/import-muting", { fileId: "file1" }]]);
  expect(JSON.stringify(await api.accountInfo(author.id)).includes("redacted")).toBe(false);
  let rejected = false;
  try { await api.webhook(author.id, author.id); } catch { rejected = true; }
  expect(rejected).toBe(true);
});

test("account data only imports permitted categories and sends the selected drive file", async () => {
  const app = await settings("account-data", {
    i: { body: { ...author, policies: { canImportFollowing: true, canImportMuting: false } } },
    "drive/folders": { body: [] }, "drive/files": { body: [{ id: "list", name: "list.csv", type: "text/csv" }] },
    "i/import-following": { status: 204 },
  });
  await app.waitFor("archive-mute");
  await app.press("archive-mute");
  expect(app.shows("export-mute")).toBe(true);
  expect(app.shows("import-mute")).toBe(false);
  await app.press("archive-mute");
  await app.press("archive-following");
  await app.press("archive-replies");
  await app.press("import-following");
  await app.press("archive-choose");
  await app.waitFor("archive-pick-list");
  expect(requests(app, "i/import-following")).toHaveLength(0);
  await app.press("archive-pick-list");
  await app.waitUntil(() => requests(app, "i/import-following").length === 1);
  expect(body(app, "i/import-following")).toEqual({ fileId: "list", withReplies: true });
  expect(requests(app, "drive/files/create")).toHaveLength(0);
});

test("account exports submit the Web filters with no import for a moved account", async () => {
  const app = await settings("account-data", {
    i: { body: { ...author, movedTo: "moved", policies: { canImportFollowing: true } } },
    "i/export-following": { status: 204 },
  });
  await app.waitFor("archive-following");
  await app.press("archive-following");
  expect(app.shows("import-following")).toBe(false);
  await app.press("archive-ignore-muted");
  await app.press("export-following");
  await app.waitUntil(() => requests(app, "i/export-following").length === 1);
  expect(body(app, "i/export-following")).toEqual({ excludeMuting: true, excludeInactive: false });
});

test("new Webhook starts with Web defaults and no automatic test request", async () => {
  const app = await settings("connect", { "i/webhooks/list": { body: [] }, "i/webhooks/create": { body: {} } });
  await app.press("settings-hook-new");
  await app.waitFor("hook-name");
  await app.type("hook-name", "示例");
  await app.type("hook-url", "https://example.invalid");
  await app.press("hook-follow");
  await app.press("hook-save");
  await app.waitUntil(() => requests(app, "i/webhooks/create").length === 1);
  expect(body(app, "i/webhooks/create")).toEqual({ name: "示例", url: "https://example.invalid", secret: "",
    on: ["followed", "note", "reply", "renote", "reaction", "mention"] });
  expect(requests(app, "i/webhooks/test")).toHaveLength(0);
  expect(requests(app, "i/webhooks/show")).toHaveLength(0);
});

test("editing a Webhook does not test or delete it until asked", async () => {
  const entry = { id: "h1", userId: author.id, name: "示例", url: "https://example.invalid", secret: "",
    active: true, on: ["follow", "unfollow"] };
  const app = await settings("connect", {
    "i/webhooks/list": { body: [entry] }, "i/webhooks/show": { body: entry },
    "i/webhooks/test": { status: 204 }, "i/webhooks/update": { status: 204 }, "i/webhooks/delete": { status: 204 },
  });
  await app.waitFor("settings-hook-h1");
  expect(requests(app, "i/webhooks/show")).toHaveLength(0);
  await app.press("settings-hook-h1");
  await app.waitFor("hook-name");
  await app.press("hook-mention");
  expect(requests(app, "i/webhooks/test")).toHaveLength(0);
  await app.press("hook-test-mention");
  await app.waitUntil(() => requests(app, "i/webhooks/test").length === 1 && !app.shows("waiting-dialog"));
  expect(body(app, "i/webhooks/test")).toEqual({ webhookId: "h1", type: "mention", override: { url: entry.url, secret: "" } });
  await app.press("hook-active");
  await app.press("hook-save");
  await app.waitUntil(() => requests(app, "i/webhooks/update").length === 1 && !app.shows("waiting-dialog"));
  expect(body(app, "i/webhooks/update")).toEqual({ webhookId: "h1", name: "示例", url: entry.url,
    secret: "", on: ["follow", "mention", "unfollow"], active: false });
  await app.press("hook-delete");
  await app.press("hook-delete-cancel");
  expect(requests(app, "i/webhooks/delete")).toHaveLength(0);
  await app.press("hook-delete");
  await app.press("hook-delete-confirm");
  await app.waitFor("settings-hook-new");
  expect(body(app, "i/webhooks/delete")).toEqual({ webhookId: "h1" });
});

test("other account settings show role policies and mark all chats read by user action", async () => {
  const app = await settings("other", {
    i: { body: { ...author, roles: [{ id: "traveller", name: "旅人" }], policies: { chatAvailability: "available" } } },
    "chat/read-all": { status: 204 },
  });
  await app.waitFor("account-info");
  await app.press("account-info");
  await app.press("account-policies");
  await app.press("account-roles");
  expect(app.shows("account-role-traveller")).toBe(true);
  expect(requests(app, "chat/read-all")).toHaveLength(0);
  await app.press("account-chat-read");
  await app.waitUntil(() => requests(app, "chat/read-all").length === 1);
  expect(body(app, "chat/read-all")).toEqual({});
});
