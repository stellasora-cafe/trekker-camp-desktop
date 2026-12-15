// SPDX-License-Identifier: Apache-2.0

import { expect, open, test } from "nsh/test";
import { launch, post } from "../../tests/fixtures";
import { LOCAL } from "../app/resources";

test("a warning hides the entire preview, same-page anchors share one card and silent links stay silent", async () => {
  const href = "https://example.org/trip";
  const card = post(80, { cw: "游记", text: "[天文台](" + href + "#1) " + href + "#2 ?[相册](https://example.org/fall)" });
  const options = launch({ routes: { "notes/local-timeline": { body: [card] } } });
  const preview = LOCAL + "/url?url=" + encodeURIComponent(href) + "&lang=zh-CN";
  const app = await open("../../App.tsx", { ...options,
    network: { ...options.network as object, [preview]: { body: { url: href, title: "秋日手记", description: "山间的路", sitename: "星野" } } },
  });
  const loads = () => app.requests().filter(r => r.url.startsWith(LOCAL + "/url?"));
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  expect(loads()).toHaveLength(0);
  await app.press("cw-n80");
  await app.waitFor("秋日手记");
  expect(loads()).toHaveLength(1);
  expect(app.layout("cw-n80")!.y).toBeLessThan(app.layout("preview-n80-0")!.y);
  expect(app.shows("preview-n80-1")).toBe(false);
  await app.press("preview-n80-0");
  expect(app.openedUrls()).toContain(href + "#1");
  expect(app.requests().some(r => r.url.endsWith("/notes/show"))).toBe(false);
  await app.press("cw-n80");
  expect(app.shows("preview-n80-0")).toBe(false);
  await app.press("cw-n80");
  await app.waitFor("秋日手记");
  expect(loads()).toHaveLength(1);
});
