// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch } from "../../tests/fixtures";
import { createAdminSettings, settingsPayload, validFields } from "../camp/admin-settings";
import { canAdminister } from "../camp/administration";
import { serverPages } from "./AdministrationFields";
import { administrationTitle } from "./Administration";

const admin = { ...author, isAdmin: true };
const requests = (app: App, path: string) => app.requests().filter(r => r.url.endsWith("/api/client/admin/" + path));
const body = (app: App, path: string) => JSON.parse(requests(app, path).at(-1)!.body || "{}");
async function enter(page: string, meta: object) {
  const app = await open("../../App.tsx", { ...launch({ width: 1060, height: 2340, routes: {
    i: { body: admin }, "admin/abuse-user-reports": { body: [] }, "admin/meta": { body: meta },
    "admin/update-meta": { status: 204 }, "admin/send-email": { status: 204 },
    "admin/verification-settings": { body: meta }, "admin/update-verification-settings": { status: 204 },
    "admin/send-sms": { status: 204 },
  } }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-admin");
  await app.waitFor("admin-" + page);
  await app.press("admin-" + page);
  return app;
}

test("server forms only request the current administrator's section and keep unrelated secrets out", async () => {
  for (const [path, page] of Object.entries(serverPages)) {
    expect(administrationTitle(path)).toBe(page.title);
    expect(canAdminister({ ...author, isModerator: true }, path)).toBe(false);
    expect(canAdminister(admin, path)).toBe(true);
  }
  const api = createAdminSettings(async <T>() => ({
    smtpPass: "other", objectStorageSecretKey: "other", swPublickey: "public",
    clientOptions: { showTimelineForVisitor: false }, manifestJsonOverride: "{\"id\":1}",
    achievementSettings: { musicUrls: ["a", "b"] },
  }) as T);
  const branding = serverPages["/admin/branding"].groups;
  const data = await api.read(branding);
  expect(JSON.stringify(data).includes("other")).toBe(false);
  const payload = settingsPayload(branding[0], { ...data.fields.branding, manifestJsonOverride: "{id: 2,}" });
  expect(payload.clientOptions).toEqual({ entrancePageStyle: "classic", showTimelineForVisitor: false, showActivitiesForVisitor: true });
  expect(payload.manifestJsonOverride).toBe('{"id":2}');
  const groups = serverPages["/admin/settings"].groups;
  const { fields } = await api.read(groups);
  expect(fields.worker.swPublicKey).toBe("public");
  expect(fields.achievement.musicUrls).toBe("a\nb");
  expect(settingsPayload(groups[1], { ...fields.achievement, musicUrls: " a\n\nb\na " })).toEqual({
    achievementSettings: { musicBilibiliIds: [], musicNeteaseIds: [], musicUrls: ["a", "b"] },
  });
});

test("server settings open info by default, discard edits and save only that group", async () => {
  const app = await enter("settings", { name: "营地", shortName: null, description: "测试", smtpPass: "other" });
  await app.waitFor("server-name");
  expect(app.shows("server-save-info")).toBe(false);
  await app.type("server-shortName", "预览");
  await app.press("server-discard-info");
  expect(app.shows("server-save-info")).toBe(false);
  await app.type("server-shortName", "旅人");
  await app.press("server-save-info");
  await app.waitUntil(() => requests(app, "update-meta").length === 1);
  expect(body(app, "update-meta")).toEqual({ name: "营地", shortName: "旅人", description: "测试", maintainerName: "",
    maintainerEmail: "", tosUrl: "", privacyPolicyUrl: "", inquiryUrl: "", repositoryUrl: "", impressumUrl: "" });
});

test("branding color picker keeps the hue and hex controls visible and saves the chosen color", async () => {
  const app = await enter("branding", { themeColor: "#000000" });
  await app.waitFor("server-themeColor");
  await app.press("server-themeColor");
  await app.waitFor("server-themeColor-hex");
  const area = app.layout("server-themeColor-area")!;
  const hue = app.layout("server-themeColor-hue")!;
  const hex = app.layout("server-themeColor-hex")!;
  expect(area.height >= 143 && area.y + area.height <= hue.y && hue.y + hue.height <= hex.y).toBe(true);
  await app.drag("server-themeColor-area", { x: 35, y: -25 });
  await app.keyboard.press("Escape");
  await app.waitUntil(() => !app.shows("server-themeColor-hex"));
  expect(requests(app, "update-meta")).toHaveLength(0);
  await app.press("server-save-branding");
  await app.waitUntil(() => requests(app, "update-meta").length === 1);
  const color = body(app, "update-meta").themeColor;
  expect(/^#[0-9a-f]{6}$/i.test(color) && color !== "#000000").toBe(true);
});

test("only opening registration asks a question and posts the inverted field", async () => {
  const app = await enter("moderation", { disableRegistration: true, ugcVisibilityForVisitor: "all" });
  await app.waitFor("server-disableRegistration");
  await app.press("server-disableRegistration");
  await app.press("server-registration-cancel");
  expect(requests(app, "update-meta")).toHaveLength(0);
  await app.press("server-disableRegistration");
  await app.press("server-registration-confirm");
  await app.waitUntil(() => requests(app, "update-meta").length === 1);
  expect(body(app, "update-meta")).toEqual({ disableRegistration: false });
});

test("email test uses the Web destination dialog and ignores a canceled action", async () => {
  const app = await enter("email-settings", { enableEmail: true, smtpHost: "smtp.example.invalid", smtpPort: 587,
    maintainerEmail: "recipient@example.invalid" });
  await app.waitFor("server-test");
  await app.press("server-test");
  await app.press("server-test-cancel");
  expect(requests(app, "send-email")).toHaveLength(0);
  await app.press("server-test");
  await app.press("server-test-confirm");
  await app.waitUntil(() => requests(app, "send-email").length === 1);
  expect(body(app, "send-email").to).toBe("recipient@example.invalid");
  expect(requests(app, "update-meta")).toHaveLength(0);
});

test("SMS test saves first and keeps the configured secret when its input stays empty", async () => {
  const settings = { enablePhoneVerification: true, allowEmailSignup: true, hasAccessKeySecret: true,
    interval: 60, validTime: 300, attempts: 4, perAddressDaily: 10, perAddressHourly: 3, ipHourly: 1, ipDaily: 1,
    accountHourly: 1, accountDaily: 1, globalDaily: 1 };
  const group = serverPages["/admin/verification-settings"].groups[0];
  expect(validFields(group, { ...settings, validTime: 75 })).toBe(false);
  const app = await enter("verification-settings", settings);
  await app.waitFor("server-test");
  await app.press("server-test");
  await app.type("server-test-address", "00000000000");
  await app.press("server-test-confirm");
  await app.waitUntil(() => requests(app, "send-sms").length === 1);
  expect(body(app, "send-sms")).toEqual({ to: "00000000000" });
  expect(body(app, "update-verification-settings").accessKeySecret).toBeUndefined();
  expect(body(app, "update-verification-settings").hasAccessKeySecret).toBeUndefined();
  expect(requests(app, "verification-settings")).toHaveLength(2);
});
