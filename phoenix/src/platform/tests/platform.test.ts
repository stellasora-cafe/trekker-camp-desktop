// SPDX-License-Identifier: Apache-2.0

import { expect, open, test } from "nsh/test";

const entry = "./PlatformProbe.tsx";

test("Windows encrypts scoped records or rejects writes without a data directory", async () => {
  const app = await open(entry, { platform: "windows" });
  const hasDirectory = app.shows("有本机目录");
  await app.press("读写");
  if (!hasDirectory) {
    await app.waitFor("本机数据目录不可用");
    expect(app.storage()).toEqual({});
    return;
  }
  await app.waitFor("本机加密可用");
  // Both protected records live in the native vault, outside NSH Storage.
  expect(app.storage()).toEqual({});
  await app.press("清理");
  await app.waitFor("已清理");
  expect(app.storage()).toEqual({});
});

for (const platform of ["linux", "macos"] as const) {
  test(`headless ${platform} reports temporary drafts without native storage`, async () => {
    const app = await open(entry, { platform });
    expect(app.shows("无本机目录")).toBe(true);
    await app.press("读写");
    await app.waitFor("临时模式");
    expect(app.storage()).toEqual({});
    await app.press("清理");
    await app.waitFor("已清理");
    expect(app.storage()).toEqual({});
  });
}

test("desktop preferences are scoped to an account and site", async () => {
  const app = await open(entry, { platform: "windows" });
  await app.press("偏好");
  await app.waitFor("偏好已隔离");
  expect(Object.keys(app.storage())).toHaveLength(1);
});

test("headless desktop only opens HTTP(S) links without user credentials", async () => {
  const app = await open(entry, { platform: "windows" });
  await app.press("浏览器");
  await app.waitFor("已打开");
  expect(app.openedUrls()).toEqual(["https://example.invalid/test"]);
  await app.failOpenUrls("https://example.invalid/*");
  await app.press("浏览器");
  await app.waitFor("无法打开系统浏览器，请设置默认浏览器后重试");
});

test("headless picker rejects renamed files and oversize images", async () => {
  const app = await open(entry, { platform: "windows" });
  app.onPick(() => null);
  await app.press("选图");
  await app.waitFor("已取消选择");
  expect(app.picks()[0]).toMatchObject({ kind: "files", multiple: true, limit: 2 });
  app.onPick(() => [{ name: "说谎的图片.jpg", data: new Uint8Array([1, 2, 3]) }]);
  await app.press("选图");
  await app.waitFor("请选择 PNG、JPEG、GIF、WebP 或 AVIF 格式的图片");
  app.onPick(() => [{ name: "大图.jpg", data: new Uint8Array(1024 * 1024 + 1) }]);
  await app.press("选图");
  await app.waitFor("单张图片不得超过 1 MiB");
  app.onPick(() => [
    { name: "photo.jpeg", data: new Uint8Array([255, 216, 255, 224]) },
    { name: "photo.jpg", data: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]) },
  ]);
  await app.press("选图");
  await app.waitFor("image/jpeg,image/png");
});

test("headless desktop hides to tray, reopens and lets an unsaved draft cancel quit", async () => {
  const app = await open(entry, { platform: "windows" });
  const main = app.window("main");
  await main.pressClose();
  expect(main.state()?.visible).toBe(false);
  await app.reopen();
  expect(main.state()?.visible).toBe(true);
  await app.reopen();
  await app.waitFor("已收起已唤回");
  await app.press("禁用托盘");
  await main.pressClose();
  await app.waitFor("已取消退出");
  expect(main.state()?.visible).toBe(true);
  expect(app.quit()).toBe(false);
});
