// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { batch, cleanup, signal } from "nsh";
import type { AppModel, NotificationTab } from "../app/model";
import { mergePage, mergeRecent, PAGE, WINDOWS } from "../app/window";
import type { CampNotification, Note } from "../camp/types";
import { notificationTypes } from "./NotificationFilter";

export type InboxItem = CampNotification | Note;
type Direction = "newer" | "older" | "head";

// An active filter has independent cursors. The unfiltered widget keeps its
// original subscriptions and never receives a mentions page.
export function notificationFeed(app: AppModel, tab: NotificationTab, filter: string, hidden: string[] = []) {
  if (tab === "all" && !filter && !hidden.length) return app;
  const rows = signal<InboxItem[]>([]);
  const busy = signal(false);
  const older = signal(false);
  const newer = signal(false);
  const failed = signal(false);
  const exclude = filter ? notificationTypes.filter(type => type !== filter) : hidden;
  const limit = tab === "all" ? PAGE : 10;
  let disposed = false;
  cleanup(() => { disposed = true; });
  cleanup(app.watchNotes(map => {
    rows.update(items => items.map(item => {
      if ("visibility" in item) return map(item);
      return item.note ? { ...item, note: map(item.note) } : item;
    }));
  }));
  if (tab === "all") cleanup(app.watchNotifications(items => {
    const incoming = items.filter(item => !exclude.includes(item.type.split(":")[0]));
    if (!incoming.length || newer()) return;
    const next = mergeRecent<InboxItem>(rows(), incoming);
    if (next.length > WINDOWS.notifications) older.set(true);
    rows.set(next.slice(0, WINDOWS.notifications));
  }));

  async function load(side: Direction) {
    if (busy() || disposed) return;
    const back = side === "older";
    const cursor = side === "head" ? undefined : rows().at(back ? -1 : 0)?.id;
    if (side !== "head" && (!cursor || !(back ? older() : newer()))) return;
    busy.set(true);
    failed.set(false);
    try {
      const page = { limit, untilId: back ? cursor : undefined, sinceId: !back ? cursor : undefined };
      const data = tab === "all" ? await app.filteredNotifications(page, exclude) :
        await app.mentions(page, tab === "directNotes");
      if (disposed || (cursor && cursor !== rows().at(back ? -1 : 0)?.id)) return;
      const next = mergePage<InboxItem>(rows(), data, side === "newer" ? "newer" : "older", WINDOWS.notifications);
      batch(() => {
        (side === "newer" ? newer : older).set((tab === "all" ? data.length > 0 : data.length === limit) && next.added > 0);
        if (next.trimmed) (side === "newer" ? older : newer).set(true);
        rows.set(next.rows);
      });
    } catch {
      if (!disposed) failed.set(true);
    } finally {
      if (!disposed) busy.set(false);
    }
  }
  void load("head");
  return {
    notifications: rows, notificationsLoading: busy, moreNotifications: older, newerNotifications: newer,
    loadNotifications: () => load("older"), loadNewerNotifications: () => load("newer"),
    failed, retry: () => load("head"),
  };
}
