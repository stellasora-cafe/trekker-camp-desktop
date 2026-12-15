// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import type { ColumnType, DeckColumn } from "./interface";
import type { IconName } from "../ui/control";

export const columnTypes: Record<ColumnType, [string, IconName]> = {
  main: ["主列", "home"], widgets: ["小工具", "apps"], notifications: ["通知", "bell"],
  tl: ["时间线", "home"], antenna: ["天线", "antenna"], list: ["列表", "list"],
  channel: ["频道", "device-tv"], clip: ["便签", "paperclip"], mentions: ["提及", "at"],
  direct: ["指定魔王", "mail"], roleTimeline: ["角色时间线", "badges"], chat: ["心链", "messages"],
};
export const columnKeys = Object.keys(columnTypes) as ColumnType[];
export const usesTarget = (type: ColumnType) =>
  type === "tl" || type === "list" || type === "antenna" || type === "channel" || type === "clip" || type === "roleTimeline";

export function columnsByStack(columns: DeckColumn[]) {
  const result = new Map<string, DeckColumn[]>();
  for (const col of columns) {
    const id = col.group ?? col.id;
    if (!result.has(id)) result.set(id, []);
    result.get(id)!.push(col);
  }
  return Array.from(result.values());
}

export type Move = "left" | "right" | "up" | "down" | "stack" | "pop" | "remove";
export function changeLayout(columns: DeckColumn[], id: string, move: Move) {
  const groups = columnsByStack(columns);
  const x = groups.findIndex(group => group.some(item => item.id === id));
  if (x < 0) return columns;
  const group = groups[x];
  const y = group.findIndex(item => item.id === id);
  if (move === "left" || move === "right") {
    const other = x + (move === "left" ? -1 : 1);
    if (!groups[other]) return columns;
    [groups[x], groups[other]] = [groups[other], group];
  } else if (move === "up" || move === "down") {
    const other = y + (move === "up" ? -1 : 1);
    if (!group[other]) return columns;
    [group[y], group[other]] = [group[other], group[y]];
  } else if (move === "stack") {
    if (x === 0) return columns;
    groups[x - 1].push(...group.splice(y, 1));
  } else if (move === "pop") {
    if (group.length === 1) return columns;
    groups.splice(x + 1, 0, group.splice(y, 1));
  } else group.splice(y, 1);
  return groups.flatMap(items => items.map(item => ({
    ...item, group: items.length > 1 ? items[0].id : undefined,
    collapsed: items.length > 1 && item.collapsed,
  })));
}
