// SPDX-License-Identifier: Apache-2.0

export const defaultWidgets = ["calendar", "notifications", "trends"] as const;

export const widgetNames = [
  "profile", "instanceInfo", "memo", "notifications", "timeline", "calendar", "rss", "rssTicker", "trends",
  "clock", "activity", "photos", "digitalClock", "unixClock", "postForm", "slideshow", "serverMetric",
  "onlineUsers", "jobQueue", "aichan", "userList", "clicker", "birthdayFollowings", "chat",
] as const;
export type DesktopWidget = typeof widgetNames[number];
export type TimelineSource = "home" | "local" | "list" | "antenna";
export interface TimelineOptions { src: TimelineSource; target?: string; name?: string; height: number }
export interface ClockOptions {
  size: "small" | "medium" | "large";
  thickness: number;
  graduations: "numbers" | "dots" | "none";
  fadeGraduations: boolean;
  sAnimation: "none" | "elastic" | "easeOut";
  twentyFour: boolean;
  label: "none" | "time" | "tz" | "timeAndTz";
  timezone: number | null;
}
export interface RssOptions { url: string; refreshIntervalSec: number; maxEntries: number }
export type BirthdayPeriod = "today" | "3day" | "week" | "month";
export interface WidgetOptions {
  notifications?: { height: number; excludeTypes: string[] };
  timeline?: TimelineOptions;
  memo?: { height: number };
  clock?: ClockOptions;
  digitalClock?: { showMs: boolean; showLabel: boolean; timezone: number | null };
  unixClock?: { showMs: boolean; showLabel: boolean };
  rss?: RssOptions;
  rssTicker?: RssOptions & { reverse: boolean; duration: number; shuffle: boolean };
  activity?: { view: 0 | 1 };
  serverMetric?: { view: number };
  jobQueue?: { sound: boolean };
  clicker?: { showHeader: boolean };
  slideshow?: { height: number; folderId?: string };
  userList?: { listId: string };
  birthdayFollowings?: { height: number; period: BirthdayPeriod };
  hiddenHeaders?: DesktopWidget[];
  transparent?: DesktopWidget[];
}
export const rssDefaults: RssOptions = {
  url: "http://feeds.afpbb.com/rss/afpbb/afpbbnews", refreshIntervalSec: 60, maxEntries: 15,
};
export const clockDefaults: ClockOptions = {
  size: "medium", thickness: 0.2, graduations: "numbers", fadeGraduations: true,
  sAnimation: "elastic", twentyFour: false, label: "none", timezone: null,
};

export function widgetOrder(order: unknown): DesktopWidget[] {
  if (!Array.isArray(order)) return [...defaultWidgets];
  return Array.from(new Set(order.filter((id): id is DesktopWidget => widgetNames.includes(id))));
}

function numberIn(n: unknown, min: number, max: number, fallback: number) {
  return typeof n === "number" && Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}
function zone(n: unknown) {
  return typeof n === "number" && Number.isInteger(n) && n >= -720 && n <= 840 ? n : null;
}
function rssOptions(rss: Partial<RssOptions>): RssOptions {
  return {
    url: typeof rss.url === "string" && rss.url ? rss.url.slice(0, 8192) : rssDefaults.url,
    refreshIntervalSec: numberIn(rss.refreshIntervalSec, 10, 86400, 60),
    maxEntries: numberIn(rss.maxEntries, 1, 100, 15),
  };
}
export function widgetOptions(value: unknown): WidgetOptions {
  const options: WidgetOptions = {};
  if (!value || typeof value !== "object") return options;
  const v = value as WidgetOptions;
  if (v.notifications) {
    const { height, excludeTypes } = v.notifications;
    options.notifications = {
      height: numberIn(height, 140, 1200, 300),
      excludeTypes: Array.isArray(excludeTypes) ? [...new Set(excludeTypes.filter(value => typeof value === "string"))] : [],
    };
  }
  if (v.memo) options.memo = { height: numberIn(v.memo.height, 60, 900, 100) };
  if (v.timeline) {
    const { src, target, name, height } = v.timeline;
    const size = numberIn(height, 140, 1200, 300);
    if ((src === "list" || src === "antenna") && typeof target === "string" && target) {
      options.timeline = { src, target, name: typeof name === "string" ? name : target, height: size };
    } else options.timeline = { src: src === "local" ? "local" : "home", height: size };
  }
  if (v.clock) {
    const c = v.clock;
    options.clock = {
      size: c.size === "small" || c.size === "large" ? c.size : "medium",
      thickness: c.thickness === 0.1 || c.thickness === 0.3 ? c.thickness : 0.2,
      graduations: c.graduations === "dots" || c.graduations === "none" ? c.graduations : "numbers",
      sAnimation: c.sAnimation === "none" || c.sAnimation === "easeOut" ? c.sAnimation : "elastic",
      fadeGraduations: c.fadeGraduations !== false, twentyFour: c.twentyFour === true, timezone: zone(c.timezone),
      label: c.label === "time" || c.label === "tz" || c.label === "timeAndTz" ? c.label : "none",
    };
  }
  if (v.digitalClock) options.digitalClock = {
    showMs: v.digitalClock.showMs !== false, showLabel: v.digitalClock.showLabel !== false, timezone: zone(v.digitalClock.timezone),
  };
  if (v.unixClock) options.unixClock = { showMs: v.unixClock.showMs !== false, showLabel: v.unixClock.showLabel !== false };
  if (v.rss) options.rss = rssOptions(v.rss);
  if (v.rssTicker) options.rssTicker = {
    ...rssOptions(v.rssTicker), reverse: v.rssTicker.reverse === true, shuffle: v.rssTicker.shuffle !== false,
    duration: numberIn(v.rssTicker.duration, 5, 3600, 70),
  };
  if (v.activity) options.activity = { view: v.activity.view === 1 ? 1 : 0 };
  if (v.jobQueue) options.jobQueue = { sound: v.jobQueue.sound === true };
  if (v.clicker) options.clicker = { showHeader: v.clicker.showHeader === true };
  if (v.serverMetric) {
    const { view } = v.serverMetric;
    options.serverMetric = { view: Number.isInteger(view) && view >= 0 && view <= 4 ? view : 0 };
  }
  if (v.slideshow) {
    const id = v.slideshow.folderId;
    options.slideshow = { height: numberIn(v.slideshow.height, 60, 1200, 300),
      folderId: typeof id === "string" && id ? id : undefined };
  }
  if (typeof v.userList?.listId === "string" && v.userList.listId) options.userList = { listId: v.userList.listId };
  if (v.birthdayFollowings) {
    const { period, height } = v.birthdayFollowings;
    options.birthdayFollowings = { height: numberIn(height, 140, 1200, 300),
      period: period === "today" || period === "week" || period === "month" ? period : "3day" };
  }
  if (Array.isArray(v.hiddenHeaders)) options.hiddenHeaders = widgetOrder(v.hiddenHeaders);
  if (Array.isArray(v.transparent)) options.transparent = widgetOrder(v.transparent);
  return options;
}
