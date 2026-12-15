// SPDX-License-Identifier: Apache-2.0

import { context, type Accessor } from "nsh";

// One clock for all visible rows, including those being recycled by List.
export const Clock = context<Accessor<number>>(() => Date.now());

export function relativeTime(value: string, now = Clock()()): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "";
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (seconds < 3) return "刚刚";
  if (seconds < 60) return seconds + "秒前";
  if (seconds < 3600) return Math.floor(seconds / 60) + "分钟前";
  if (seconds < 86400) return Math.floor(seconds / 3600) + "小时前";
  if (seconds < 86400 * 30) return Math.floor(seconds / 86400) + "天前";
  const date = new Date(timestamp);
  return date.getFullYear() + "/" + (date.getMonth() + 1) + "/" + date.getDate();
}

export function plainDescription(source: string): string {
  return source.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
}
