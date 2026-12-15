// SPDX-License-Identifier: Apache-2.0

import { expect, open, test } from "nsh/test";
import { author, launch } from "../../tests/fixtures";
import { LOCAL } from "./resources";

const entry = "../../App.tsx";

function packageUpdate() {
  let restarts = 0;
  return {
    restarts: () => restarts,
    modules: {
      "nsh/updater": {
        shellInfo: { packages: true, version: "0.1.0" },
        checkForPackage: { version: "0.1.1", build: 2 },
        downloadPackage: null,
        restartToPackage: () => { restarts++; },
      },
    },
  };
}

for (const action of ["close", "quit", "update"] as const) {
  test("browser approval stays active across " + action + " until confirmed or cancelled", async () => {
    let approved = false;
    const update = packageUpdate();
    const app = await open(entry, {
      ...launch({ routes: { "client-auth/check": () => ({ body: approved
        ? { status: "approved", i: "synthetic", id: author.id } : { status: "pending" } }) } }),
      reducedMotion: true, clock: {}, modules: update.modules,
    });
    await app.waitFor("login");
    await app.press("login");
    await app.waitFor("login-cancel");
    if (action === "close") await app.window("main").pressClose();
    else if (action === "quit") await app.quitRequest();
    else {
      await app.clock!.fastForward(16000);
      await app.waitFor("apply-update");
      await app.press("apply-update");
    }
    await app.waitFor("请先完成或取消浏览器授权，再退出或重启。");
    expect(app.quit()).toBe(false);
    expect(update.restarts()).toBe(0);
    expect(app.shows("login-cancel")).toBe(true);
    if (action === "close") {
      approved = true;
      await app.clock!.fastForward(2000);
      await app.waitFor("note-n80");
      expect(app.openedUrls()).toHaveLength(1);
      return;
    }
    await app.press("login-cancel");
    await app.waitFor("login");
    approved = true;
    await app.clock!.fastForward(2000);
    expect(app.shows("nav-compose")).toBe(false);
    if (action === "quit") {
      await app.quitRequest();
      expect(app.quit()).toBe(true);
    } else {
      await app.press("apply-update");
      await app.waitUntil(() => update.restarts() > 0);
      expect(update.restarts()).toBe(1);
    }
  });
}

test("tray quit during upload and a ready package both protect a newly edited draft", async () => {
  const update = packageUpdate();
  const app = await open(entry, {
    ...launch({ routes: { "drive/files/create": { delay: 4500, body: {
      id: "slow", name: "image.png", type: "image/png", url: LOCAL + "/test.png",
      thumbnailUrl: null, isSensitive: false,
    } } } }),
    reducedMotion: true, clock: {}, modules: update.modules,
  });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-settings");
  await app.press("close-to-tray");
  await app.press("nav-compose");
  await app.type("post-text", "新草稿");
  await app.paste("post-text", { files: ["assets/app-icon-512-v1.png"] });
  await app.waitFor("post-cancel-upload");
  const main = app.window("main");
  await main.pressClose();
  expect(main.state()?.visible).toBe(false);
  await app.quitRequest();
  await app.waitFor("请先完成或取消图片上传。");
  expect(main.state()?.visible).toBe(true);
  expect(app.quit()).toBe(false);
  expect(app.value("post-text")).toBe("新草稿");
  await app.clock!.fastForward(16000);
  await app.waitFor("remove-slow");
  await app.press("post-close");
  await app.waitFor("apply-update");
  await app.press("apply-update");
  await app.waitFor("草稿尚未保存。请重试，或复制内容后丢弃草稿再退出。");
  expect(update.restarts()).toBe(0);
  expect(app.value("post-text")).toBe("新草稿");
  expect(app.shows("remove-slow")).toBe(true);
  expect(app.requests().filter(req => req.url.endsWith("/drive/files/create"))).toHaveLength(1);
  await app.press("post-more");
  await app.press("post-discard");
  await app.waitFor("post-reset-confirm");
  await app.press("post-reset-confirm");
  await app.press("post-close");
  await app.waitFor("apply-update");
  await app.press("apply-update");
  await app.waitUntil(() => update.restarts() > 0);
  expect(update.restarts()).toBe(1);
});

