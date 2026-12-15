// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, open, test, type App } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { createInstance } from "../camp/instance";
import { instanceTitle } from "./Instance";
import { fallPaths } from "./InstanceAbout";
import { cohortData } from "./InstanceCharts";
import { resetCycle } from "./InstanceCommunity";
import { emojiMatches } from "./InstanceInformation";

const entry = "../../App.tsx";
const requests = (app: App, endpoint: string) => app.requests().filter(req => req.url.endsWith("/api/client/" + endpoint));
const body = (app: App, endpoint: string) => JSON.parse(requests(app, endpoint).at(-1)!.body || "{}");
const details = {
  name: "旅人营地", version: "v-test", description: "爱与希望", maxNoteTextLength: 3000, disableRegistration: true,
  maintainerName: "运营团队", maintainerEmail: "admin@example.test", inquiryUrl: "https://example.test/contact",
  repositoryUrl: "https://example.test/code", serverRules: ["友好交流"],
};
const emoji = { name: "camp", aliases: ["营地"], category: "风景", url: "http://localhost:3000/camp.png" };
async function login(app: App) {
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
}
async function nav(app: App, target: string) {
  await app.press("nav-instance");
  await app.waitFor("instance-" + target);
  await app.press("instance-" + target);
}

test("instance claims only supported routes and honors exact emoji aliases, codes and visibility", () => {
  for (const path of ["/about", "/about#overview", "/about#emojis", "/about#charts", "/contact", "/about-camp",
    "/about-camp/misskey", "/about-misskey", "/ads", "/invite", "/roles/alpine"]) expect(!!instanceTitle(path)).toBe(true);
  for (const path of ["/about#bogus", "/invite/code", "/roles/r/edit", "//remote.test/about"]) expect(instanceTitle(path)).toBeUndefined();
  const animals = { ...emoji, name: "cat", aliases: ["小猫"] };
  expect(emojiMatches("营地", [emoji, animals])).toEqual([emoji]);
  expect(emojiMatches("营", [emoji, animals])).toEqual([]);
  expect(emojiMatches(":cat: :camp:", [emoji, animals])).toEqual([emoji, animals]);
  expect(emojiMatches("ca", [emoji, animals])).toHaveLength(2);
  expect(resetCycle(1500)).toBe("1天");
  expect(resetCycle(90)).toBe("1小时");
  expect(resetCycle(10)).toBe("10分钟");
});

test("chart transformations preserve signed deltas, chronological retention and account ad preferences", async () => {
  const calls: [string, object | undefined][] = [];
  const api = createInstance(async <T>(name: string, params?: object) => {
    calls.push([name, params]);
    if (name === "i/registry/get") return ["old"] as T;
    return { local: { inc: [2, 6], dec: [4, 1], total: [8, 10] } } as T;
  });
  expect((await api.chart("users", "hour"))[0].values).toEqual([-2, 5]);
  expect(calls[0]).toEqual(["charts/users", { span: "hour", limit: 500 }]);
  expect((await api.chart("users-total", "day"))[0].values).toEqual([8, 10]);
  const cohorts = cohortData([
    { createdAt: "2026-12-01", users: 8, data: { "2026-12-03": 1, "2026-12-02": 2 } },
    { createdAt: "2026-12-02", users: 0, data: {} },
  ]);
  expect(cohorts).toEqual([{ label: "2026-12-01", users: 8, counts: [8, 2, 1], rates: [100, 25, 12.5] }]);
  await api.reduceAd("new");
  expect(calls.at(-1)).toEqual(["i/registry/set", { scope: ["client", "base"], key: "mutedAds", value: ["old", "new"] }]);
});

test("the one-shot Misskey icon effect uses 32 finite native trajectories with the Web starting band", () => {
  const dots = fallPaths(420, 168);
  expect(dots).toHaveLength(32);
  for (const dot of dots) {
    expect(dot.xs).toHaveLength(73);
    expect(dot.ys[0] <= -128).toBe(true);
    expect(dot.ys.every(Number.isFinite) && dot.xs.every(Number.isFinite) && dot.rotations.every(Number.isFinite)).toBe(true);
  }
});

test("site overview keeps account-only invitation hidden and emoji lookup opens the detailed native panel", async () => {
  const app = await open(entry, launch({ routes: {
    meta: { body: details }, emojis: { body: { emojis: [emoji] } }, emoji: { body: { ...emoji, license: "CC BY 4.0" } },
  } }));
  await login(app);
  await app.press("nav-instance");
  await app.waitFor("instance-info");
  expect(app.shows("instance-invite")).toBe(false);
  await app.press("instance-info");
  await app.waitFor("instance-overview");
  await app.waitFor("instance-version-copy");
  await app.press("about-tab-emojis");
  await app.waitFor("instance-emoji-search");
  expect(app.shows("emoji-manager")).toBe(false);
  await app.type("instance-emoji-search", "营地");
  await app.waitFor("instance-emoji-camp");
  await app.press("instance-emoji-camp");
  await app.waitFor("emoji-action-info");
  await app.press("emoji-action-info");
  await app.waitFor("emoji-info");
  await app.waitFor("CC BY 4.0");
  expect(body(app, "emoji")).toEqual({ name: "camp" });
  await app.press("emoji-info-close");
  expect(app.openedUrls()).toHaveLength(1);
});

