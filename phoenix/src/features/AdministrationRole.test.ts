// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch } from "../../tests/fixtures";
import { condition, createAdminRoles, fillPolicies, newRole, type Formula } from "../camp/admin-roles";
import { conditions, moveCondition } from "./AdministrationRoleFormula";
import { policyFields, policySummary } from "./AdministrationRolePolicies";

const defaults = { canInvite: true, rateLimitFactor: 1, chatAvailability: "readonly", extraPolicy: { limit: 17 } };
const assigned = { value: [10, 20], priority: 1, useDefault: false, extra: "keep" };
const role = { ...newRole(), name: "测试角色", id: "r1", usersCount: 1, target: "conditional",
  preserveAssignmentOnMoveAccount: true, condFormula: { id: "root", type: "and", values: [condition("not", "child")] },
  policies: { opaquePolicy: assigned } };
const requests = (app: App, path: string) => app.requests().filter(r => r.url.endsWith("/api/client/admin/roles/" + path));
const body = (app: App, path: string) => JSON.parse(requests(app, path).at(-1)!.body || "{}");

async function enter() {
  const app = await open("../../App.tsx", { ...launch({ width: 1040, height: 2260, routes: {
    i: { body: { ...author, isAdmin: true } }, "admin/abuse-user-reports": { body: [] },
    meta: { body: { name: "旅人营地", policies: defaults, maxFileSize: 100 * 1048576, maxNoteTextLength: 3000 } },
    "admin/roles/list": { body: [role] }, "admin/roles/show": { body: role },
    "admin/roles/create": { body: { id: "r1" } }, "admin/roles/update": { status: 204 },
    "admin/roles/update-default-policies": { status: 204 },
  } }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-admin");
  await app.waitFor("admin-roles");
  await app.press("admin-roles");
  await app.waitFor("role-r1");
  return app;
}

test("role defaults, nested condition moves and the camp's selectable conditions", () => {
  const initial = newRole();
  expect(initial.name).toBe("New Role");
  expect(initial.target).toBe("manual");
  expect(initial.condFormula.type).toBe("isLocal");
  expect(initial.policies).toEqual({});
  expect(Object.keys(conditions)).toHaveLength(18);
  expect("isRemote" in conditions).toBe(false);
  expect(condition("roleAssignedTo", "a")).toEqual({ type: "roleAssignedTo", id: "a", roleId: "" });
  expect(condition("createdMoreThan", "b").sec).toBe(86400);
  expect(condition("notesLessThanOrEq", "c").value).toBe(10);
  const inner = { ...condition("or", "inner"), values: [condition("isCat", "cat")] };
  const root: Formula = { id: "root", type: "and", values: [condition("isBot", "bot"),
    { id: "not", type: "not", value: inner }] };
  const moved = moveCondition(root, "bot", "inner", 1);
  expect(moved.values).toHaveLength(1);
  const nested = moved.values![0].value as Formula;
  expect(nested.values!.map(node => node.id)).toEqual(["cat", "bot"]);
  expect(moveCondition(root, "not", "inner", 0)).toBe(root);
  expect(moveCondition(moved, "bot", "root", 0)).toEqual(root);
});

test("policy fields, search, inherited defaults and unknown overrides", () => {
  expect(policyFields("  ")).toHaveLength(39);
  expect(policyFields("心链")[0].key).toBe("chatAvailability");
  expect(policySummary(policyFields("chatAVAIL")[0], "readonly")).toBe("只读");
  expect(policySummary(policyFields("速率")[0], 1.2)).toBe("120%");
  expect(policySummary(policyFields("driveCapacityMb")[0], 120)).toBe("120MB");
  const inherited = fillPolicies(role.policies, defaults);
  expect(inherited.opaquePolicy).toEqual(assigned);
  expect(inherited.canInvite).toEqual({ useDefault: true, priority: 0, value: true });
  expect(role.policies).toEqual({ opaquePolicy: assigned });
});

test("only manual roles are offered for roleAssignedTo and mismatched role reads are rejected", async () => {
  const api = createAdminRoles(async <T>(endpoint: string) => {
    if (endpoint === "admin/roles/list") return [role, { id: "manual", name: "手动角色", target: "manual" }] as T;
    return role as T;
  });
  expect(await api.manual()).toEqual({ manual: "手动角色" });
  const record = await api.read("r1");
  expect("usersCount" in record).toBe(false);
  expect("id" in record).toBe(false);
  let rejected = false;
  try { await api.read("different"); } catch { rejected = true; }
  expect(rejected).toBe(true);
});

test("native role creation sends the edited role once and opens the created details", async () => {
  const app = await enter();
  await app.press("role-create");
  await app.waitFor("role-name");
  await app.clear("role-name");
  await app.type("role-name", "心链测试");
  await app.press("role-isPublic");
  await app.press("policy-canInvite");
  await app.press("policy-canInvite-default");
  await app.press("policy-canInvite-value");
  expect(requests(app, "create")).toHaveLength(0);
  await app.press("role-save");
  await app.waitUntil(() => requests(app, "create").length === 1);
  const created = body(app, "create");
  expect(created.name).toBe("心链测试");
  expect(created.isPublic).toBe(true);
  expect(created.isAdministrator).toBe(false);
  expect(created.isModerator).toBe(false);
  expect(created.iconUrl).toBe(null);
  expect(created.policies.canInvite).toEqual({ value: false, priority: 0, useDefault: false });
  await app.waitFor("role-edit");
  expect(requests(app, "create")).toHaveLength(1);
  expect(requests(app, "update")).toHaveLength(0);
});

test("editing conditional roles preserves unexposed values and recursively updates the formula", async () => {
  const app = await enter();
  await app.press("role-r1");
  await app.waitFor("role-edit");
  await app.press("role-edit");
  await app.waitFor("role-condition-root-0-not");
  await app.press("role-condition-root-add");
  await app.waitFor("role-condition-root-1-delete");
  await app.press("role-condition-root-0-delete");
  await app.press("role-save");
  await app.waitUntil(() => requests(app, "update").length === 1);
  const update = body(app, "update");
  expect(update.roleId).toBe("r1");
  expect(update.condFormula.values).toHaveLength(1);
  expect(update.condFormula.values[0].type).toBe("isLocal");
  expect(update.condFormula.values[0].id === "child").toBe(false);
  expect(update.policies.opaquePolicy).toEqual(assigned);
  expect(update.preserveAssignmentOnMoveAccount).toBe(true);
  expect("usersCount" in update).toBe(false);
  expect(requests(app, "create")).toHaveLength(0);
});

test("base role search and save use raw policy values, preserving unlisted keys", async () => {
  const app = await enter();
  await app.press("role-base");
  await app.waitFor("role-policy-search");
  await app.type("role-policy-search", "canInvite");
  expect(app.shows("policy-chatAvailability")).toBe(false);
  await app.press("policy-canInvite");
  expect(app.shows("policy-canInvite-default")).toBe(false);
  expect(app.shows("policy-canInvite-priority")).toBe(false);
  await app.press("policy-canInvite-value");
  await app.press("role-base-save");
  await app.waitUntil(() => requests(app, "update-default-policies").length === 1);
  expect(body(app, "update-default-policies")).toEqual({ policies: { ...defaults, canInvite: false } });
});
