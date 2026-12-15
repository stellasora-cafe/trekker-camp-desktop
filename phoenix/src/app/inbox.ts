// SPDX-License-Identifier: Apache-2.0

import { batch, signal } from "nsh";
import type { CampNotification, CampClient, Account, Note, Page } from "../camp";
import { clearNotifications, setBadge, showNotification } from "../platform";
import type { NotificationTab } from "./model";
import { mergePage, mergeRecent, PAGE, WINDOWS } from "./window";

interface Context {
  client(): CampClient;
  account(): Account | null;
  grouped?(): boolean;
  enabled(): boolean;
  playNotification?(): void;
  withDialog?<T>(request: Promise<T>): Promise<T>;
  fail(error: unknown): void;
  open(): void;
  detail(id: string): void;
}

function title(item: CampNotification): string {
  const name = item.user?.name || item.user?.username || "旅人";
  switch (item.type) {
    case "reaction": return name + " 回应了你的帖子";
    case "reply": return name + " 回复了你的帖子";
    case "mention": return name + " 提到了你";
    case "renote": return name + " 转发了你的帖子";
    case "follow": return name + " 关注了你";
    default: return "旅人营地有新通知";
  }
}

export function createInbox(ctx: Context) {
  const notifications = signal<CampNotification[]>([]);
  const notificationTab = signal<NotificationTab>("all");
  const notificationFilter = signal("");
  const subscribers = new Set<(items: CampNotification[]) => void>();
  const notificationsLoading = signal(false);
  const moreNotifications = signal(false);
  const newerNotifications = signal(false);
  const unread = signal(0);
  let generation = 0;
  let view = 0;
  let latest = "";
  let newWhileReading = 0;
  let marking = false;
  let sequence = 0;

  function setUnread(count: number) {
    sequence++;
    unread.set(Math.max(0, count));
    void setBadge(unread()).catch(() => {});
  }

  function read() {
    setUnread(0);
    void clearNotifications().catch(() => {});
  }

  function accountChanged(me: Account) {
    if (typeof me.unreadNotificationsCount === "number") setUnread(me.unreadNotificationsCount);
    else if (me.hasUnreadNotification !== undefined) setUnread(me.hasUnreadNotification ? Math.max(1, unread()) : 0);
  }

  function clearWindow() {
    view++;
    latest = "";
    newWhileReading = 0;
    batch(() => {
      notifications.set([]);
      notificationsLoading.set(false);
      moreNotifications.set(false);
      newerNotifications.set(false);
    });
  }

  function reset() {
    generation++;
    marking = false;
    sequence = 0;
    batch(() => {
      notificationTab.set("all");
      notificationFilter.set("");
      clearWindow();
      read();
    });
  }

  // A preference change replaces page cursors, not the account's badge or read acknowledgment.
  function regroup() {
    clearWindow();
    return load();
  }

  function grouped() { return ctx.grouped?.() ?? true; }

  function incoming(items: CampNotification[]) {
    for (const listener of subscribers) listener(items);
    if (newerNotifications()) {
      newWhileReading += items.length;
      return;
    }
    const ordered = mergeRecent(notifications(), items);
    if (ordered.length > WINDOWS.notifications) moreNotifications.set(true);
    notifications.set(ordered.slice(0, WINDOWS.notifications));
  }

  async function load(direction: "older" | "newer" | "head" = "head") {
    if (!ctx.account() || notificationsLoading()) return;
    const older = direction === "older";
    const cursor = direction === "head" ? undefined : notifications().at(older ? -1 : 0)?.id;
    if (direction !== "head" && (!cursor || !(older ? moreNotifications() : newerNotifications()))) return;
    const run = view;
    notificationsLoading.set(true);
    try {
      const rows = await ctx.client().notifications({ limit: PAGE,
        untilId: older ? cursor : undefined, sinceId: !older ? cursor : undefined }, undefined, grouped());
      if (run !== view) return;
      // Like Web's default Paginator, keep paging short results: grouping,
      // filtering and deleted accounts can all shrink a nonterminal page.
      const hasRows = rows.length > 0;
      if (direction === "head") {
        latest = rows[0]?.id ?? latest;
        moreNotifications.set(hasRows || notifications().length >= PAGE);
        incoming(rows);
      } else {
        if (notifications().at(older ? -1 : 0)?.id !== cursor) return;
        const next = mergePage(notifications(), rows, direction, WINDOWS.notifications);
        batch(() => {
          if (older) moreNotifications.set(hasRows && next.added > 0);
          else {
            newerNotifications.set((hasRows && next.added > 0) || newWhileReading > 0);
            newWhileReading = 0;
          }
          if (next.trimmed) (older ? newerNotifications : moreNotifications).set(true);
          notifications.set(next.rows);
        });
      }
    } catch (error) {
      if (run === view) ctx.fail(error);
    } finally {
      if (run === view) notificationsLoading.set(false);
    }
  }

  function live(item: CampNotification) {
    const me = ctx.account();
    if (!me || notifications().some(row => row.id === item.id)) return;
    incoming([item]);
    ctx.playNotification?.();
    setUnread(unread() + 1);
    if (ctx.enabled()) {
      // Keep private text and hidden media off the lock screen.
      void showNotification({ id: me.id + "/" + item.id, title: title(item), body: "点击查看通知" }).catch(() => {});
    }
  }

  function press(key: string) {
    const [accountId, id] = key.split("/");
    if (!ctx.account() || accountId !== ctx.account()?.id || !id) return;
    const note = notifications().find(item => item.id === id)?.note;
    if (note) ctx.detail(note.id);
    else ctx.open();
  }

  async function catchUp() {
    if (!ctx.account()) return;
    const run = view;
    try {
      if (!latest) await load();
      else {
        const rows = await ctx.client().catchUpNotifications(latest, grouped());
        if (run !== view) return;
        if (rows.length) {
          latest = rows[0].id;
          incoming(rows);
        }
      }
      if (run !== view) return;
      // The snapshot includes events received during paging. Only changes
      // that happen after starting this request can supersede it.
      const initial = sequence;
      const me = await ctx.client().me();
      if (run === view && sequence === initial) accountChanged(me);
    } catch (error) {
      if (run === view) ctx.fail(error);
    }
  }

  async function markRead(showDialog = false) {
    if (marking || !ctx.account()) return;
    const run = generation;
    const seen = sequence;
    marking = true;
    try {
      const request = ctx.client().markNotificationsRead();
      await (showDialog && ctx.withDialog ? ctx.withDialog(request) : request);
      if (run === generation && seen === sequence) read();
    } catch (error) {
      if (run === generation) ctx.fail(error);
    } finally {
      if (run === generation) marking = false;
    }
  }

  function updateRelated(map: (note: Note) => Note) {
    notifications.update(items => items.map(item => {
      if (!item.note) return item;
      const note = map(item.note);
      return note === item.note ? item : { ...item, note };
    }));
  }

  return {
    reset, regroup, live, read, load, press, accountChanged, catchUp, updateRelated,
    actions: {
      notifications, notificationsLoading, moreNotifications, unread, markRead,
      notificationTab, notificationFilter,
      watchNotifications(receive: (items: CampNotification[]) => void) {
        subscribers.add(receive);
        return () => { subscribers.delete(receive); };
      },
      setNotificationTab: (tab: NotificationTab) => notificationTab.set(tab),
      setNotificationFilter: (type: string) => notificationFilter.set(type),
      filteredNotifications: (page: Page, exclude: string[]) => ctx.client().notifications(page, exclude, grouped()),
      mentions: (page: Page, direct: boolean) => ctx.client().mentions(page, direct),
      showNotifications() {
        notificationTab.set("all");
        notificationFilter.set("");
        ctx.open();
        if (!notifications().length) void load();
      },
      newerNotifications, loadNotifications: () => load("older"), loadNewerNotifications: () => load("newer"),
    },
  };
}
