// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch } from "../../tests/fixtures";
import { canAdminister, createAdministration, type Report } from "../camp/administration";
import { administrationTitle } from "./Administration";
import { activeGraph, heatGraph, heatWeeks, retentionDays, retentionGraph } from "./AdministrationCharts";
import { archiveTime } from "./AdministrationReports";

type Routes = NonNullable<Parameters<typeof launch>[0]>["routes"];
const requests = (app: App, path: string) => app.requests().filter(r => r.url.endsWith("/api/client/" + path));
const body = (app: App, path: string) => JSON.parse(requests(app, path).at(-1)!.body || "{}");
const moderator = { ...author, isModerator: true };
const admin = { ...author, isAdmin: true };
const other = { ...author, id: "other", name: "测试", username: "tester", createdAt: "2026-01-01T00:00:00Z" };
const report = { id: "r1", createdAt: other.createdAt, resolved: false, targetUserId: other.id, targetUser: other,
  reporterId: author.id, reporter: author, comment: "测试" };
const file = { id: "f1", name: "demo.png", isSensitive: true, size: 2, createdAt: other.createdAt, md5: "example",
  userId: other.id, type: "image/png", url: "", thumbnailUrl: null };

async function enter(page: string, routes: Routes, who = moderator as typeof author) {
  const app = await open("../../App.tsx", { ...launch({ width: 1040, height: 1340, routes: {
    i: { body: who }, "admin/abuse-user-reports": { body: [] }, ...routes,
  } }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  if (who.isModerator || who.isAdmin) {
    await app.press("nav-admin");
    await app.waitFor("administration");
    if (page) await app.press("admin-" + page);
  }
  return app;
}

test("admin routes separate staff, admin and role policy permissions", () => {
  for (const path of ["/admin", "/admin/users", "/admin/user/u", "/admin/file/a", "/admin/abuses", "/admin/announcements"]) {
    expect(!!administrationTitle(path)).toBe(true);
    expect(canAdminister(author, path)).toBe(false);
    expect(canAdminister(moderator, path)).toBe(true);
  }
  expect(!!administrationTitle("/admin/file/a/b")).toBe(false);
  expect(!!administrationTitle("/admin/user/")).toBe(false);
  expect(canAdminister(moderator, "/admin/modlog")).toBe(false);
  expect(canAdminister(admin, "/admin/modlog")).toBe(true);
  const emojiManager = { ...author, policies: { ltlAvailable: true, canManageCustomEmojis: true } };
  expect(canAdminister(emojiManager, "/custom-emojis-manager")).toBe(true);
  expect(canAdminister(emojiManager, "/admin/emojis")).toBe(false);
  expect(canAdminister(emojiManager, "/avatar-decorations")).toBe(false);
  expect(canAdminister(admin, "/admin/avatar-decorations")).toBe(true);
});

test("ordinary accounts make no staff requests and cannot see the control panel", async () => {
  const app = await enter("", {}, author);
  expect(app.shows("nav-admin")).toBe(false);
  expect(requests(app, "admin/abuse-user-reports")).toHaveLength(0);
});

test("overview maps local Sundays, cohort dates and zero users to the Web chart labels and colors", () => {
  expect([399, 400, 600, 601, 700, 701].map(heatWeeks)).toEqual([10, 25, 25, 25, 25, 50]);
  expect([399, 400, 600, 601].map(retentionDays)).toEqual([5, 7, 7, 10]);
  const sunday = new Date(2024, 2, 3, 12);
  const heat = heatGraph([6, 3, 0, 3], 10, sunday);
  expect(heat.cells[3]).toMatchObject({ date: "2024-03-03", row: 0, col: 10, alpha: 1 });
  expect(heat.cells[2]).toMatchObject({ date: "2024-03-02", row: 6, col: 9, alpha: 0.75 });
  expect(heat.cells[0].date).toBe("2024-02-29");
  expect(heatGraph([0, 0, 0], 10, sunday).cells[1].alpha).toBe(0);
  const cohort = retentionGraph([
    { createdAt: new Date(2024, 2, 2, 12).toISOString(), users: 0, data: {} },
    { createdAt: new Date(2024, 2, 1, 12).toISOString(), users: 8, data: { "2024-03-03": 1, "2024-03-02": 3 } },
  ], 5);
  expect(cohort.cells[1]).toMatchObject({ date: "2024/03/02", text: "Active: 3 (38%)", alpha: 0.375 });
  expect(cohort.cells[3]).toMatchObject({ text: "Active: 0 (-%)", alpha: 0 });
  expect(activeGraph([7, 8], [2, 4], sunday).cells.map(c => c.text)).toEqual(["Read: 8   Write: 4", "Read: 7   Write: 2"]);
});

test("overview displays live local series, switches heat sources, folds and opens a moderator account", async () => {
  const app = await enter("overview", {
    stats: { body: { originalUsersCount: 42, originalNotesCount: 201, instances: 1 } },
    "get-online-users-count": { body: { count: 8 } },
    emojis: { body: { emojis: [{ name: "camp", url: "/emoji/camp" }] } },
    "charts/users": { body: { local: { total: [42, 40] } } },
    "charts/active-users": req => ({ body: {
      read: [9, 7, 6, 5, 3, 2, 1], write: [4, 3, 3, 2, 1, 1, 0],
      readWrite: Array(JSON.parse(req.body!).limit).fill(17),
    } }),
    "charts/notes": { body: { local: { total: [201, 204], inc: Array(175).fill(46) } } },
    retention: { body: [{ createdAt: other.createdAt, users: 5, data: { "2026-01-02": 4 } }] },
    "admin/show-users": { body: [other] }, "charts/user/notes": { body: { inc: [5, 0, 1] } },
    "users/show": { body: other }, "admin/show-user": { body: { roles: [] } },
  });
  await app.waitFor("admin-heat");
  await app.waitFor("admin-active");
  await app.waitFor("admin-retention");
  await app.waitFor("admin-person-other");
  await app.waitFor("admin-moderator-other");
  expect(app.shows("+2")).toBe(true);
  expect(app.shows("-3")).toBe(true);
  expect(app.shows("Online")).toBe(true);
  expect(app.shows("Custom emojis")).toBe(true);
  expect(body(app, "charts/users")).toEqual({ span: "day", limit: 2 });
  expect(body(app, "charts/user/notes")).toEqual({ userId: "other", span: "day", limit: 17 });
  expect(requests(app, "charts/active-users").some(req => JSON.parse(req.body!).limit === 7)).toBe(true);
  expect(app.accessibility("admin-heat")?.value?.endsWith(" 17")).toBe(true);
  expect(app.accessibility("admin-retention")?.value?.endsWith("Active: 4 (80%)")).toBe(true);
  await app.press("admin-active");
  await app.keyboard.press("Home");
  expect(app.accessibility("admin-active")?.value?.endsWith("Read: 1   Write: 0")).toBe(true);
  await app.keyboard.press("End");
  expect(app.accessibility("admin-active")?.value?.endsWith("Read: 9   Write: 4")).toBe(true);
  await app.press("admin-heat-source");
  await app.keyboard.press("ArrowDown");
  await app.keyboard.press("Enter");
  await app.waitUntil(() => app.accessibility("admin-heat")?.value?.endsWith(" 46") === true);
  expect(body(app, "charts/notes")).toEqual({ limit: 175, span: "day" });
  await app.press("admin-section-retention");
  await app.press("admin-section-retention");
  expect(requests(app, "retention")).toHaveLength(1);
  await app.press("admin-moderator-other");
  await app.waitFor("admin-user-note");
  expect(body(app, "admin/show-user")).toEqual({ userId: "other" });
});

test("moderation responses omit private account and file transport fields and guard encrypted reports", async () => {
  const calls: string[] = [];
  const api = createAdministration(async <T>(path: string) => {
    calls.push(path);
    const data = path === "admin/show-user" ? { email: "private", signins: ["private"] } : path === "users/show" ? other :
      path === "admin/drive/show-file" ? { ...file, requestHeaders: "private", accessKey: "private" } : file;
    return data as T;
  });
  expect(JSON.stringify(await api.user("other")).includes("private")).toBe(false);
  expect(JSON.stringify(await api.file("f1")).includes("private")).toBe(false);
  let blocked = 0;
  for (const item of [{ ...report, heartlink: { state: "pending" } }, { ...report, resolved: true }]) {
    try { await api.resolve(item as Report, "reject"); } catch { blocked++; }
  }
  expect(blocked).toBe(2);
  expect(calls.includes("admin/resolve-abuse-user-report")).toBe(false);
});

test("admin local user list uses offset and confirms suspension before sending", async () => {
  let suspended = false;
  const app = await enter("users", {
    "admin/show-users": { body: [other] }, "users/show": { body: other },
    "admin/show-user": () => ({ body: { isSuspended: suspended, moderationNote: "原文" } }),
    "admin/suspend-user": () => { suspended = true; return { status: 204 }; },
    "admin/update-user-note": { status: 204 },
  });
  await app.waitFor("admin-person-other");
  expect(body(app, "admin/show-users")).toEqual({ origin: "local", hostname: null, username: "", limit: 10, offset: 0, sort: "+createdAt", state: "all" });
  await app.press("admin-person-other");
  await app.waitFor("admin-user-note");
  await app.clear("admin-user-note");
  await app.type("admin-user-note", "笔记");
  await app.press("admin-user-note-save");
  await app.waitUntil(() => requests(app, "admin/update-user-note").length === 1);
  expect(body(app, "admin/update-user-note")).toEqual({ userId: "other", text: "笔记" });
  await app.press("admin-suspend");
  await app.press("admin-suspend-user-cancel");
  expect(requests(app, "admin/suspend-user")).toHaveLength(0);
  await app.press("admin-suspend");
  await app.press("admin-suspend-user-confirm");
  await app.waitUntil(() => requests(app, "admin/show-user").length === 2);
  expect(body(app, "admin/suspend-user")).toEqual({ userId: "other" });
  expect(requests(app, "admin/get-user-ips")).toHaveLength(0);
});

test("file moderation checks both sources and confirms edits and deletion", async () => {
  const app = await enter("files", {
    "admin/drive/files": { body: [file] }, "drive/files/show": { body: file }, "admin/drive/show-file": { body: file },
    "drive/files/update": { body: { ...file, isSensitive: false } }, "drive/files/delete": { status: 204 },
  });
  await app.waitFor("admin-file-f1");
  await app.press("admin-file-f1");
  await app.waitFor("admin-sensitive");
  expect(body(app, "admin/drive/show-file")).toEqual({ fileId: "f1" });
  await app.press("admin-sensitive");
  expect(requests(app, "drive/files/update")).toHaveLength(0);
  await app.press("admin-sensitive-confirm");
  await app.waitUntil(() => requests(app, "drive/files/update").length === 1 && !app.shows("waiting-dialog"));
  expect(body(app, "drive/files/update")).toEqual({ fileId: "f1", isSensitive: false });
  await app.press("admin-remove");
  await app.press("admin-remove-cancel");
  expect(requests(app, "drive/files/delete")).toHaveLength(0);
});

test("Heartlink reports stay in the Web workflow while ordinary reports can be resolved", async () => {
  const linked = { ...report, id: "r2", heartlink: { state: "pending" } };
  const app = await enter("abuses", {
    "admin/abuse-user-reports": { body: [linked, report] }, "admin/resolve-abuse-user-report": { status: 204 },
  });
  await app.waitFor("case-r2");
  await app.press("case-r2");
  expect(app.shows("case-heartlink-r2")).toBe(true);
  expect(app.shows("accept-r2")).toBe(false);
  await app.press("case-r2");
  await app.press("case-r1");
  await app.press("accept-r1");
  await app.waitUntil(() => requests(app, "admin/resolve-abuse-user-report").length === 1);
  expect(body(app, "admin/resolve-abuse-user-report")).toEqual({ reportId: "r1", resolvedAs: "accept" });
});

test("announcement dates use local time and preserve original seconds on an unchanged edit", () => {
  const date = new Date(2027, 1, 23, 9, 4, 51, 600);
  expect(archiveTime("2027-02-23T09:04", date.toISOString())).toBe(date.getTime());
  expect(archiveTime("2027-02-23 09:04")).toBe(new Date(2027, 1, 23, 9, 4).getTime());
  expect(archiveTime("")).toBe(null);
  expect(Number.isNaN(archiveTime("2027-02-30T00:00"))).toBe(true);
});

test("reactivating an expired announcement clears only its former archive deadline", async () => {
  const fields = { title: "测试", text: "内容", imageUrl: null, icon: "info", display: "normal",
    forExistingUsers: false, silence: true, needConfirmationToRead: false };
  const app = await enter("announcements", {
    "admin/announcements/list": { body: [{ ...fields, id: "a", isActive: false, createdAt: other.createdAt, autoArchiveAt: "2001-01-01T00:00:00Z" }] },
    "admin/announcements/update": { status: 204 },
  });
  await app.waitFor("announcement-a");
  await app.press("announcement-a");
  await app.press("announcement-a-archive");
  await app.waitUntil(() => requests(app, "admin/announcements/update").length === 1);
  expect(body(app, "admin/announcements/update")).toEqual({ ...fields, id: "a", isActive: true, autoArchiveAt: null });
});

const smile = {
  id: "moon", name: "moon", url: "", aliases: ["月"], category: "星空", license: null, localOnly: true,
  isSensitive: false, roleIdsThatCanBeUsedThisEmojiAsReaction: ["role"],
};

test("local emoji updates preserve the current role restriction and existing image", async () => {
  const app = await enter("emojis", {
    "admin/emoji/list": { body: [smile] }, "admin/emoji/update": { status: 204 },
  }, admin);
  await app.waitFor("admin-emoji-moon");
  await app.press("admin-emoji-moon");
  await app.waitFor("asset-name");
  await app.clear("asset-name");
  await app.type("asset-name", "luna");
  await app.press("asset-save");
  await app.waitUntil(() => requests(app, "admin/emoji/update").length === 1);
  expect(body(app, "admin/emoji/update")).toEqual({ id: "moon", name: "luna", aliases: ["月"], category: "星空",
    license: null, localOnly: true, isSensitive: false, roleIdsThatCanBeUsedThisEmojiAsReaction: ["role"] });
  expect(requests(app, "admin/roles/list")).toHaveLength(0);
});

test("emoji bulk update carries only selected ids and honors the delete confirmation", async () => {
  const app = await enter("emojis", {
    "admin/emoji/list": { body: [smile, { ...smile, id: "star", name: "star" }] },
    "admin/emoji/set-category-bulk": { status: 204 },
  }, admin);
  await app.waitFor("admin-emoji-star");
  await app.press("emoji-select");
  await app.press("admin-emoji-star");
  await app.press("emoji-bulk-delete");
  await app.press("emoji-bulk-delete-cancel");
  expect(requests(app, "admin/emoji/delete-bulk")).toHaveLength(0);
  await app.press("emoji-bulk-set-category");
  await app.type("emoji-bulk-value", "新分类");
  await app.press("emoji-bulk-ok");
  await app.waitUntil(() => requests(app, "admin/emoji/set-category-bulk").length === 1);
  expect(body(app, "admin/emoji/set-category-bulk")).toEqual({ ids: ["star"], category: "新分类" });
});

test("avatar decoration editor preserves role ids and changes only its own record", async () => {
  const item = { id: "d1", name: "挂件", url: "https://example.invalid/decor.png", category: "星空",
    description: "示例", roleIdsThatCanBeUsedThisDecoration: ["r1"] };
  const app = await enter("avatar-decorations", {
    "admin/avatar-decorations/list": { body: [item] }, "admin/avatar-decorations/update": { status: 204 },
  }, admin);
  await app.waitFor("admin-decoration-d1");
  await app.press("admin-decoration-d1");
  await app.waitFor("asset-name");
  await app.clear("asset-name");
  await app.type("asset-name", "示例挂件");
  await app.press("asset-save");
  await app.waitUntil(() => requests(app, "admin/avatar-decorations/update").length === 1);
  expect(body(app, "admin/avatar-decorations/update")).toEqual({ ...item, name: "示例挂件" });
});

test("policy-only manager opens tools outside admin and sees only permitted actions", async () => {
  const app = await enter("", { "admin/emoji/list": { body: [smile] } },
    { ...author, policies: { ltlAvailable: true, canManageCustomEmojis: true } });
  await app.press("nav-instance");
  await app.press("instance-tools");
  expect(app.shows("tool-decorations")).toBe(false);
  await app.press("tool-emojis");
  await app.waitFor("admin-emoji-moon");
  expect(requests(app, "admin/abuse-user-reports")).toHaveLength(0);
  expect(requests(app, "admin/roles/list")).toHaveLength(0);
});

test("invites submit an explicit count and use the invite/delete endpoint", async () => {
  const ticket = { id: "id1", code: "example", used: false, createdAt: other.createdAt };
  const app = await enter("invites", {
    "admin/invite/list": { body: [ticket] }, "admin/invite/create": { body: [ticket] }, "invite/delete": { status: 204 },
  });
  await app.waitFor("invite-create");
  await app.press("invite-create");
  expect(requests(app, "admin/invite/create")).toHaveLength(0);
  await app.press("admin-create-tickets");
  await app.waitFor("admin-tickets-ok");
  expect(body(app, "admin/invite/create")).toEqual({ count: 1, expiresAt: null });
  await app.press("admin-tickets-ok");
  await app.waitFor("invite-id1");
  await app.press("invite-id1");
  await app.press("delete-invite-id1");
  await app.waitUntil(() => requests(app, "invite/delete").length === 1);
  expect(body(app, "invite/delete")).toEqual({ inviteId: "id1" });
});

test("protected manual role members are visible but immutable to moderators", async () => {
  const role = { id: "r1", name: "测试角色", target: "manual", canEditMembersByModerator: false,
    policies: { canInvite: { useDefault: false, value: true, priority: 0 } } };
  const app = await enter("roles", {
    "admin/roles/list": { body: [role] }, "admin/roles/show": { body: role },
    "admin/roles/users": { body: [{ id: "a1", createdAt: other.createdAt, user: other }] },
  });
  await app.waitFor("role-r1");
  await app.press("role-r1");
  await app.waitFor("admin-person-other");
  expect(body(app, "admin/roles/users")).toEqual({ roleId: "r1", limit: 20 });
  await app.press("role-info");
  expect(app.shows("remove-role")).toBe(false);
  expect(app.shows("assign-member")).toBe(false);
  expect(app.shows("member-actions-a1")).toBe(false);
  expect(administrationTitle("/admin/roles/new")).toBe("创建角色");
  expect(administrationTitle("/admin/roles/r1/edit")).toBe("编辑角色");
  for (const path of ["/admin/roles/new", "/admin/roles/r1/edit"]) {
    expect(canAdminister(moderator, path)).toBe(false);
    expect(canAdminister(admin, path)).toBe(true);
  }
});

test("admin-only logs omit raw payloads, database sorts by size and v2 emoji keeps role ids", async () => {
  const api = createAdministration(async <T>(path: string, payload?: object) => {
    if (path === "admin/show-moderation-logs") return [{ id: "log", type: "createInvitation", user: other, userId: other.id,
      info: { invitations: ["private"] } }] as T;
    if (path === "admin/get-table-stats") return { small: { size: 10, count: 20 }, large: { size: 100, count: 1 } } as T;
    expect(path).toBe("v2/admin/emoji/list");
    expect(JSON.parse(JSON.stringify(payload))).toEqual({ query: { hostType: "local", name: "moon" }, page: 2, limit: 100, sortKeys: ["+name"] });
    return { allPages: 3, emojis: [{ ...smile, publicUrl: "/local.png", roleIdsThatCanBeUsedThisEmojiAsReaction: [{ id: "r1" }] }] } as T;
  });
  expect(JSON.stringify(await api.logs("", "", "")).includes("private")).toBe(false);
  expect((await api.tables())[0][0]).toBe("large");
  expect(canAdminister(moderator, "/admin/database")).toBe(false);
  const emojis = await api.emojisV2("moon", 2, "", "", "", "+name");
  expect(emojis.rows[0].roleIdsThatCanBeUsedThisEmojiAsReaction).toEqual(["r1"]);
  expect(emojis.rows[0].url).toBe("/local.png");
});

test("advertisement updates preserve dates, priority and the server weekday mask", async () => {
  const fields = { id: "a", url: "https://example.invalid", imageUrl: "https://example.invalid/image", priority: "high",
    place: "horizontal", ratio: 3, isSensitive: false, dayOfWeek: 9, memo: "广告" };
  const entry = { ...fields, startsAt: "2025-12-01T00:00:16Z", expiresAt: "2027-12-31T00:00:42Z" };
  const app = await enter("ads", { "admin/ad/list": { body: [entry] }, "admin/ad/update": { status: 204 } });
  await app.waitFor("ad-a-sensitive");
  await app.press("ad-a-sensitive");
  await app.press("ad-a-save");
  await app.waitUntil(() => requests(app, "admin/ad/update").length === 1);
  expect(body(app, "admin/ad/update")).toEqual({ ...fields, startsAt: Date.parse(entry.startsAt),
    expiresAt: Date.parse(entry.expiresAt), isSensitive: true });
});
