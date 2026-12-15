// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { context, untracked, type Accessor } from "nsh";
import { MediaActive, mediaHidden } from "./media";

// One clock for all visible rows, including those being recycled by List.
export const Clock = context<Accessor<number>>(() => Date.now());

/** Drop the shared clock subscription while the page is retained off screen.
 * Returning to the page reads the current tick, with no per-item timer. */
export function pageTime() {
  const clock = Clock();
  return MediaActive()() && !mediaHidden() ? clock() : untracked(clock);
}

const units = [
  [31536000, "年"], [2592000, "个月"], [604800, "周"], [86400, "天"],
  [3600, "小时"], [60, "分钟"], [1, "秒"],
] as const;

export function relativeTime(value: string | number, now = pageTime()): string {
  const timestamp = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(timestamp)) return "没有";
  const seconds = (now - timestamp) / 1000;
  if (seconds >= -3 && seconds < 10) return "刚刚";
  const distance = Math.abs(seconds);
  for (const [unit, word] of units) {
    if (seconds < 0 ? distance <= unit : distance < unit) continue;
    const count = unit < 3600 ? Math.floor(distance / unit) : Math.round(distance / unit);
    return count + word + (seconds < 0 ? "后" : "前");
  }
  return "刚刚";
}

export function absoluteTime(value: string | number): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "没有";
  const day = date.getFullYear() + "/" + (date.getMonth() + 1) + "/" + date.getDate();
  const clock = [date.getHours(), date.getMinutes(), date.getSeconds()].map(n => String(n).padStart(2, "0"));
  return day + " " + clock.join(":");
}

export function plainDescription(source: string): string {
  return source.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
}
