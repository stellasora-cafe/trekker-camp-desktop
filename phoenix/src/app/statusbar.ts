// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import type { Note } from "../camp/types";
import { rssDefaults } from "../platform/widgets";

export const statusbarSizes = {
  verySmall: { label: "小+", margin: 7, height: 16, font: 11.25 },
  small: { label: "小", margin: 8, height: 20, font: 12 },
  medium: { label: "中", margin: 10, height: 24, font: 12.75 },
  large: { label: "大", margin: 12, height: 26, font: 13.125 },
  veryLarge: { label: "大+", margin: 14, height: 30, font: 13.5 },
};
export type StatusbarSize = keyof typeof statusbarSizes;
export type StatusbarType = "rss" | "userList";
export interface Statusbar {
  id: string;
  name: string | null;
  type: StatusbarType | null;
  black: boolean;
  size: StatusbarSize;
  props: {
    url?: string;
    shuffle?: boolean;
    userListId?: string;
    display?: "marquee";
    refreshIntervalSec?: number;
    marqueeDuration?: number;
    marqueeReverse?: boolean;
  };
}

let counter = Math.floor(Math.random() * 10000);
export function newStatusbar(): Statusbar {
  const stamp = Math.max(0, Date.now() - 946684800000).toString(36).padStart(8, "0");
  const id = stamp + (++counter).toString(36).padStart(2, "0").slice(-2);
  return { id, name: null, type: null, black: false, size: "medium", props: {} };
}

export function selectStatusbar(bar: Statusbar, type: StatusbarType): Statusbar {
  if (bar.type === type) return bar;
  return {
    ...bar, type, name: type === "rss" ? "NEWS" : "LIST TL",
    props: {
      display: "marquee", refreshIntervalSec: 120, marqueeDuration: 100, marqueeReverse: false,
      ...(type === "rss" ? { url: rssDefaults.url, shuffle: true } : {}),
    },
  };
}

export function validSource(value: string) {
  const url = URL.parse(value);
  return !!url && !url.username && !url.password && (url.protocol === "https:" || url.protocol === "http:");
}

const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, Math.round(value))) : fallback;

// The Web client filters out federation bars in both the editor and the shell.
export function statusbars(input: unknown): Statusbar[] {
  if (!Array.isArray(input)) return [];
  const rows: Statusbar[] = [];
  const seen = new Set<string>();
  for (const item of input) {
    if (!item || typeof item.id !== "string" || !item.id || seen.has(item.id)) continue;
    if (item.type !== null && item.type !== "rss" && item.type !== "userList") continue;
    seen.add(item.id);
    const bar: Statusbar = {
      id: item.id, type: item.type, name: typeof item.name === "string" ? item.name : null,
      black: item.black === true, size: Object.hasOwn(statusbarSizes, item.size) ? item.size : "medium", props: {},
    };
    if (bar.type) {
      const p = item.props ?? {};
      bar.props = {
        display: "marquee", refreshIntervalSec: clamp(p.refreshIntervalSec, 1, 2147483, 120),
        marqueeDuration: clamp(p.marqueeDuration, 5, 150, 100), marqueeReverse: p.marqueeReverse === true,
      };
      if (bar.type === "rss") {
        bar.props.shuffle = p.shuffle !== false;
        bar.props.url = typeof p.url === "string" && validSource(p.url) ? p.url : "";
      } else if (typeof p.userListId === "string" && p.userListId) bar.props.userListId = p.userListId;
    }
    rows.push(bar);
  }
  return rows;
}

// MkMarqueeText computes a cycle length from one copy, not both strips.
export function marqueeTime(pixels: number, duration: number) {
  return Math.max(1, Math.round(pixels * duration * 1000 / 3000));
}

export function noteSummary(note: Note): string {
  if (note.deletedAt) return "(已删除的帖子)";
  if (note.isHidden) return "(隐藏的帖子)";
  let text = note.cw ?? note.text ?? "";
  if (note.files?.length) text += " (" + note.files.length + " 个文件)";
  if (note.poll) text += " (投票)";
  if (note.replyId) text += " RE: " + (note.reply ? noteSummary(note.reply) : "...");
  if (note.renoteId) text += " RN: " + (note.renote ? noteSummary(note.renote) : "...");
  return text.trim().replace(/\s+/g, " ");
}
