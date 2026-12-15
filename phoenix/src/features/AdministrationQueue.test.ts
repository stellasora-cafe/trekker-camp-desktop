// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch } from "../../tests/fixtures";
import { createAdminQueue, type QueueName } from "../camp/admin-queue";
import { canAdminister } from "../camp/administration";
import { queueAmount } from "./AdministrationQueue";
import { queueSamples } from "./AdministrationQueueChart";
import { jobEvents } from "./AdministrationQueueJob";

const queue = { name: "system", isPaused: false, counts: { active: 17, waiting: 7290, delayed: 2 },
  metrics: { completed: { data: [0, 40, 2, 0, 7] }, failed: { data: [0, 2, 3] } } };
const db = { processId: "123", port: 8888, runId: "synthetic", uptime: 500, clients: { connected: 3, blocked: 0 },
  memory: { peak: 2048, total: null, used: 512 } };
const job = { id: "11", name: "sample", timestamp: 1700000000000, processedOn: 1700000000051,
  finishedOn: 1700000000148, data: { id: "item" }, opts: { attempts: 3 }, attempts: 2,
  isFailed: true, failedReason: "local test", progress: 47.6, stacktrace: ["synthetic trace"], returnValue: { ok: false } };
const sent = (app: App, endpoint: string) => app.requests().filter(r => r.url.endsWith("/api/client/admin/queue/" + endpoint));
const body = (app: App, endpoint: string) => JSON.parse(sent(app, endpoint).at(-1)!.body!);
async function enter() {
  let isPaused = false;
  const app = await open("../../App.tsx", { ...launch({ width: 1060, height: 2100, routes: {
    i: { body: { ...author, isModerator: true } }, "admin/abuse-user-reports": { body: [] },
    "admin/queue/queues": { body: [queue, { ...queue, name: "unsupported" }] },
    "admin/queue/queue-stats": () => ({ body: { ...queue, db, qualifiedName: "test:system", isPaused } }),
    "admin/queue/jobs": { body: [job] }, "admin/queue/show-job": { body: { ...job, progress: 90 } },
    "admin/queue/show-job-logs": { body: ["synthetic line"] },
    "admin/queue/pause": () => { isPaused = true; return { status: 204 }; },
    "admin/queue/resume": () => { isPaused = false; return { status: 204 }; },
    "admin/queue/clear": { status: 204 }, "admin/queue/promote-jobs": { status: 204 },
    "admin/queue/remove-job": { status: 204 }, "admin/queue/retry-job": { status: 204 },
  } }), clock: {}, reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-admin");
  await app.waitFor("administration");
  await app.press("admin-job-queue");
  await app.waitFor("queue-card-system");
  return app;
}
async function finish(app: App, endpoint: string) {
  await app.waitUntil(() => sent(app, endpoint).length === 1);
  await app.clock!.fastForward(1100);
  await app.waitUntil(() => !app.shows("waiting-dialog"));
}

test("queue access filters unsupported names before management and redacts a webhook secret", async () => {
  expect(canAdminister(author, "/admin/job-queue")).toBe(false);
  expect(canAdminister({ ...author, isModerator: true }, "/admin/job-queue")).toBe(true);
  const calls: string[] = [];
  const api = createAdminQueue(async <T>(path: string) => {
    calls.push(path);
    return (path.endsWith("/queues") ? [queue, { ...queue, name: "unsupported" }] :
      [{ ...job, data: { id: "item", secret: "synthetic" } }]) as T;
  });
  expect((await api.queues()).map(q => q.name)).toEqual(["system"]);
  const [item] = await api.jobs("userWebhookDeliver", "all", "");
  expect(item.data).toEqual({ id: "item", secret: "(redacted)" });
  let rejected = 0;
  try { await api.clear("unsupported" as QueueName, "*"); } catch { rejected++; }
  try { await api.logs("unsupported" as QueueName, "11"); } catch { rejected++; }
  expect(rejected).toBe(2);
  expect(calls).toEqual(["admin/queue/queues", "admin/queue/jobs"]);
});

test("job graph keeps both extrema and timeline marks unknown attempts without inventing times", () => {
  expect(queueAmount(7290)).toBe("7.29K");
  expect(queueAmount(2048, true)).toBe("2KB");
  expect(queueAmount(null, true)).toBe("?");
  expect(queueSamples([3, 200, 0, 9, 4, 2], 1)).toEqual([0, 1, 2, 5]);
  expect(jobEvents(job).map(e => [e.title, e.delta])).toEqual([
    ["Finished", 97], ["Processed", 50], ["Attempt #1", 1], ["Created", 0],
  ]);
});

test("moderator queue refreshes only visible metrics, debounces search and stops on exit", async () => {
  const app = await enter();
  expect(app.shows("queue-card-unsupported")).toBe(false);
  expect(app.accessibility("queue-chart-system")?.value).toContain("Completed: 7");
  await app.clock!.fastForward(10010);
  await app.waitUntil(() => sent(app, "queues").length === 2);
  await app.press("queue-card-system");
  await app.waitFor("queue-job-11");
  expect(body(app, "jobs")).toEqual({ queue: "system", state: ["completed", "failed", "active", "delayed", "wait"] });
  await app.clock!.fastForward(10010);
  await app.waitUntil(() => sent(app, "queue-stats").length === 2);
  expect(sent(app, "jobs")).toHaveLength(1);
  expect(sent(app, "queues")).toHaveLength(2);
  await app.press("queue-filter-latest");
  await app.waitUntil(() => sent(app, "jobs").length === 2);
  expect(body(app, "jobs").state).toEqual(["completed", "failed"]);
  await app.type("queue-search", "sample");
  await app.clock!.fastForward(800);
  expect(sent(app, "jobs")).toHaveLength(2);
  await app.clock!.fastForward(250);
  await app.waitUntil(() => sent(app, "jobs").length === 3);
  expect(body(app, "jobs").search).toBe("sample");
  await app.setLifecycle("background");
  await app.clock!.fastForward(21200);
  expect(sent(app, "queue-stats")).toHaveLength(2);
  await app.setLifecycle("active");
  await app.waitUntil(() => sent(app, "queue-stats").length === 3);
  await app.press("back");
  await app.clock!.fastForward(21000);
  expect(sent(app, "queue-stats")).toHaveLength(3);
});

test("pause and state removal require confirmation, resume runs directly and refreshes the queue", async () => {
  const app = await enter();
  await app.press("queue-tab-system");
  await app.waitFor("queue-pause");
  await app.press("queue-empty");
  await app.press("queue-empty-cancel");
  expect(sent(app, "clear")).toHaveLength(0);
  await app.press("queue-pause");
  await app.press("queue-pause-confirm");
  await finish(app, "pause");
  await app.waitFor("queue-resume");
  await app.press("queue-resume");
  await finish(app, "resume");
  await app.waitFor("queue-pause");
  await app.press("queue-filter-wait");
  await app.press("queue-clear");
  await app.press("queue-clear-confirm");
  await finish(app, "clear");
  expect(body(app, "clear")).toEqual({ queue: "system", state: "wait" });
});

test("expanded job refreshes independently, loads logs on demand and confirms removal", async () => {
  const app = await enter();
  await app.press("queue-card-system");
  await app.waitFor("queue-job-11");
  await app.press("queue-job-11");
  await app.waitFor("97ms");
  await app.press("queue-job-11-tab-timeline");
  await app.waitFor("Attempt #1");
  expect(app.texts()).toContain("at ?");
  await app.press("queue-job-11-tab-edit");
  await app.waitFor("queue-job-11-editor");
  await app.press("queue-job-11-tab-error");
  await app.waitFor("synthetic trace");
  await app.press("queue-job-11-tab-logs");
  expect(sent(app, "show-job-logs")).toHaveLength(0);
  await app.press("queue-job-11-load");
  await finish(app, "show-job-logs");
  await app.waitFor("synthetic line");
  await app.press("queue-job-11-refresh");
  await app.waitFor("90%");
  expect(sent(app, "jobs")).toHaveLength(1);
  await app.press("queue-job-11-retry");
  await app.press("queue-job-11-retry-cancel");
  expect(sent(app, "retry-job")).toHaveLength(0);
  await app.press("queue-job-11-remove");
  await app.press("queue-job-11-remove-confirm");
  await finish(app, "remove-job");
  expect(body(app, "remove-job")).toEqual({ queue: "system", jobId: "11" });
  expect(app.shows("queue-job-11")).toBe(false);
});
