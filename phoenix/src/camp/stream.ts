// SPDX-License-Identifier: Apache-2.0

import type { WebSocketConnection } from "websocket";
import { wait } from "./errors";
import { accountView } from "./model";
import type { Account, CampNotification, DriveFile, Note, ResourceUpdate, StreamHandlers, Timeline, TimelineFilter } from "./types";

type Socket = Pick<WebSocketConnection, "read" | "write" | "close" | "closeCode" | "dispose">;
export type Dial = (url: string, options: { headers: Record<string, string> }) => Promise<Socket>;

interface StreamOptions {
  dial: Dial;
  origin: string;
  headers: Record<string, string>;
  feed: Timeline | null;
  filter?: TimelineFilter;
  watches?: ReturnType<typeof createFeedWatches>;
  handlers: StreamHandlers;
  revoked(): void;
  probe(): Promise<void>;
}

type ChannelEvent = { id: string; type: string; body?: unknown };
type Frame = { type: string; body?: unknown };

// MkStreamingNotesTimeline sends identical options for REST and streaming.
// Sensitive notes stay in the feed and get a reversible local disclosure.
export function timelineParams(feed: Timeline, filter?: TimelineFilter) {
  if (!filter) return {};
  return {
    withRenotes: filter.withRenotes,
    ...(feed === "local" ? { withReplies: filter.withReplies } : {}),
    ...(filter.onlyFiles && (feed !== "local" || !filter.withReplies) ? { withFiles: true } : {}),
  };
}

// Registrations belong to the authenticated client, not a particular socket.
// Replacing the main timeline or reconnecting replays only the current views.
type Watch = {
  kind: "channel" | "list" | "antenna" | "role" | Timeline;
  target: string;
  readers: Set<(note: Note) => void>;
};

export function createFeedWatches() {
  const watches = new Map<string, Watch>();
  let nextId = 0;
  let send: ((frame: Frame) => void) | undefined;
  type StatReader = { receive(event: "stats" | "statsLog", body: unknown): void; history: boolean; pending: boolean };
  function metrics(channel: "serverStats" | "queueStats", prefix: string, length: number) {
    const stats = new Set<StatReader>();
    let statsId = "";
    let logPending = false;

    function requestLog() {
      if (!send || logPending || ![...stats].some(reader => reader.pending)) return;
      logPending = true;
      const id = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
      send({ type: "ch", body: { id: statsId, type: "requestLog", body: { id, length } } });
    }

    function joinStats() {
      if (!stats.size || !send) return;
      logPending = false;
      statsId = prefix + ++nextId;
      for (const reader of stats) reader.pending = reader.history;
      send({ type: "connect", body: { id: statsId, channel, params: {} } });
      requestLog();
    }

    function watchStats(receive: StatReader["receive"], history = true) {
      const reader = { receive, history, pending: history };
      stats.add(reader);
      if (stats.size === 1) joinStats();
      else if (history) requestLog();
      return () => {
        if (!stats.delete(reader) || stats.size > 0) return;
        if (statsId) send?.({ type: "disconnect", body: { id: statsId } });
        statsId = "";
        logPending = false;
      };
    }

    function receiveStats(event: ChannelEvent) {
      if (!statsId || event.id !== statsId) return false;
      if (event.type === "statsLog" && Array.isArray(event.body)) {
        logPending = false;
        for (const reader of stats) {
          if (!reader.pending) continue;
          reader.pending = false;
          reader.receive("statsLog", event.body);
        }
      } else if (event.type === "stats" && event.body && typeof event.body === "object") {
        for (const reader of stats) reader.receive("stats", event.body);
      }
      return true;
    }

    function clear() {
      stats.clear();
      statsId = "";
      logPending = false;
    }
    return { join: joinStats, watch: watchStats, receive: receiveStats, clear };
  }
  const server = metrics("serverStats", "server-", 50);
  const queue = metrics("queueStats", "queue-", 1);

  function join(id: string, view: Watch) {
    const timeline = view.kind === "home" || view.kind === "local";
    const channel = timeline ? view.kind + "Timeline" : view.kind === "list" ? "userList" :
      view.kind === "role" ? "roleTimeline" : view.kind;
    const params = timeline ? {} : { [view.kind + "Id"]: view.target };
    send?.({ type: "connect", body: { id, channel, params } });
  }

  function watch(kind: Watch["kind"], target: string, receive: (note: Note) => void) {
    const found = [...watches].find(([, view]) => view.kind === kind && view.target === target);
    const id = found?.[0] ?? "view-" + ++nextId;
    const view: Watch = found?.[1] ?? { kind, target, readers: new Set() };
    const reader = (note: Note) => receive(note);
    view.readers.add(reader);
    if (!found) {
      watches.set(id, view);
      join(id, view);
    }
    return () => {
      if (!view.readers.delete(reader) || view.readers.size || watches.get(id) !== view) return;
      watches.delete(id);
      send?.({ type: "disconnect", body: { id } });
    };
  }

  return {
    watch, serverStats: server.watch, queueStats: queue.watch,
    receiveStats: (event: ChannelEvent) => server.receive(event) || queue.receive(event),
    get: (id: string) => watches.get(id),
    bind(write: (frame: Frame) => void) {
      send = write;
      for (const [id, view] of watches) join(id, view);
      server.join();
      queue.join();
      return () => { if (send === write) send = undefined; };
    },
    clear() {
      send = undefined;
      server.clear();
      queue.clear();
      for (const view of watches.values()) view.readers.clear();
      watches.clear();
    },
  };
}

