// SPDX-License-Identifier: Apache-2.0

import { mergeById } from "../camp/model";

// Retain adjacent pages in both directions. A discarded edge is always
// reachable again by querying sinceId/untilId on the new boundary.
export const PAGE = 20;
export const GUEST_PAGE = 10;
export const WINDOWS = {
  timeline: PAGE * 10,
  guest: GUEST_PAGE * 5,
  pending: PAGE * 4,
  replies: PAGE * 6,
  notifications: PAGE * 6,
  history: 32,
};

// Live messages can overtake a reconnect response. Order and deduplicate
// the complete head before trimming, preserving arrival order for ties.
export function mergeRecent<T extends { id: string; createdAt: string }>(current: T[], incoming: T[]) {
  return mergeById(current, incoming).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function mergePage<T extends { id: string }>(
  current: T[], incoming: T[], direction: "older" | "newer", budget: number,
) {
  const rows = mergeById(current, incoming, direction === "older" ? "append" : "prepend");
  const trimmed = rows.length > budget;
  const added = rows.length - current.length;
  return {
    rows: trimmed ? direction === "older" ? rows.slice(-budget) : rows.slice(0, budget) : rows,
    trimmed, added,
  };
}
