// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App, type StubResponse } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { LOCAL } from "../app/resources";
import type { ThemePreferences } from "../app/themes";
import { CampError } from "../camp/errors";
import { createExtensionInstaller } from "../camp/extension-installer";
import { extensionTitle } from "./ExtensionInstaller";

const source = "{\r\n  id: 'cyan-demo', name: '天青', author: '@guide', base: 'light', props: { accent: '#109090' },\r\n}";
const digest = "827b9c314ba6ce1c9e255a53338535a2eb7521561820c9ef5698ec559d49da47a93c930c04b6a793fc91809b57eb365db98fbeda8b155367259da8a0d0fa685f";
const url = "https://vendor.invalid/resources?name=cyan&lang=zh";
const query = (hash = digest) => "?" + new URLSearchParams({ url, hash });
const response = { body: { type: "theme", data: source } };
const key = JSON.stringify(["phoenix", LOCAL, "desktop", author.id]);
const themes = (app: App) => JSON.parse(app.storage()[key] ?? "{}").ui?.themes as ThemePreferences | undefined;
const calls = (app: App) => app.requests().filter(r => r.url.endsWith("/api/client/fetch-external-resources"));
const enter = (app: App) => app.press("id:note-n80 >> text:打开入口 >> nth=1", { position: { x: 16, y: 10 } });
async function start(path: string, resource: StubResponse = response) {
  const note = post(80, { text: "[打开入口](" + LOCAL + path + ")" });
  const app = await open("../../App.tsx", { ...launch({ width: 1000, height: 1140, routes: {
    "notes/timeline": { body: [note] }, "notes/local-timeline": { body: [note] },
    "fetch-external-resources": resource,
  } }), clock: {}, reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  if (app.shows("dismiss")) await app.press("dismiss");
  await enter(app);
  return app;
}

test("extension installer keeps both spellings, hashes LF without changing source and rejects corrupt bytes", async () => {
  expect(extensionTitle("/install-extentions?url=test")).toBe("从外部站点安装");
  expect(extensionTitle("/install-extensions")).toBe("从外部站点安装");
  expect(extensionTitle("/install-extensions/other")).toBe(undefined);
  const api = createExtensionInstaller(async <T>() => response.body as T);
  expect((await api.fetch(url, digest)).data).toBe(source);
  let code: string | undefined;
  try { await api.fetch(url, "0".repeat(128)); }
  catch (cause) { if (cause instanceof CampError) code = cause.code; }
  expect(code).toBe("EXT_RESOURCE_HASH_DIDNT_MATCH");
});

test("extension installer checks the endpoint, waits for consent, saves once and returns after three seconds", async () => {
  const app = await start("/install-extentions" + query());
  await app.waitFor("extension-confirm");
  expect(JSON.parse(calls(app)[0].body!)).toEqual({ url, hash: digest });
  expect(app.requests().some(r => r.url.startsWith("https://vendor.invalid/"))).toBe(false);
  expect(app.texts()).toContain("天青");
  expect(app.texts()).toContain("浅色");
  expect(app.shows("extension-source")).toBe(false);
  await app.press("extension-code");
  await app.waitFor("extension-source");
  await app.press("extension-code");
  expect(themes(app)?.installed.length ?? 0).toBe(0);
  await app.press("extension-cancel");
  await app.waitFor("note-n80");
  expect(themes(app)?.installed.length ?? 0).toBe(0);
  await enter(app);
  await app.waitFor("extension-install");
  await app.press("extension-install");
  await app.waitUntil(() => themes(app)?.installed.length === 1);
  expect(themes(app)?.installed[0]).toMatchObject({ id: "cyan-demo", name: "天青", author: "@guide" });
  await app.clock!.fastForward(2000);
  expect(app.shows("extension-page")).toBe(true);
  await app.clock!.fastForward(1100);
  await app.waitFor("note-n80");
  expect(app.shows("extension-page")).toBe(false);
  await enter(app);
  await app.waitFor("extension-error");
  expect(app.texts()).toContain("此主题已经安装");
  expect(themes(app)?.installed).toHaveLength(1);
});

test("extension installer blocks incomplete URLs locally and reports a server hash mismatch", async () => {
  const missing = await start("/install-extensions?url=test");
  await missing.waitFor("extension-error");
  expect(missing.texts()).toContain("缺少参数");
  expect(calls(missing)).toHaveLength(0);
  await missing.press("extension-close");
  await missing.waitFor("note-n80");
  const mismatch = await start("/install-extensions" + query(), {
    status: 400, body: { error: { code: "EXT_RESOURCE_HASH_DIDNT_MATCH" } },
  });
  await mismatch.waitFor("extension-error");
  expect(mismatch.texts()).toContain("无法获取正确数据");
  expect(mismatch.shows("extension-install")).toBe(false);
  expect(themes(mismatch)?.installed.length ?? 0).toBe(0);
});

test("extension installer sends a plugin to the canonical site in the browser without installing code", async () => {
  const hash = "796d7fd922d966ef749fefbeaa9a575fd807ca735120fc17576a3eb06b7bc43207eb214c22252c69a9e5b7dd66689505cbaecb92756dc3b26ae4f1050f50e240";
  const app = await start("/install-extentions" + query(hash), { body: { type: "plugin", data: "synthetic plugin metadata" } });
  await app.waitUntil(() => app.openedUrls().at(-1) === LOCAL + "/install-extensions" + query(hash));
  await app.waitFor("note-n80");
  expect(app.shows("extension-install")).toBe(false);
  expect(themes(app)?.installed.length ?? 0).toBe(0);
});