function channelEvent(event: ChannelEvent, handlers: StreamHandlers, seen: Set<string>, view?: Watch): void {
  if (event.id === "main" && (event.type === "newChatMessage" || event.type === "chatHistoryChanged")) {
    handlers.onRoomsChanged?.(event.type === "newChatMessage");
    return;
  }
  if (event.id === "main" && event.type === "readAllNotifications") {
    handlers.onReadAll?.();
    return;
  }
  if (!event.body || typeof event.body !== "object") return;
  if (event.id === "main" && event.type === "driveFileCreated") {
    const file = event.body as DriveFile;
    if (file.id && file.url && file.type) handlers.onDriveFileCreated?.(file);
    return;
  }
  if (event.id === "main" && event.type === "meUpdated") {
    handlers.onAccount?.(accountView(event.body as Account));
    return;
  }
  const note = (event.id === "feed" || !!view) && event.type === "note";
  const notification = event.id === "main" && (event.type === "notification" || event.type === "unreadNotification");
  const item = event.body as CampNotification | Note;
  if ((!note && !notification) || !item.id || (note && !item.user?.id)) return;
  if (view?.kind === "channel" && (item as Note).channelId !== view.target) return;
  const key = event.id + ":" + item.id;
  if (seen.has(key)) return;
  seen.add(key);
  if (seen.size > 512) seen.delete(seen.values().next().value!);
  if (view) {
    for (const reader of view.readers) reader(item as Note);
  } else if (note) handlers.onNote?.(item as Note);
  else handlers.onNotification?.(item as CampNotification);
}

export function startStream(options: StreamOptions): () => void {
  const { handlers, feed, headers } = options;
  const url = options.origin.replace(/^http/, "ws") + "/client-streaming";
  const controller = new AbortController();
  const { signal } = controller;
  const seen = new Set<string>();
  let connectedBefore = false;

  async function receive(socket: Socket): Promise<void> {
    let closing = false;
    const close = () => {
      if (closing) return;
      closing = true;
      void socket.close().catch(() => {});
    };
    if (signal.aborted) {
      close();
      socket.dispose();
      return;
    }
    signal.addEventListener("abort", close, { once: true });
    const join = (id: string, channel: string, params: object = {}) =>
      socket.write(JSON.stringify({ type: "connect", body: { id, channel, params } }));
    const ping = JSON.stringify({ type: "ping" });
    let lastFrame = Date.now();
    const heartbeat = setInterval(() => {
      if (Date.now() - lastFrame > 55_000) close();
      else if (!closing) void socket.write(ping).catch(close);
    }, 25_000);

    let detach: (() => void) | undefined;
    try {
      if (headers.Authorization) await join("main", "main");
      if (feed) await join("feed", feed === "home" ? "homeTimeline" : "localTimeline", timelineParams(feed, options.filter));
      if (signal.aborted) return;
      if (headers.Authorization) detach = options.watches?.bind(frame => {
        if (!closing) void socket.write(JSON.stringify(frame)).catch(close);
      });
      // The server handles ping after its prior connect messages, including their async work.
      await socket.write(ping);
      let online = false;
      while (!signal.aborted) {
        const data = await socket.read();
        if (signal.aborted || data == null) break;
        lastFrame = Date.now();
        if (typeof data !== "string") continue;
        let frame: Frame;
        try { frame = JSON.parse(data); } catch { continue; }
        if (frame?.type === "clientSessionRevoked") {
          options.revoked();
          return;
        }
        if (!online && (frame?.type === "pong" || frame?.type === "channel")) {
          online = true;
          handlers.onState?.("online");
          if (connectedBefore) handlers.onReconnect?.();
          connectedBefore = true;
        }
        if (frame?.type === "channel" && frame.body) {
          if (!feed && (frame.body as ChannelEvent).id === "feed") continue;
          const event = frame.body as ChannelEvent;
          if (!options.watches?.receiveStats(event)) channelEvent(event, handlers, seen, options.watches?.get(event.id));
        } else if (frame?.type === "clientResourcesUpdated" && frame.body) {
          const { revision, paths } = frame.body as ResourceUpdate;
          if (/^\d+$/.test(revision) && Array.isArray(paths) && paths.every(path => typeof path === "string")) {
            handlers.onResources?.({ revision, paths });
          }
        }
      }
    } finally {
      detach?.();
      clearInterval(heartbeat);
      signal.removeEventListener("abort", close);
      if (!signal.aborted && socket.closeCode === 4001) options.revoked();
      close();
      socket.dispose();
    }
  }

  async function loop(): Promise<void> {
    let failures = 0;
    while (!signal.aborted) {
      handlers.onState?.(connectedBefore || failures ? "reconnecting" : "connecting");
      const started = Date.now();
      let socket: Socket | undefined;
      try {
        socket = await options.dial(url, { headers });
        await receive(socket);
      } catch {
        // Native handshakes may report EPROTO without exposing a 426 response.
        if (!socket && !signal.aborted) await options.probe().catch(() => {});
      }
      if (signal.aborted) return;
      if (Date.now() - started > 60_000) failures = 0;
      handlers.onState?.("offline");
      await wait(Math.min(30_000, 1_000 * 2 ** failures), signal).catch(() => {});
      failures++;
    }
  }

  void loop();
  return () => controller.abort();
}
