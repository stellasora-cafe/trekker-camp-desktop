// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { launch } from "../../tests/fixtures";
import { visitorBars } from "./VisitorChart";

const entry = "../../App.tsx";
const endpoint = "charts/active-users";
const chartRequests = (app: App) => app.requests().filter(req => req.url.endsWith("/" + endpoint));
const count = (app: App) => app.accessibility("guest-chart")?.value?.split("，").at(-1);
const meta = { body: { clientOptions: { showTimelineForVisitor: false } } };
const read = [42, 15, 12, 20, 0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36, 39, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 1];

test("calendar bars are chronological, bounded to 30 local dates and use the web minimum scale", () => {
  const date = new Date(2024, 2, 1, 12);
  const chart = visitorBars([...read, 900], date);
  expect(chart.days).toHaveLength(30);
  expect(chart.days[0]).toEqual({ date: "2/1", count: 1 });
  expect(chart.days[28]).toEqual({ date: "2/29", count: 15 });
  expect(chart.days[29]).toEqual({ date: "3/1", count: 42 });
  expect([chart.step, chart.max]).toEqual([10, 50]);
  const empty = visitorBars([0, 0], new Date(2026, 0, 1));
  expect(empty.days[0].date).toBe("12/31");
  expect([empty.step, empty.max]).toEqual([2, 10]);
  expect(visitorBars([], date).days).toEqual([]);
});

test("activity chart shows only read counts, supports pointer and keyboard inspection, and reuses data on wake", async () => {
  const app = await open(entry, {
    ...launch({ routes: { meta, [endpoint]: { body: { read, write: [777] } } } }),
    reducedMotion: false, clock: {},
  });
  await app.waitFor("guest-chart");
  expect(chartRequests(app)).toHaveLength(1);
  expect(JSON.parse(chartRequests(app)[0].body!)).toMatchObject({ limit: 30, span: "day" });
  expect(app.layout("guest-chart")).toMatchObject({ width: 390, height: 156 });
  expect(app.accessibility("guest-chart")).toMatchObject({ role: "adjustable", label: "最近 30 天活跃用户" });
  expect(count(app)).toBe("42 人");
  await app.hover("guest-chart");
  await app.waitFor("guest-chart-value");
  expect(count(app)).not.toBe("42 人");
  await app.press("guest-chart");
  await app.keyboard.press("Home");
  expect(count(app)).toBe("1 人");
  await app.keyboard.press("ArrowRight");
  expect(count(app)).toBe("13 人");
  await app.keyboard.press("End");
  expect(count(app)).toBe("42 人");
  await app.keyboard.press("ArrowLeft");
  expect(count(app)).toBe("15 人");
  await app.keyboard.press("Escape");
  expect(app.shows("guest-chart-value")).toBe(false);
  await app.setLifecycle("background");
  await app.clock!.fastForward(65000);
  await app.setLifecycle("active");
  await app.clock!.runFor(80);
  expect(chartRequests(app)).toHaveLength(1);
});

test("activity policy prevents loading or exposing a chart", async () => {
  const app = await open(entry, {
    ...launch({ routes: { meta: { body: { clientOptions: { showActivitiesForVisitor: false } } } } }),
    clock: {}, reducedMotion: true,
  });
  await app.waitFor("guest-timeline");
  await app.clock!.runFor(80);
  expect(app.shows("guest-chart")).toBe(false);
  expect(chartRequests(app)).toHaveLength(0);
});

test("an empty read series stays empty without fabricating zero counts", async () => {
  const app = await open(entry, {
    ...launch({ routes: { meta, [endpoint]: { body: { read: [] } } } }), clock: {}, reducedMotion: true,
  });
  await app.waitFor("暂无活跃用户数据");
  expect(app.shows("guest-chart")).toBe(false);
  expect(app.shows("guest-chart-retry")).toBe(false);
});

test("a chart mounted offscreen waits for the foreground, with a single request in the narrow layout", async () => {
  const app = await open(entry, {
    ...launch({ width: 390, scheme: "dark", routes: {
      meta: { ...meta, delay: 2000 }, [endpoint]: { body: { read } },
    } }), clock: {}, reducedMotion: true,
  });
  await app.waitFor("login");
  await app.setLifecycle("background");
  await app.clock!.fastForward(2500);
  await app.clock!.runFor(80);
  expect(chartRequests(app)).toHaveLength(0);
  await app.setLifecycle("active");
  await app.waitFor("guest-chart");
  expect(app.layout("guest-chart")!.width).toBe(318);
  expect(chartRequests(app)).toHaveLength(1);
});

test("activity errors stay in the panel until an explicit retry", async () => {
  let calls = 0;
  const app = await open(entry, {
    ...launch({ routes: { meta, [endpoint]: () => ({ body: { read: ++calls === 1 ? [-3] : read } }) } }),
    clock: {}, reducedMotion: true,
  });
  await app.waitFor("guest-chart-retry");
  await app.clock!.fastForward(30000);
  expect(chartRequests(app)).toHaveLength(1);
  await app.press("guest-chart-retry");
  await app.waitFor("guest-chart");
  expect(count(app)).toBe("42 人");
  expect(chartRequests(app)).toHaveLength(2);
});

test("a late visitor response cannot re-open the chart or replace a newer guest dashboard", async () => {
  let calls = 0;
  const app = await open(entry, {
    ...launch({ routes: { meta, [endpoint]: () => ++calls === 1
      ? { delay: 8000, body: { read: [900] } } : { body: { read } } } }),
    clock: {}, reducedMotion: true,
  });
  await app.waitUntil(() => chartRequests(app).length === 1);
  await app.press("login");
  await app.waitFor("nav-compose");
  expect(app.shows("guest-chart")).toBe(false);
  await app.press("nav-settings");
  await app.press("logout");
  await app.waitFor("guest-chart");
  await app.clock!.fastForward(8500);
  expect(chartRequests(app)).toHaveLength(2);
  expect(count(app)).toBe("42 人");
});