test("contact discloses device details only when opened, without submitting a report", async () => {
  const app = await open(entry, launch({ routes: { meta: { body: details } } }));
  await login(app);
  await nav(app, "contact");
  await app.waitFor("运营团队");
  expect(app.shows("device-info")).toBe(false);
  await app.press("device-toggle");
  await app.waitFor("device-info");
  await app.press("device-toggle");
  await app.waitUntil(() => !app.shows("device-info"));
  expect(app.openedUrls()).toHaveLength(1);
});

test("the camp credits open native Misskey details, claim a treasure only on click and prefill a draft", async () => {
  const app = await open(entry, launch({ routes: {
    meta: { body: details }, "users/achievements": { body: [] }, "i/claim-achievement": { status: 204 },
  } }));
  await login(app);
  await nav(app, "about");
  await app.waitFor("camp-misskey");
  await app.press("camp-misskey");
  await app.waitFor("misskey-treasure");
  expect(requests(app, "i/claim-achievement")).toHaveLength(0);
  await app.press("misskey-treasure");
  await app.waitUntil(() => requests(app, "i/claim-achievement").length === 1);
  expect(body(app, "i/claim-achievement")).toEqual({ name: "foundTreasure" });
  await app.press("misskey-icon");
  await app.waitFor("misskey-emoji-fall");
  await app.press("love-misskey");
  await app.waitFor("post-text");
  expect(app.value("post-text")).toBe("I $[jelly ❤] #Misskey");
  expect(requests(app, "notes/create")).toHaveLength(0);
});

test("eligible inviters see quotas and cannot copy expired or delete used codes", async () => {
  const app = await open(entry, launch({ routes: {
    meta: { body: details }, i: { body: { ...author, policies: { ltlAvailable: true, canInvite: true, inviteLimitCycle: 1440, inviteLimit: 2 } } },
    "invite/limit": { body: { remaining: 1 } },
    "invite/list": { body: [{ id: "old", used: false, expiresAt: "2010-01-01T00:00:00Z", code: "expired" },
      { id: "gone", used: true, code: "registered", usedBy: author }] },
    "invite/create": { body: { id: "ticket", used: false, code: "demo-invite" } },
    "invite/delete": { status: 204 },
  } }));
  await login(app);
  await nav(app, "invite");
  await app.waitFor("invite-code-old");
  await app.press("invite-code-old");
  expect(app.shows("invite-copy-old")).toBe(false);
  await app.press("invite-code-gone");
  expect(app.shows("invite-delete-gone")).toBe(false);
  expect(requests(app, "invite/create")).toHaveLength(0);
  await app.press("invite-create");
  await app.waitFor("invite-created");
  await app.press("invite-ok");
  await app.waitFor("invite-code-ticket");
  await app.press("invite-code-ticket");
  await app.waitFor("invite-copy-ticket");
  await app.press("invite-delete-ticket");
  await app.waitUntil(() => !app.shows("invite-code-ticket"));
  expect(body(app, "invite/delete")).toEqual({ inviteId: "ticket" });
  expect(requests(app, "invite/limit")).toHaveLength(3);
});

test("instance charts share real API shapes and rebuild on day or hour changes", async () => {
  const values = [2, 5, 9];
  const app = await open(entry, launch({ routes: {
    "charts/active-users": { body: { read: values, write: values, readWrite: values } },
    retention: { body: [{ createdAt: "2026-10-05", users: 4, data: { "2026-10-06": 2 } }] },
  } }));
  await login(app);
  await nav(app, "charts");
  await app.waitFor("instance-chart");
  await app.waitFor("plot-Heatmap");
  await app.waitFor("retention-lines");
  await app.press("chart-span");
  await app.waitFor("chart-span-day");
  await app.press("chart-span-day");
  await app.waitUntil(() => requests(app, "charts/active-users").some(req => {
    const data = JSON.parse(req.body!);
    return data.span === "day" && data.limit === 500;
  }));
  expect(requests(app, "retention")).toHaveLength(1);
});

test("public role opens the assigned users then loads the role timeline into a NoteCard", async () => {
  const role = { id: "team", target: "manual", displayOrder: 1, name: "营地向导", isPublic: true, isExplorable: true };
  const app = await open(entry, launch({ routes: {
    "roles/list": { body: [role] }, "roles/show": { body: role },
    "roles/users": { body: [{ id: "assignment", user: author }] }, "roles/notes": { body: [post(812)] },
  } }));
  await login(app);
  await app.press("nav-explore");
  await app.waitFor("explore-roles");
  await app.press("explore-roles");
  await app.waitFor("role-team");
  await app.press("role-team");
  await app.waitFor("discovery-user-camper");
  expect(body(app, "roles/users")).toEqual({ roleId: "team", limit: 30 });
  await app.press("role-timeline");
  await app.waitFor("role-note-n812");
  expect(body(app, "roles/notes")).toEqual({ roleId: "team", limit: 15 });
});
