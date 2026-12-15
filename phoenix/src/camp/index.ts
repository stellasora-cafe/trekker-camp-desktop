// SPDX-License-Identifier: Apache-2.0

import { openUrl, platform } from "nsh";
import { createWidgets } from "./widgets";
import { createPreferenceProfiles } from "./preferenceProfiles";
import { createRegistry } from "./registry";
import { createShare } from "./share";
import { createExtensionInstaller } from "./extension-installer";
import { createPaletteRegistry } from "./emojiPalette";
import { createAdministration } from "./administration";
import { createInstance } from "./instance";
import { createAccountSettings } from "./accountSettings";
import { createPostActions } from "./postActions";
import { createCollections } from "./collections";
import { createDiscovery } from "./discovery";
import { createRooms } from "./rooms";
import { connect } from "websocket";
import { assertActive, CampError, wait } from "./errors";
import { campOrigin, protocolHeaders, request } from "./http";
import { accountView, catchUpFrom, checkedNote, newestFirst, notePayload } from "./model";
import { createPreviews } from "./preview";
import { createFeedWatches, startStream, timelineParams, type Dial } from "./stream";
import type {
  Account, CampClient, CampEmoji, CampNotification, CampOptions, CreateNote, DriveFile, Note,
  Page, SiteMeta, SiteStats, Timeline, TimelineFilter, Trend, User,
} from "./types";

export type * from "./types";
export { CampError } from "./errors";
export { mergeById } from "./model";

// The server applies the page limit before coalescing consecutive reactions and renotes.
export function notificationCount(rows: CampNotification[]) {
  return rows.reduce((total, item) => total + (item.type === "reaction:grouped" ? item.reactions?.length || 1 :
    item.type === "renote:grouped" ? item.users?.length || 1 : 1), 0);
}

type Transport = { fetch?: typeof fetch; connect?: Dial };
type Authorization = { requestId: string; secret: string; authorizeUrl: string; expiresAt: string };
type Approval = { status: "pending" | "approved" | "denied" | "expired"; i?: string; id?: string };
type Device = { id: string; isCurrent: boolean; kind: string };
type Access = "public" | "optional" | "required";

const systemNames = {
  windows: "Windows", macos: "macOS", linux: "Linux", android: "Android", ios: "iOS", web: "Web",
};

