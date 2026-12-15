// SPDX-License-Identifier: Apache-2.0

import { expect, test } from "nsh/test";
import { CAMP, createResources, LOCAL } from "./resources";
import type { Site } from "../camp";

const icon = "/client-assets/brand/camp.png";
const banner = "/static-assets/banner.png";
const font = "/client-assets/camp/fonts/misans-v1/MiSans-Medium.woff2";
const pause = () => new Promise<void>(resolve => setTimeout(resolve, 10));
function site(origin = LOCAL, revision = "1") {
  return {
    origin, resources: async () => ({ revision }),
    site: async () => ({ meta: { name: "旅人营地", iconUrl: icon }, stats: {} } as Site),
  };
}
const load = async () => ({ family: "MiSans" });

test("overlapping static updates keep both paths and retry only failed images", async () => {
  let resume!: () => void;
  const delayed = new Promise<void>(resolve => { resume = resolve; });
  const calls: string[] = [];
  const resources = createResources(load, async url => {
    calls.push(url);
    if (url.includes(icon)) await delayed;
    if (url.includes(banner) && calls.filter(c => c.includes(banner)).length === 1) throw Error("offline");
  });
  await resources.start(site());
  await resources.refresh();
  const mark = icon + "?size=32";
  expect(resources.asset(mark)).toBe(LOCAL + mark + "&camp-revision=1");
  expect(resources.asset(banner)).toBe(LOCAL + banner + "?camp-revision=1");
  const first = resources.update({ revision: "2", paths: [icon] });
  const second = resources.update({ revision: "3", paths: [banner] });
  resume();
  await Promise.all([first, second]);
  expect(calls[0]).toBe(LOCAL + mark + "&camp-revision=2");
  expect(resources.asset(mark)).toBe(calls[0]);
  expect(resources.asset(banner)).toBe(LOCAL + banner + "?camp-revision=1");
  const n = calls.length;
  await resources.update({ revision: "3", paths: [] });
  expect(calls.length).toBe(n + 1);
  expect(resources.asset(banner)).toBe(LOCAL + banner + "?camp-revision=3");
  await resources.update({ revision: "2", paths: [] });
  expect(resources.asset(mark)).toBe(calls[0]);
  expect(resources.asset("/client-assets/new.png")).toBe(LOCAL + "/client-assets/new.png?camp-revision=3");
});

test("login and logout reuse in-flight MiSans weights and retry missing ones", async () => {
  const calls: string[] = [];
  let resume!: () => void;
  const blocked = new Promise<void>(resolve => { resume = resolve; });
  const resources = createResources(async source => {
    const url = String(source);
    calls.push(url);
    await blocked;
    if (url.includes(font) && calls.length === 2) throw Error("temporary offline");
    return load();
  });
  await resources.start(site());
  await resources.start(site());
  expect(calls.length).toBe(1);
  resume();
  await pause();
  expect(calls.length).toBe(4);
  await resources.refresh();
  await pause();
  expect(calls.length).toBe(5);
  expect(calls[4]).toBe(LOCAL + font + "?camp-revision=1");
  await resources.start(site());
  await resources.update({ revision: "2", paths: [icon] });
  expect(calls.length).toBe(5);
  await resources.update({ revision: "3", paths: [font] });
  await pause();
  expect(calls.length).toBe(9);
  expect(calls[6]).toBe(LOCAL + font + "?camp-revision=3");
  expect(resources.fontFamily()).toBe("MiSans");
});

test("a late font or static image cannot leak across sites", async () => {
  let resume!: () => void;
  const delayed = new Promise<void>(resolve => { resume = resolve; });
  const resources = createResources(async source => {
    if (String(source).startsWith(LOCAL)) {
      await delayed;
      return { family: "OldSite" };
    }
    return load();
  }, async () => delayed);
  await resources.start(site());
  resources.asset(icon);
  const update = resources.update({ revision: "934567890123456789", paths: [icon] });
  await resources.start(site(CAMP, "0"));
  resume();
  await update;
  await pause();
  expect(resources.site().iconUrl).toBe(CAMP + icon + "?camp-revision=0");
  expect(resources.fontFamily()).toBe("MiSans");
});
