// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { launch } from "../../tests/fixtures";
import { formatRegistryValue, parseRegistryValue, registryPath, registryRoute } from "../camp/registry";

const groups = [{ domain: null, scopes: [[], ["client", "examples"]] }, { domain: "demo", scopes: [["app"]] }];
const calls = (app: App, action: string) => app.requests().filter(req => req.url.endsWith("/api/client/i/registry/" + action));
const body = (app: App, action: string) => JSON.parse(calls(app, action)[0].body!);

async function registry() {
  const app = await open("../../App.tsx", { ...launch({ height: 1460, routes: {
    "i/registry/scopes-with-domain": { body: groups },
    "i/registry/keys-with-type": { body: { zebra: "number", "a/b #?": "object" } },
    "i/registry/get-detail": req => ({ body: {
      updatedAt: "2026-12-12T01:02:03Z", value: JSON.parse(req.body!).key === "zebra" ? 372 : { color: "green" },
    } }),
    "i/registry/set": { status: 204 }, "i/registry/remove": { status: 204 },
  } }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-settings");
  await app.press("settings-other");
  await app.waitFor("settings-registry");
  await app.press("settings-registry");
  await app.waitFor("registry-scope-0-0");
  return app;
}

test("registry routes preserve root and escaped keys while JSON5 reads only data", () => {
  const location = { scope: [] as string[], domain: null };
  expect(registryRoute("/registry/keys/@/")).toEqual({ page: "keys", ...location });
  expect(registryRoute("/registry/value/@//abc")).toEqual({ page: "value", ...location, key: "abc" });
  expect(registryRoute(registryPath(location, "值/% ?#"))).toEqual({ page: "value", ...location, key: "值/% ?#" });
  expect(registryRoute("/registry/value/@/%ff")).toBeUndefined();
  const decoded = parseRegistryValue("{/*demo*/ 雪: '山', hex: +0xff, array: [1., .5, null,], // read\n yes: true,}");
  expect(decoded).toEqual({ 雪: "山", hex: 255, array: [1, 0.5, null], yes: true });
  for (const value of [decoded, null, "😀", [true, [], {}, [1, 2]], { count: 0, nested: { "a:b": false } }]) {
    expect(parseRegistryValue(formatRegistryValue(value))).toEqual(value);
  }
  for (const source of ["", "{pending:", "open()", "[1 2]", "NaN", "1e9999", "[,]", "/*"]) {
    let rejected = false;
    try { parseRegistryValue(source); } catch { rejected = true; }
    expect(rejected).toBe(true);
  }
});

test("settings opens registry groups, creates a root key, lists sorted keys and returns", async () => {
  const app = await registry();
  await app.press("registry-create");
  await app.type("registry-new-key", "sample");
  await app.type("registry-new-value", "{a:'雪',b:[10,],}");
  await app.press("registry-new-ok");
  await app.waitUntil(() => calls(app, "scopes-with-domain").length === 2 && !app.shows("waiting-dialog"));
  expect(body(app, "set")).toEqual({ domain: null, scope: [], key: "sample", value: { a: "雪", b: [10] } });
  await app.press("registry-scope-0-0");
  await app.waitFor("registry-key-0");
  expect(body(app, "keys-with-type")).toEqual({ domain: null, scope: [] });
  await app.press("registry-key-0");
  await app.waitFor("registry-editor");
  expect(body(app, "get-detail")).toEqual({ domain: null, scope: [], key: "a/b #?" });
  await app.press("back");
  await app.waitFor("registry-key-0");
  await app.press("back");
  await app.waitFor("registry-scope-0-1");
});

test("registry create uses current application domain, prefilled scope and entered JSON5", async () => {
  const app = await registry();
  await app.press("registry-scope-1-0");
  await app.waitFor("registry-key-0");
  await app.press("registry-create");
  await app.type("registry-new-key", "array");
  await app.type("registry-new-value", "[true, false, null]");
  await app.press("registry-new-ok");
  await app.waitUntil(() => calls(app, "keys-with-type").length === 2);
  expect(body(app, "set")).toEqual({ domain: "demo", scope: ["app"], key: "array", value: [true, false, null] });
});

test("registry detail confirms each save and removal, preserves application scope and returns after delete", async () => {
  const app = await registry();
  await app.press("registry-scope-1-0");
  await app.waitFor("registry-key-0");
  await app.press("registry-key-1");
  await app.waitFor("registry-editor");
  const item = { domain: "demo", scope: ["app"], key: "zebra" };
  expect(body(app, "get-detail")).toEqual(item);
  await app.press("registry-editor-label");
  await app.keyboard.press("Ctrl+A");
  await app.keyboard.press("Backspace");
  await app.press("registry-save");
  await app.waitFor("registry-invalid-dialog");
  await app.press("registry-confirm");
  expect(calls(app, "set")).toHaveLength(0);
  await app.press("registry-editor-label");
  await app.keyboard.press("Ctrl+Z");
  await app.keyboard.press("End");
  await app.keyboard.press("Backspace");
  await app.press("registry-save");
  await app.waitFor("registry-save-dialog");
  await app.press("registry-cancel");
  expect(calls(app, "set")).toHaveLength(0);
  await app.press("registry-save");
  await app.waitFor("registry-save-dialog");
  await app.press("registry-confirm");
  await app.waitUntil(() => calls(app, "set").length === 1 && !app.shows("waiting-dialog"));
  expect(body(app, "set")).toEqual({ ...item, value: 37 });
  await app.press("registry-delete");
  await app.press("registry-cancel");
  expect(calls(app, "remove")).toHaveLength(0);
  await app.press("registry-delete");
  await app.press("registry-confirm");
  await app.waitFor("registry-key-0");
  expect(body(app, "remove")).toEqual(item);
});
