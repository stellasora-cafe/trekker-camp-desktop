// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only


import { expect, open, test, type App } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { settingsTitle } from "./AccountSettings";

const root = "http://localhost:3000/";
const second = { ...author, id: "guide", username: "guide", name: "向导" };
async function signedIn(pending = false, submissions: string[][] = []) {
  let starts = 0;
  const app = await open("../../App.tsx", { ...launch({ routes: {
    "client-auth/start": () => {
      const requestId = "auth-" + ++starts;
      return { body: { requestId, secret: "synthetic-once", expiresAt: new Date(Date.now() + 120000).toISOString(),
        authorizeUrl: root + "client-auth/" + requestId } };
    },
    "client-auth/check": request => {
      const first = JSON.parse(request.body!).requestId === "auth-1";
      return { body: !first && pending ? { status: "pending" } :
        { status: "approved", i: first ? "synthetic-first" : "synthetic-second", id: first ? author.id : second.id } };
    },
    i: request => ({ body: Object.values(request.headers).includes("Bearer synthetic-second") ? second : author }),
    "notes/create": request => {
      const credentials = Object.entries(request.headers).filter(([name]) => name.toLowerCase() === "authorization").map(([, value]) => value);
      submissions.push(credentials);
      const user = credentials[0] === "Bearer synthetic-second" ? second : author;
      return { body: { createdNote: post(882, { ...JSON.parse(request.body!), userId: user.id, user }) } };
    },
    "charts/user/notes": { body: { inc: Array.from({ length: 17 }, (_, i) => i) } },
  } }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  if (app.shows("dismiss")) await app.press("dismiss");
  return app;
}

async function menu(app: App) {
  await app.waitUntil(() => !app.shows("waiting-dialog"));
  await app.press("nav-profile");
  await app.waitFor("profile-user");
}
async function manage(app: App) {
  await menu(app);
  await app.press("profile-manage");
  await app.waitFor("accounts-add");
}

test("account menu opens browser authorization and cancellation keeps the current account", async () => {
  const app = await signedIn(true);
  await menu(app);
  expect(app.shows("profile-settings")).toBe(false);
  expect(app.shows("profile-account-camper")).toBe(false);
  await app.hover("profile-add");
  await app.waitFor("account-existing");
  await app.press("profile-add");
  expect(app.shows("account-register")).toBe(true);
  await app.hover("profile-manage");
  await app.waitUntil(() => !app.shows("account-existing"));
  await app.press("profile-add");
  await app.waitFor("account-existing");
  await app.press("account-existing");
  await app.waitFor("account-reopen");
  await app.waitUntil(() => app.openedUrls().length === 2);
  await app.press("account-reopen");
  await app.waitUntil(() => app.openedUrls().length === 3);
  await app.press("account-cancel");
  await app.waitUntil(() => !app.shows("account-auth"));
  expect(app.shows("note-n80")).toBe(true);
  expect(app.openedUrls().slice(1)).toEqual([root + "client-auth/auth-2", root + "client-auth/auth-2"]);
  await manage(app);
  await app.waitFor("account-camper");
  expect(app.shows("account-guide")).toBe(false);
  expect(JSON.stringify(app.storage())).not.toContain("synthetic-once");
});

test("accounts can be found in settings and registration uses the welcome site", async () => {
  expect(settingsTitle("/settings/accounts")).toBe("账户");
  const app = await signedIn();
  await app.press("nav-settings");
  await app.waitFor("settings-search");
  await app.type("settings-search", "accounts");
  await app.waitFor("settings-accounts");
  await app.press("settings-accounts");
  await app.waitFor("account-chart-camper");
  const chart = app.requests().find(r => r.url.endsWith("/charts/user/notes"));
  expect(JSON.parse(chart!.body!)).toEqual({ userId: author.id, limit: 17, span: "day" });
  await app.press("accounts-add");
  await app.press("account-register");
  await app.waitUntil(() => app.openedUrls().at(-1) === root);
  expect(app.shows("account-auth")).toBe(false);
});

test("account management adds a second identity, switches in both menus and removes it", async () => {
  const app = await signedIn();
  await manage(app);
  await app.press("accounts-add");
  await app.press("account-existing");
  await app.waitFor("account-guide");
  await menu(app);
  await app.waitFor("profile-account-guide");
  expect(app.shows("profile-account-camper")).toBe(false);
  await app.press("profile-account-guide");
  await app.waitFor("note-n80");
  await menu(app);
  await app.waitFor("profile-account-camper");
  expect(app.shows("profile-account-guide")).toBe(false);
  await app.press("profile-manage");
  await app.waitFor("account-camper");
  await app.press("account-camper");
  await app.press("account-switch-camper");
  await app.waitFor("note-n80");
  await manage(app);
  await app.press("account-guide");
  await app.press("account-remove-guide");
  await app.waitUntil(() => !app.shows("account-guide"));
  expect(app.shows("account-camper")).toBe(true);
  expect(app.requests().filter(r => r.url.endsWith("/client-auth/start"))).toHaveLength(2);
  expect(JSON.stringify(app.storage())).not.toContain("synthetic-second");
});

test("composer sends only with the selected identity while the timeline and next draft stay with the current account", async () => {
  const submissions: string[][] = [];
  const app = await signedIn(false, submissions);
  await manage(app);
  await app.press("accounts-add");
  await app.press("account-existing");
  await app.waitFor("account-guide");
  await app.waitUntil(() => !app.shows("waiting-dialog"));
  await app.press("nav-timeline");
  await app.waitFor("note-n80");
  await app.press("nav-compose");
  await app.waitFor("post-author-camper");
  await app.press("post-account");
  await app.waitFor("post-account-guide");
  await app.press("post-account-guide");
  await app.waitFor("post-author-guide");
  await app.type("post-text", "用向导的账户发帖");
  await app.press("post-send");
  await app.waitUntil(() => !app.shows("post-dialog"));
  expect(submissions).toEqual([["Bearer synthetic-second"]]);
  await app.waitFor("note-n80");
  await menu(app);
  await app.waitFor("profile-account-guide");
  expect(app.shows("profile-account-camper")).toBe(false);
  await app.keyboard.press("escape");
  await app.waitUntil(() => !app.shows("profile-user"));
  await app.press("nav-compose");
  await app.waitFor("post-author-camper");
  expect(app.value("post-text")).toBe("");
  expect(submissions).toHaveLength(1);
});
