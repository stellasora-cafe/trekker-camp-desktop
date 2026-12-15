// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { CampError } from "./errors";

// Only the eight site-local queue names are routable. The overview response
// includes all server queues, so filter it before exposing any rows to the UI.
export const localQueues = [
  "system", "endedPollNotification", "postScheduledNote", "db", "relationship",
  "objectStorage", "userWebhookDeliver", "systemWebhookDeliver",
] as const;
export type QueueName = typeof localQueues[number];
const jobStates = ["completed", "failed", "active", "delayed", "wait"] as const;
type JobState = typeof jobStates[number];
export type JobFilter = "all" | "latest" | JobState;
export type ClearState = "*" | JobState;
export type QueueMetrics = { completed: { data: number[] }; failed: { data: number[] } };
export interface QueueInfo {
  name: QueueName;
  isPaused: boolean;
  counts: { active: number; delayed: number; waiting: number };
  metrics: QueueMetrics;
}
export interface QueueStats extends QueueInfo {
  qualifiedName: string;
  db: {
    processId: string;
    port: number;
    runId: string;
    uptime: number;
    clients: { connected: number; blocked: number };
    memory: { peak: number; total: number | null; used: number };
  };
}
export interface QueueJob {
  id: string;
  name: string;
  timestamp: number;
  processedOn?: number | null;
  processedBy?: string;
  finishedOn?: number | null;
  progress?: unknown;
  attempts: number;
  delay?: number;
  failedReason?: string | null;
  isFailed: boolean;
  stacktrace: string[];
  data: unknown;
  opts: { attempts?: number; repeat?: unknown; [key: string]: unknown };
  returnValue?: unknown;
}

function isLocal(value: string): value is QueueName {
  return (localQueues as readonly string[]).includes(value);
}
function check(queue: QueueName) {
  if (!isLocal(queue)) throw new CampError("BAD_RESPONSE");
  return queue;
}
function validate<T extends QueueInfo>(entry: T): T {
  const metrics = entry?.metrics;
  if (!entry?.counts || typeof entry.isPaused !== "boolean" ||
      ![entry.counts.active, entry.counts.delayed, entry.counts.waiting].every(Number.isFinite) ||
      !Array.isArray(metrics?.completed?.data) || !Array.isArray(metrics?.failed?.data)) {
    throw new CampError("BAD_RESPONSE");
  }
  return entry;
}
function checkedJob(row: QueueJob, queue: QueueName) {
  if (!row?.id || typeof row.id !== "string" || typeof row.name !== "string" || !Number.isFinite(row.timestamp) ||
      !row.opts || !Array.isArray(row.stacktrace)) throw new CampError("BAD_RESPONSE");
  // Mirror QueueService.redactJobData before data reaches details or Copy raw.
  if ((queue === "userWebhookDeliver" || queue === "systemWebhookDeliver") &&
      row.data && typeof row.data === "object" && "secret" in row.data) {
    return { ...row, data: { ...row.data, secret: "(redacted)" } };
  }
  return row;
}

export type QueueRequest = <T>(endpoint: string, body?: object, access?: "required", signal?: AbortSignal) => Promise<T>;
export function createAdminQueue(call: QueueRequest) {
  const read = <T>(endpoint: string, body: object, signal?: AbortSignal) =>
    call<T>("admin/queue/" + endpoint, body, "required", signal);
  return {
    async queues(signal?: AbortSignal) {
      const rows = await read<QueueInfo[]>("queues", {}, signal);
      if (!Array.isArray(rows)) throw new CampError("BAD_RESPONSE");
      return rows.filter(row => isLocal(row?.name)).map(validate<QueueInfo>);
    },
    async stats(queue: QueueName, signal?: AbortSignal) {
      const result = validate(await read<QueueStats>("queue-stats", { queue: check(queue) }, signal));
      if (result.name !== queue || !result.db?.clients || !result.db.memory) throw new CampError("BAD_RESPONSE");
      return result;
    },
    async jobs(queue: QueueName, filter: JobFilter, query: string, signal?: AbortSignal) {
      const state = filter === "all" ? jobStates : filter === "latest" ? ["completed", "failed"] : [filter];
      const rows = await read<QueueJob[]>("jobs", {
        queue: check(queue), state, ...(query.trim() ? { search: query } : {}),
      }, signal);
      if (!Array.isArray(rows)) throw new CampError("BAD_RESPONSE");
      return rows.map(row => checkedJob(row, queue));
    },
    async job(queue: QueueName, jobId: string, signal?: AbortSignal) {
      const row = checkedJob(await read<QueueJob>("show-job", { queue: check(queue), jobId }, signal), queue);
      if (row.id !== jobId) throw new CampError("BAD_RESPONSE");
      return row;
    },
    async logs(queue: QueueName, jobId: string, signal?: AbortSignal) {
      const logs = await read<string[]>("show-job-logs", { queue: check(queue), jobId }, signal);
      if (!Array.isArray(logs) || logs.some(line => typeof line !== "string")) throw new CampError("BAD_RESPONSE");
      return logs;
    },
    promote: (queue: QueueName) => call<void>("admin/queue/promote-jobs", { queue: check(queue) }),
    pause: (queue: QueueName) => call<void>("admin/queue/pause", { queue: check(queue) }),
    resume: (queue: QueueName) => call<void>("admin/queue/resume", { queue: check(queue) }),
    clear(queue: QueueName, state: ClearState) {
      if (state !== "*" && !jobStates.includes(state)) throw new CampError("BAD_RESPONSE");
      return call<void>("admin/queue/clear", { queue: check(queue), state });
    },
    retry: (queue: QueueName, jobId: string) => call<void>("admin/queue/retry-job", { queue: check(queue), jobId }),
    remove: (queue: QueueName, jobId: string) => call<void>("admin/queue/remove-job", { queue: check(queue), jobId }),
  };
}
