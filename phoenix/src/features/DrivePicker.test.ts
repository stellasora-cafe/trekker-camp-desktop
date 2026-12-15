// SPDX-License-Identifier: Apache-2.0
import { expect, open, test, type App } from "nsh/test";

const entry = "./DrivePickerProbe.tsx";
const stats = (app: App) => app.texts().find(value => value.startsWith("stats "))!.slice(6).split("/").map(Number);
async function seek(app: App, file: number, step: number) {
  const target = "post-drive-f" + file;
  const seen = new Set<string>();
  // Sample often enough to give adjacent viewports overlap even if a page
  // is swapped during the test driver's multi-frame drag.
  for (let i = 0; i < 74; i++) {
    const panel = app.layout("post-drive-list")!;
    for (const name of app.texts()) {
      const n = /^(\d+)\.png$/.exec(name)?.[1];
      if (!n || seen.has(n)) continue;
      const item = app.layout("post-drive-f" + n);
      if (item && !item.hidden && item.y + item.height > panel.y && item.y < panel.y + panel.height) seen.add(n);
    }
    const tile = app.layout(target);
    if (tile && !tile.clipped && !tile.hidden) break;
    await app.scroll("post-drive-list", step);
  }
  expect(app.layout(target)).toMatchObject({ clipped: false, hidden: false });
  expect(seen.size).toBe(307);
}

for (const [width, height] of [[900, 640], [1440, 900]]) {
  test("drive picker keeps selections and releases old thumbnails at " + width, async () => {
    const app = await open(entry, { width, height, platform: "windows", reducedMotion: true, clock: {} });
    await app.press("浏览网盘");
    await app.waitFor("post-drive-f1");
    const panel = app.layout("post-drive-list")!;
    const first = app.layout("post-drive-f1")!;
    const second = app.layout("post-drive-f2")!;
    const fifth = app.layout("post-drive-f5")!;
    expect(first.y).toBe(fifth.y);
    expect(fifth.x + fifth.width).toBeLessThanOrEqual(panel.x + panel.width);
    expect(panel.y + panel.height).toBeLessThan(height);
    await app.press("post-drive-f1");
    await seek(app, 307, 120);
    expect(app.layout("post-drive-f307")!.x).toBe(second.x);
    await app.press("post-drive-f307");
    await seek(app, 1, -120);
    expect(app.layout("post-drive-f1")!.x).toBe(first.x);
    await app.press("post-drive-f1");
    expect(app.shows("已选择 1 / 16 张")).toBe(true);
    await app.press("post-drive-f3");
    await app.press("post-drive-insert");
    await app.waitFor("files f307,f3");
    await app.press("卸载读数");
    const [mounted, previous, remaining, active] = stats(app);
    expect(previous).toBeGreaterThan(0);
    expect(mounted).toBeGreaterThan(0);
    expect(mounted).toBeLessThanOrEqual(100);
    expect(active).toBeGreaterThan(0);
    expect(active).toBeLessThanOrEqual(width === 900 ? 40 : 50);
    expect(remaining).toBe(0);
  });
}

test("drive picker retries offline, masks sensitive images, and keeps the draft on cancellation", async () => {
  const app = await open(entry, { width: 900, height: 640, platform: "windows", reducedMotion: true });
  await app.press("离线重试");
  await app.waitFor("加载失败，重试");
  await app.press("post-drive-more");
  await app.waitFor("网盘中暂无图片");
  await app.press("post-panel-cancel");
  await app.press("只剩一格");
  await app.waitFor("post-drive-f2");
  expect(app.enabled("post-drive-f3")).toBe(false);
  await app.keyboard.press("Tab");
  await app.keyboard.press("Tab");
  await app.keyboard.press("Enter");
  expect(app.accessibility("post-drive-f2")).toMatchObject({ role: "checkbox", checked: "true" });
  expect(app.shows("已选择 1 / 1 张")).toBe(true);
  expect(app.enabled("post-drive-f1")).toBe(false);
  await app.keyboard.press("Enter");
  expect(app.enabled("post-drive-f1")).toBe(true);
  await app.press("post-drive-f1");
  await app.press("post-panel-cancel");
  expect(stats(app)[0]).toBe(2);
  expect(app.texts().find(value => value.startsWith("files "))!.split(",")).toHaveLength(15);
  await app.press("只剩一格");
  await app.waitFor("post-drive-f1");
  await app.press("post-drive-f1");
  await app.press("post-drive-insert");
  expect(app.texts().find(value => value.startsWith("files "))!.split(",")).toHaveLength(16);
});

test("drive picker ignores a late response and retries only the failed page", async () => {
  const app = await open(entry, { width: 900, height: 640, platform: "windows", reducedMotion: true, clock: {} });
  await app.press("迟到响应");
  await app.waitFor("正在加载网盘…");
  await app.press("post-panel-cancel");
  await app.press("翻页重试");
  await app.waitFor("post-drive-f5");
  await app.press("post-drive-f5");
  await app.wait(600);
  await app.scroll("post-drive-list", 420);
  await app.waitFor("加载失败，重试");
  await app.press("post-drive-more");
  await app.waitFor("post-drive-f33");
  await app.press("post-drive-f33");
  await app.press("post-drive-insert");
  await app.waitFor("files f5,f33");
  await app.press("卸载读数");
  expect(stats(app)[2]).toBe(0);
});