test("verified updates share the centered desktop status bar and stay available until applied", async () => {
  const update = packageUpdate();
  const app = await open(entry, { ...launch(), clock: {}, reducedMotion: true, modules: update.modules });
  await app.waitFor("login");
  await app.clock!.fastForward(16000);
  await app.waitFor("desktop-status");
  for (const [width, height] of [[1440, 900], [900, 640], [1280, 768]]) {
    await app.setViewport(width, height);
    const rect = app.layout("desktop-status")!;
    expect(Math.abs(rect.x + rect.width / 2 - width / 2) < 1).toBe(true);
    expect(Math.abs(rect.y + rect.height - height + 16) < 1).toBe(true);
  }
  await app.clock!.fastForward(8100);
  expect(app.shows("新版本已就绪，将在下次启动时生效。")).toBe(true);
  expect(app.shows("刷新并更新")).toBe(true);
  expect(app.shows("notice-message")).toBe(false);
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-settings");
  await app.waitFor("apply-update");
  expect(app.shows("desktop-status")).toBe(false);
  await app.press("back");
  await app.waitFor("desktop-status");
});

test("a background package rejection stays in settings instead of prompting on the timeline", async () => {
  const update = packageUpdate();
  const app = await open(entry, { ...launch(), reducedMotion: true, clock: {},
    modules: { "nsh/updater": { ...update.modules["nsh/updater"], downloadPackage: () => { throw Error("bad signature"); } } } });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.clock!.fastForward(16000);
  await app.press("nav-settings");
  await app.waitFor("更新未通过下载或校验。已保留当前版本，可重新检查。");
  await app.press("back");
  expect(app.shows("desktop-status")).toBe(false);
  expect(update.restarts()).toBe(0);
});

test("a failed credential deletion blocks automatic login in a fresh application", async () => {
  const records = new Map<string, string>();
  let locked = true;
  let loads = 0;
  const modules = {
    process: { default: { dataDir: "synthetic" } },
    "phoenix-native": {
      "PhoenixVault.load": (scope: string) => { loads++; return records.get(scope) ?? null; },
      "PhoenixVault.save": (scope: string, data: string) => { records.set(scope, data); },
      "PhoenixVault.clear": (scope: string) => {
        if (locked) throw Error("locked");
        records.delete(scope);
      },
    },
  };
  const options = () => ({ ...launch(), reducedMotion: true, clock: {}, modules });
  const app = await open(entry, options());
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-settings");
  await app.press("logout");
  await app.waitFor("login");
  await app.waitFor("本机登录凭据清理失败，请在登录设备中撤销此设备。");
  expect(records.size).toBe(1);
  const storage = app.storage();
  expect(Object.values(storage).filter(value => value === "1")).toHaveLength(1);
  expect(JSON.stringify(storage)).not.toContain("test-device");
  loads = 0;
  const reopened = await open(entry, { ...options(), storage });
  await reopened.waitFor("login");
  expect(loads).toBe(0);
  expect(reopened.shows("无法读取本机登录凭据，请重新授权。")).toBe(false);
  expect(reopened.requests().filter(req => req.url.endsWith("/i"))).toHaveLength(0);

  // Positive control with the same readable vault and no rejection marker.
  const control = await open(entry, options());
  await control.waitFor("nav-compose");
  expect(loads).toBeGreaterThan(0);
  expect(control.requests().filter(req => req.url.endsWith("/i"))).toHaveLength(1);
  locked = false;
  await control.press("nav-settings");
  await control.press("logout");
  await control.waitFor("login");
  expect(records.size).toBe(0);
  expect(Object.values(control.storage())).not.toContain("1");
  const clean = await open(entry, { ...options(), storage: control.storage() });
  await clean.waitFor("login");
  expect(clean.requests().filter(req => req.url.endsWith("/i"))).toHaveLength(0);
});