export function createCampClient(options: CampOptions, transport: Transport = {}): CampClient {
  const origin = campOrigin(options.origin);
  const version = options.version ?? "0.1.0";
  const send = transport.fetch ?? fetch;
  const previews = createPreviews(origin, send);
  const watches = createFeedWatches();
  const dial = transport.connect ?? connect;
  const vault = options.vault;
  let session = new AbortController();
  let token: string | undefined;
  let persistent = false;
  let loginPending = false;
  let savingLogin = false;
  let skipRestore = false;
  let loginUrl: string | undefined;
  let updating = false;
  let sending = false;
  let stopStream: (() => void) | undefined;
  let vaultQueue = Promise.resolve();

  // Invalidate old callbacks before letting a new identity issue a request.
  function reset(): void {
    assertActive(session.signal);
    session.abort();
    previews.clear();
    watches.clear();
    session = new AbortController();
    stopStream?.();
    stopStream = undefined;
    token = undefined;
    persistent = false;
    loginPending = false;
    savingLogin = false;
    loginUrl = undefined;
    sending = false;
  }

  // Keep delayed saves, clears and restores ordered even across a quick account switch.
  function store<T>(operation: () => Promise<T>, failure: string): Promise<T | null> {
    const { signal } = session;
    const result = vaultQueue.then(operation).catch(() => {
      if (!signal.aborted) options.onPersistenceError?.(new CampError(failure));
      return null;
    });
    vaultQueue = result.then(() => {});
    return result;
  }

  function clear(): Promise<void | null> {
    return vault ? store(() => vault.clear(), "VAULT_CLEAR_FAILED") : Promise.resolve();
  }

  function revoke(): void {
    if (!token || session.signal.aborted) return;
    reset();
    void clear();
    options.onRevoked?.();
  }

  async function call<T>(
    endpoint: string,
    body: object = {},
    access: Access = "required",
    signal?: AbortSignal,
    credential = token,
  ): Promise<T> {
    if (updating && endpoint !== "manifest" && endpoint !== "ping") {
      throw new CampError("CLIENT_UPDATE_REQUIRED", 426);
    }
    if (access === "required" && !credential) throw new CampError("AUTH_REQUIRED");
    const scope = signal ? AbortSignal.any([signal, session.signal]) : session.signal;
    const auth = access === "public" ? undefined : credential;
    try {
      const result = await request<T>(send, origin, endpoint, protocolHeaders(version, auth), body, scope);
      options.onAvailability?.(true);
      return result;
    } catch (error) {
      assertActive(scope);
      if (error instanceof CampError) {
        if (error.code === "NETWORK" || error.code === "TIMEOUT" || error.status >= 500) {
          options.onAvailability?.(false);
        }
        if (error.status === 401 && auth && auth === token) revoke();
        if (error.status === 426 && !updating) {
          updating = true;
          stopStream?.();
          stopStream = undefined;
          options.onUpdateRequired?.();
        }
      }
      throw error;
    }
  }

  async function handshake(): Promise<void> {
    try {
      const manifest = await call<{ hostApi: number }>("manifest", {}, "public");
      if (manifest.hostApi !== 2) throw new CampError("CLIENT_UPDATE_REQUIRED", 426);
    } catch (error) {
      if (!(error instanceof CampError)) throw error;
      if (error.status === 426 && !updating) {
        updating = true;
        stopStream?.();
        options.onUpdateRequired?.();
      }
      if (error.status !== 503 || error.code !== "DESKTOP_FRONTEND_UNAVAILABLE") throw error;
      const result = await call<{ pong: number }>("ping", {}, "public");
      if (typeof result.pong !== "number") throw new CampError("BAD_RESPONSE");
    }
    updating = false;
  }

  async function reopenLogin(): Promise<boolean> {
    if (!loginUrl) return false;
    try {
      if (options.openBrowser) {
        await options.openBrowser(loginUrl);
        return true;
      }
      return (await openUrl(loginUrl)).opened;
    } catch {
      return false;
    }
  }

  async function cancelLogin(): Promise<void> {
    if (!loginPending) return;
    const remove = savingLogin;
    reset();
    if (remove) {
      // Queue the removal immediately, before a new login can enqueue its save.
      skipRestore = true;
      await clear();
    }
  }

  async function me(): Promise<Account> {
    return accountView(await call<Account>("i"));
  }

  async function login(): Promise<Account> {
    if (token) return me();
    reset();
    loginPending = true;
    const { signal } = session;
    try {
      const { authorizeUrl, requestId, secret, expiresAt } = await call<Authorization>(
        "client-auth/start", { name: "旅人营地 Phoenix", platform: systemNames[platform.os] }, "public");
      assertActive(signal);
      const expires = Date.parse(expiresAt);
      if (!requestId || !/^[\w-]+$/.test(requestId) || !secret || !Number.isFinite(expires) ||
          authorizeUrl !== origin + "/client-auth/" + requestId) throw new CampError("BAD_RESPONSE");
      if (expires <= Date.now()) throw new CampError("AUTH_EXPIRED");
      loginUrl = authorizeUrl;
      const opened = await reopenLogin();
      assertActive(signal);
      if (!opened) throw new CampError("BROWSER_FAILED");
      while (Date.now() < expires) {
        let approval: Approval;
        try {
          approval = await call<Approval>("client-auth/check", { requestId, secret }, "public");
        } catch (error) {
          if (!(error instanceof CampError) || error.status !== 429) throw error;
          await wait(Math.min((error.retryAfter ?? 3) * 1000, expires - Date.now()), signal);
          continue;
        }
        assertActive(signal);
        if (approval.status === "denied") throw new CampError("AUTH_DENIED");
        if (approval.status === "expired") throw new CampError("AUTH_EXPIRED");
        if (approval.status === "approved") {
          const claimed = approval.i;
          if (!claimed || !approval.id) throw new CampError("BAD_RESPONSE");
          const user = accountView(await call<Account>("i", {}, "required", signal, claimed));
          assertActive(signal);
          if (user.id !== approval.id) throw new CampError("BAD_RESPONSE");
          let stored = false;
          if (vault) {
            const saved = await store(async () => {
              if (signal.aborted) return;
              savingLogin = true;
              await vault.save(claimed);
            }, "VAULT_SAVE_FAILED");
            assertActive(signal);
            stored = saved !== null;
          }
          reset();
          token = claimed;
          persistent = stored;
          if (stored) skipRestore = false;
          return user;
        }
        if (approval.status !== "pending") throw new CampError("BAD_RESPONSE");
        await wait(Math.min(1500, expires - Date.now()), signal);
      }
      throw new CampError("AUTH_EXPIRED");
    } finally {
      if (!signal.aborted) {
        loginPending = false;
        loginUrl = undefined;
      }
    }
  }

  async function restore(): Promise<Account | null> {
    if (token) return me();
    if (!vault || skipRestore) return null;
    reset();
    const { signal } = session;
    const saved = await store(() => vault.load(), "VAULT_READ_FAILED");
    assertActive(signal);
    if (!saved) return null;
    try {
      const user = accountView(await call<Account>("i", {}, "required", signal, saved));
      assertActive(signal);
      reset();
      token = saved;
      persistent = true;
      return user;
    } catch (error) {
      if (!(error instanceof CampError) || error.status !== 401) throw error;
      await clear();
      assertActive(signal);
      options.onRevoked?.();
      return null;
    }
  }

  async function logout(): Promise<{ revoked: boolean }> {
    const previous = token;
    reset();
    const { signal } = session;
    const cleanup = clear();
    try {
      if (!previous) return { revoked: false };
      const devices = await call<Device[]>("i/client-sessions", {}, "required", signal, previous);
      const current = devices.find(device => device.isCurrent && device.kind === "desktop");
      if (!current) return { revoked: false };
      await call<void>("i/revoke-client-session", { sessionId: current.id }, "required", signal, previous);
      return { revoked: true };
    } catch (error) {
      return { revoked: error instanceof CampError && error.status === 401 };
    } finally {
      await cleanup;
    }
  }

  async function timeline(feed: Timeline, page: Page = {}, filter?: TimelineFilter): Promise<Note[]> {
    const params = { ...page, ...timelineParams(feed, filter) };
    const rows = feed === "home" ? await call<Note[]>("notes/timeline", params)
      : await call<Note[]>("notes/local-timeline", params, "optional");
    return newestFirst(rows, page);
  }

  async function notifications(page: Page = {}, excludeTypes?: string[], grouped = true): Promise<CampNotification[]> {
    const endpoint = grouped ? "i/notifications-grouped" : "i/notifications";
    const items = await call<CampNotification[]>(endpoint, { ...page, excludeTypes, markAsRead: false });
    return newestFirst(items, page);
  }

  async function createNote(input: CreateNote): Promise<Note> {
    if (sending) throw new CampError("SUBMIT_BUSY");
    const payload = notePayload(input);
    const { signal } = session;
    sending = true;
    try {
      const { createdNote } = await call<{ createdNote: Note }>("notes/create", payload);
      return checkedNote(createdNote);
    } catch (error) {
      if (error instanceof CampError && (error.status >= 500 ||
          ["NETWORK", "TIMEOUT", "BAD_RESPONSE"].includes(error.code))) {
        throw new CampError("SUBMISSION_UNKNOWN", error.status);
      }
      throw error;
    } finally {
      if (!signal.aborted) sending = false;
    }
  }

  return {
    origin,
    widgets: createWidgets(call),
    paletteRegistry: createPaletteRegistry(call),
    preferenceProfiles: createPreferenceProfiles(call),
    registry: createRegistry(call),
    share: createShare(call),
    extensionInstaller: createExtensionInstaller(call),
    administration: createAdministration(call),
    instance: createInstance(call),
    accountSettings: createAccountSettings(call),
    postActions: createPostActions(call),
    collections: createCollections(call),
    discovery: createDiscovery(call),
    rooms: createRooms(call),
    get persistent() { return persistent; },
    handshake, login, cancelLogin, reopenLogin, restore, me, logout, timeline, notifications, createNote,
    watchPreview: previews.watch,
    async site() {
      const meta = await call<SiteMeta>("meta", { detail: true }, "public");
      const stats = meta.clientOptions?.showActivitiesForVisitor === false ? null :
        await call<SiteStats>("stats", {}, "public").catch(() => null);
      return { meta, stats };
    },
    trends: () => call<Trend[]>("hashtags/trend", {}, "public"),
    async visitors() {
      const { read } = await call<{ read: number[] }>("charts/active-users", { limit: 30, span: "day" }, "public");
      if (!Array.isArray(read) || !read.every(n => Number.isSafeInteger(n) && n >= 0)) throw new CampError("BAD_RESPONSE");
      return read.slice(0, 30);
    },
    async mentions(page, direct) {
      const rows = await call<Note[]>("notes/mentions", { ...page, visibility: direct ? "specified" : undefined });
      return newestFirst(rows, page);
    },
    featured: () => call<Note[]>("notes/featured", {}, "public"),
    async userNotes(userId, page) {
      const rows = await call<Note[]>("users/notes", {
        ...page, userId, withReplies: true, withRenotes: true, withChannelNotes: true,
      });
      return newestFirst(rows, page);
    },
    resources: () => call<{ revision: string }>("client-resources", {}, "public"),
    note: async (id, signal) => checkedNote(await call<Note>("notes/show", { noteId: id }, "optional", signal)),
    replies: async (id, page) => newestFirst(await call<Note[]>("notes/replies", { ...page, noteId: id }, "optional"), page),
    react: (id, reaction) => reaction === null
      ? call<void>("notes/reactions/delete", { noteId: id })
      : call<void>("notes/reactions/create", { noteId: id, reaction }),
    vote: (id, choice) => call<void>("notes/polls/vote", { noteId: id, choice }),
    async driveFiles(page = {}) {
      const rows = await call<DriveFile[]>("drive/files", { ...page, type: "image/*" });
      return newestFirst(rows, page).filter(file => file.type?.startsWith("image/") && file.url);
    },
    async listEmojis() {
      const result = await call<{ emojis: CampEmoji[] }>("emojis", {}, "public");
      if (!Array.isArray(result?.emojis)) throw new CampError("BAD_RESPONSE");
      return result.emojis.filter(emoji => emoji?.name && emoji.url);
    },
    async searchLocalUsers(query) {
      const username = query.trim().replace(/^@/, "");
      if (!username || username.includes("@")) return [];
      const list = await call<User[]>("users/search-by-username-and-host", {
        username, host: null, detail: false, limit: 10,
      });
      if (!Array.isArray(list)) throw new CampError("BAD_RESPONSE");
      return list.filter(item => item?.id && !item.host && item.username);
    },
    unrenote: id => call<void>("notes/unrenote", { noteId: id }),
    async upload(file, signal) {
      const form = new FormData();
      form.append("file", file, file.name);
      const saved = await call<DriveFile>("drive/files/create", form, "required", signal);
      if (!saved?.id || !saved.url) throw new CampError("BAD_RESPONSE");
      return saved;
    },
    markNotificationsRead: () => call<void>("notifications/mark-all-as-read"),
    catchUp: (feed, sinceId, filter) => catchUpFrom(page => timeline(feed, page, filter), sinceId),
    catchUpNotifications: (sinceId, grouped) => catchUpFrom(page => notifications(page, undefined, grouped), sinceId, notificationCount),
    watchQueueStats(receive) {
      assertActive(session.signal);
      if (updating) throw new CampError("CLIENT_UPDATE_REQUIRED", 426);
      if (!token) throw new CampError("AUTH_REQUIRED");
      return watches.queueStats(receive);
    },
    watchServerStats(receive, history) {
      assertActive(session.signal);
      if (updating) throw new CampError("CLIENT_UPDATE_REQUIRED", 426);
      if (!token) throw new CampError("AUTH_REQUIRED");
      return watches.serverStats(receive, history);
    },
    watchFeed(kind, id, receive) {
      assertActive(session.signal);
      if (updating) throw new CampError("CLIENT_UPDATE_REQUIRED", 426);
      if (!token) throw new CampError("AUTH_REQUIRED");
      return watches.watch(kind, id, receive);
    },
    subscribe(feed, handlers, filter) {
      assertActive(session.signal);
      if (updating) throw new CampError("CLIENT_UPDATE_REQUIRED", 426);
      if (!token && feed === "home") throw new CampError("AUTH_REQUIRED");
      stopStream?.();
      stopStream = startStream({
        origin, dial, headers: protocolHeaders(version, token), feed, handlers, filter, watches: token ? watches : undefined,
        revoked: revoke, probe: handshake,
      });
      return stopStream;
    },
    dispose() {
      if (!session.signal.aborted) {
        reset();
        session.abort();
      }
    },
  };
}
