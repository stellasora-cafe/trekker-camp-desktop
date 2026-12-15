// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { CampError } from "./errors";
import type { DriveFile, User } from "./types";
import type { BirthdayPeriod } from "../platform/widgets";

export interface Birthday { id: string; birthday: string; user: User }
export interface ServerInfo {
  cpu: { model: string; cores: number };
  mem: { total: number };
  fs: { total: number; used: number };
}
export const birthdayLimit = 18;
export function birthdayRange(period: BirthdayPeriod, begin: Date) {
  const date = (d: Date) => ({ month: d.getMonth() + 1, day: d.getDate() });
  if (period === "today") return date(begin);
  const days = period === "week" ? 7 : period === "month" ? 30 : 3;
  return { begin: date(begin), end: date(new Date(begin.getTime() + days * 86_400_000)) };
}
export interface FeedItem { title: string; link: string }
const memoKey = { scope: ["client", "base"], key: "memo" };
const clickerKey = { scope: ["clickerGame"], key: "saveData" };
type Call = <T>(endpoint: string, body?: object) => Promise<T>;
interface ClickerSave {
  gameVersion: number;
  cookies: number;
  totalCookies: number;
  totalHandmadeCookies: number;
  clicked: number;
  achievements: unknown[];
  facilities: unknown[];
}

// A Deck column and the sidebar can show the same account. Share its count,
// in-flight load and writes. A save keeps every other Web field unchanged.
function clickerSession(call: Call, owns: () => boolean) {
  const views = new Set<(count: number | null) => void>();
  let current: ClickerSave | undefined;
  let saved: ClickerSave | undefined;
  let loading = false;
  let writing: Promise<void> | undefined;

  function announce() {
    for (const update of views) update(current?.cookies ?? null);
  }
  async function write() {
    while (current && saved !== current && owns()) {
      const value = current;
      await call<void>("i/registry/set", { ...clickerKey, value });
      saved = value;
    }
  }
  function save() {
    if (!writing && current && saved !== current) {
      // A failed snapshot stays dirty for the next visible interval.
      writing = write().catch(() => {}).finally(() => { writing = undefined; });
    }
    return writing ?? Promise.resolve();
  }
  async function load() {
    if (current) { announce(); return; }
    if (loading || !owns()) return;
    loading = true;
    try {
      const value = await call<ClickerSave>("i/registry/get", clickerKey);
      if (![value?.gameVersion, value?.cookies, value?.totalCookies, value?.totalHandmadeCookies, value?.clicked]
        .every(n => Number.isFinite(n) && n >= 0)) throw new CampError("BAD_RESPONSE");
      if (owns()) current = saved = value;
    } catch (cause) {
      if (owns() && views.size && cause instanceof CampError && cause.code === "NO_SUCH_KEY") {
        current = { gameVersion: 2, cookies: 0, totalCookies: 0, totalHandmadeCookies: 0, clicked: 0, achievements: [], facilities: [] };
        void save();
      }
    } finally {
      loading = false;
      if (owns()) announce();
    }
  }
  function click() {
    if (!current || !owns()) return;
    current = { ...current, cookies: current.cookies + 1, clicked: current.clicked + 1,
      totalCookies: current.totalCookies + 1, totalHandmadeCookies: current.totalHandmadeCookies + 1 };
    if (current.cookies === 1) void call<void>("i/claim-achievement", { name: "cookieClicked" }).catch(() => {});
    announce();
  }
  return { views, load, click, save };
}

export function feedItems(items: Partial<FeedItem>[], origin: string): FeedItem[] {
  const rows: FeedItem[] = [];
  for (const item of items) {
    if (typeof item?.link !== "string" || !item.link.trim()) continue;
    const url = URL.parse(item.link, origin);
    if (!url || (url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) continue;
    rows.push({ link: url.href, title: item.title || url.href });
    if (rows.length === 100) break;
  }
  return rows;
}

export function createWidgets(call: Call) {
  const feeds = new Map<string, Promise<FeedItem[]>>();
  const games = new Map<string, ReturnType<typeof clickerSession>>();
  return {
    clicker(userId: string, owns: () => boolean, update: (count: number | null) => void) {
      const game = games.get(userId) ?? clickerSession(call, owns);
      games.set(userId, game);
      game.views.add(update);
      void game.load();
      return {
        click: game.click, save: game.save, retry: game.load,
        async release() {
          game.views.delete(update);
          await game.save();
          if (!game.views.size && games.get(userId) === game) games.delete(userId);
        },
      };
    },
    async memo() {
      const entry = await call<{ value: string | null }>("i/registry/get-detail", memoKey).catch(error => {
        if (error instanceof CampError && error.code === "NO_SUCH_KEY") return null;
        throw error;
      });
      const text = entry === null ? null : entry.value;
      if (text !== null && typeof text !== "string") throw new CampError("BAD_RESPONSE");
      return text ?? "";
    },
    saveMemo: (value: string) => call<void>("i/registry/set", { ...memoKey, value }),
    async slideshow(folderId: string) {
      const files = await call<DriveFile[]>("drive/files", { folderId, type: "image/*", limit: 100 });
      return files.filter(file => file.url && file.type?.startsWith("image/")).slice(0, 100);
    },
    lists: () => call<{ id: string; name: string }[]>("users/lists/list"),
    async userList(listId: string) {
      const list = await call<{ name: string; userIds?: string[] }>("users/lists/show", { listId });
      const users = await call<User[]>("users/show", { userIds: list.userIds ?? [] });
      return { name: list.name, users };
    },
    birthdays: (period: BirthdayPeriod, begin: Date, offset: number) => call<Birthday[]>(
      "users/get-following-users-by-birthday", { birthday: birthdayRange(period, begin), limit: birthdayLimit, offset }),
    async photos() {
      const files = await call<DriveFile[]>("drive/stream", { type: "image/*", limit: 9 });
      return files.filter(file => file.type?.startsWith("image/")).slice(0, 9);
    },
    async onlineUsers() {
      return (await call<{ count: number }>("get-online-users-count")).count;
    },
    async serverInfo() {
      const info = await call<ServerInfo>("server-info");
      if (typeof info?.cpu?.model !== "string" || ![info.cpu.cores, info.mem?.total, info.fs?.total, info.fs?.used]
        .every(value => Number.isFinite(value) && value >= 0)) throw new CampError("BAD_RESPONSE");
      return info;
    },
    rss(url: string, origin: string) {
      const existing = feeds.get(url);
      if (existing) return existing;
      const feed = call<{ items: Partial<FeedItem>[] }>("fetch-rss", { url })
        .then(data => feedItems(data.items, origin)).finally(() => feeds.delete(url));
      feeds.set(url, feed);
      return feed;
    },
  };
}
