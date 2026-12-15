// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch } from "../../tests/fixtures";
import { LOCAL } from "../app/resources";

const key = JSON.stringify(["phoenix", LOCAL, "desktop", author.id]);
const closed = (app: App) => JSON.parse(app.storage()[key] ?? "{}").ui?.postFormTipClosed;

async function compose(width: number) {
  const app = await open("../../App.tsx", { ...launch({ width, height: 760 }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-compose");
  await app.waitFor("post-tour");
  return app;
}

test("composer tour follows six measured controls, goes back and remembers completion", async () => {
  const app = await compose(900);
  const targets = ["post-text", "post-toolbar", "post-account", "post-visibility", "post-more", "post-send"];
  const before = targets.map(id => app.layout(id)!);
  await app.press("post-tour");
  for (let i = 0; i < targets.length; i++) {
    const id = "post-tour-spot-" + i;
    await app.waitUntil(() => {
      const spot = app.layout(id);
      return !!spot && Math.abs(spot.x - before[i].x + 8) < 2 && Math.abs(spot.y - before[i].y + 8) < 2 &&
        Math.abs(spot.width - before[i].width - 16) < 2 && Math.abs(spot.height - before[i].height - 16) < 2;
    });
    if (i === 1) {
      await app.press("post-tour-prev");
      await app.waitFor("post-tour-spot-0");
      await app.press("post-tour-next");
    }
    if (i < 5) await app.press("post-tour-next");
  }
  await app.press("post-tour-done");
  await app.waitUntil(() => closed(app) === true);
  expect(app.shows("post-tour")).toBe(false);
  await app.press("post-close");
  await app.press("nav-compose");
  await app.waitFor("post-text");
  expect(app.shows("post-tour")).toBe(false);
});

test("closing the tip persists, current account selection and preview share the posting author", async () => {
  const app = await compose(1440);
  await app.press("post-tour-close");
  await app.waitUntil(() => closed(app) === true);
  await app.press("post-account");
  await app.waitFor("post-drafts");
  await app.waitFor("post-scheduled");
  await app.press("post-account-" + author.id);
  await app.type("post-text", "预览正文");
  await app.press("post-more");
  await app.press("post-preview");
  await app.waitFor("post-preview-author-" + author.id);
  expect(app.shows("post-author-" + author.id)).toBe(true);
});
