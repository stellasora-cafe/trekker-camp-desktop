// SPDX-License-Identifier: Apache-2.0

import { CampError } from "./errors";
import type { Account, CreateNote, Note, Page } from "./types";

// The full "i" response includes private account settings. Keep them out of UI state.
export function accountView(account: Account): Account {
  if (!account?.id || !account.username) throw new CampError("BAD_RESPONSE");
  const {
    id, name, username, host, avatarUrl, avatarDecorations, emojis, onlineStatus, badgeRoles,
    isBot, isCat, isLocked, isAdmin, isModerator, roles, hasPendingReceivedFollowRequest,
    hasUnreadNotification, unreadNotificationsCount, bannerUrl, description, notesCount,
    pinnedNoteIds, mutedWords, hasUnreadAnnouncement, hasUnreadChatMessages,
    followersCount, followingCount, policies,
  } = account;
  return {
    id, name, username, host, avatarUrl, avatarDecorations, emojis, onlineStatus, badgeRoles,
    isBot, isCat, isLocked, isAdmin, isModerator, roles, hasPendingReceivedFollowRequest,
    hasUnreadNotification, unreadNotificationsCount, bannerUrl, description, notesCount,
    pinnedNoteIds, mutedWords, hasUnreadAnnouncement, hasUnreadChatMessages,
    followersCount, followingCount,
    policies: policies && { ltlAvailable: policies.ltlAvailable, canPublicNote: policies.canPublicNote,
      noteEachClipsLimit: policies.noteEachClipsLimit, canInvite: policies.canInvite,
      inviteLimit: policies.inviteLimit, inviteLimitCycle: policies.inviteLimitCycle,
      canManageCustomEmojis: policies.canManageCustomEmojis, canManageAvatarDecorations: policies.canManageAvatarDecorations,
      scheduledNoteLimit: policies.scheduledNoteLimit, noteDraftLimit: policies.noteDraftLimit,
      canSearchNotes: policies.canSearchNotes, canSearchUsers: policies.canSearchUsers,
      canCreateChannel: policies.canCreateChannel, maxFileSizeMb: policies.maxFileSizeMb, chatAvailability: policies.chatAvailability },
  };
}

export function display(note: Note) {
  return note.renote && !note.text && !note.files?.length && !note.poll && !note.cw ? note.renote : note;
}

export function notePayload(input: CreateNote): CreateNote {
  const note: CreateNote = { visibility: input.visibility };
  if (input.text?.trim()) note.text = input.text;
  if (input.cw?.trim()) note.cw = input.cw;
  if (input.fileIds?.length) note.fileIds = [...new Set(input.fileIds)];
  if (input.channelId) note.channelId = input.channelId;
  if (input.localOnly) note.localOnly = true;
  if (input.reactionAcceptance !== undefined) note.reactionAcceptance = input.reactionAcceptance;
  if (input.replyId) note.replyId = input.replyId;
  if (input.renoteId) note.renoteId = input.renoteId;
  if (input.visibility === "specified") {
    if (!input.visibleUserIds?.length) throw new CampError("NO_RECIPIENTS");
    note.visibleUserIds = [...new Set(input.visibleUserIds)];
  }
  if (input.poll) {
    const { choices, multiple, expiresAt, expiredAfter } = input.poll;
    const options = choices.map(item => item.trim());
    if (options.length < 2 || options.length > 10 || options.some(item => !item || Array.from(item).length > 50) ||
        new Set(options).size !== options.length) throw new CampError("INVALID_POLL");
    note.poll = { choices: options, multiple };
    if (expiredAfter != null) {
      if (!Number.isSafeInteger(expiredAfter) || expiredAfter < 1) throw new CampError("ALREADY_EXPIRED");
      note.poll.expiredAfter = expiredAfter;
    } else if (expiresAt != null) {
      if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) throw new CampError("ALREADY_EXPIRED");
      note.poll.expiresAt = expiresAt;
    }
  }
  if (!note.text && !note.fileIds && !note.renoteId && !note.poll) throw new CampError("EMPTY_NOTE");
  return note;
}

export function checkedNote(note: Note): Note {
  if (!note?.id || !note.user?.id) throw new CampError("BAD_RESPONSE");
  return note;
}

// A since-only request is oldest first on both the SQL and Redis paths.
export function newestFirst<T extends { id: string }>(items: T[], page?: Page): T[] {
  if (!Array.isArray(items) || items.some(item => !item?.id)) throw new CampError("BAD_RESPONSE");
  return page?.sinceId && !page.untilId ? items.reverse() : items;
}

/** Merge already ordered pages, retaining the place of existing rows when an ID reappears. */
export function mergeById<T extends { id: string }>(
  current: readonly T[],
  incoming: readonly T[],
  side: "prepend" | "append" = "prepend",
): T[] {
  const updates = new Map(incoming.map(item => [item.id, item]));
  const rows = current.map(row => {
    const update = updates.get(row.id);
    updates.delete(row.id);
    return update ?? row;
  });
  const added = Array.from(updates.values());
  return side === "prepend" ? added.concat(rows) : rows.concat(added);
}

/** Complete short gaps, then jump to the newest window on a long absence. */
export async function catchUpFrom<T extends { id: string }>(
  load: (page: Page) => Promise<T[]>,
  sinceId: string,
  count: (items: T[]) => number = items => items.length,
): Promise<T[]> {
  const limit = 100;
  const first = await load({ sinceId, limit });
  if (count(first) < limit || first[0].id === sinceId) return first;
  const second = await load({ sinceId: first[0].id, limit });
  if (count(second) < limit) return mergeById(first, second);
  // Two full pages already exceed the pending and notification windows.
  // The head refresh avoids streaming months of history through JS on wake.
  const head = await load({ limit });
  if (count(head) < limit) return head;
  const previous = await load({ untilId: head[head.length - 1].id, limit });
  return mergeById(head, previous, "append");
}
