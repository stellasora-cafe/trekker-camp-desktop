// SPDX-License-Identifier: Apache-2.0

import type { Note, Page, User } from "./types";

type Named = { id: string; name: string };
export interface Channel extends Named {
  userId: string | null;
  description?: string | null;
  bannerUrl?: string | null;
  bannerId?: string | null;
  color?: string;
  lastNotedAt?: string | null;
  isFollowing?: boolean;
  isFavorited?: boolean;
  isMuting?: boolean;
  isArchived?: boolean;
  isSensitive?: boolean;
  allowRenoteToExternal?: boolean;
  usersCount: number;
  notesCount: number;
  pinnedNotes?: Note[];
  pinnedNoteIds?: string[];
}
export interface UserList extends Named {
  userIds: string[];
  isPublic: boolean;
  isLiked?: boolean;
  likedCount?: number;
}
export interface Membership {
  id: string;
  userId: string;
  user: User;
  withReplies: boolean;
}
export interface Clip extends Named {
  userId: string;
  user: User;
  description?: string | null;
  isPublic: boolean;
  isFavorited?: boolean;
  notesCount?: number;
  favoritedCount?: number;
  lastClippedAt?: string | null;
}
export interface AntennaSettings {
  name: string;
  src: "home" | "all" | "users" | "list" | "users_blacklist";
  userListId: string | null;
  keywords: string[][];
  excludeKeywords: string[][];
  users: string[];
  caseSensitive: boolean;
  localOnly: boolean;
  withReplies: boolean;
  withFile: boolean;
  excludeBots: boolean;
  excludeNotesInSensitiveChannel: boolean;
}
export interface Antenna extends AntennaSettings { id: string; isActive?: boolean; hasUnreadNote?: boolean }
export interface Announcement {
  id: string;
  title: string;
  text: string;
  createdAt: string;
  updatedAt?: string | null;
  imageUrl?: string | null;
  icon: "info" | "warning" | "error" | "success";
  forYou?: boolean;
  needConfirmationToRead?: boolean;
  silence?: boolean;
  isRead?: boolean;
}
export interface Favorite { id: string; noteId: string; note: Note }
export interface FollowRequest { id: string; follower: User; followee: User }
export type ChannelTab = "featured" | "owned" | "following" | "favorites" | "search";
export type ChannelDraft = Pick<Channel, "name" | "description" | "bannerId" | "color" | "isSensitive" | "allowRenoteToExternal" | "pinnedNoteIds">;
export type ClipDraft = Pick<Clip, "name" | "description" | "isPublic">;

// These endpoints have no cursors. Keep the server order and release the
// complete response after each request instead of retaining an unbounded list.
function localPage<T extends { id: string }>(items: T[], page: Page) {
  const cursor = page.sinceId ?? page.untilId;
  const limit = page.limit ?? 20;
  if (cursor === undefined) return items.slice(0, limit);
  const i = items.findIndex(item => item.id === cursor);
  if (i < 0) return [];
  return page.sinceId ? items.slice(Math.max(0, i - limit), i) : items.slice(i + 1, i + 1 + limit);
}

export function createCollections(call: <T>(endpoint: string, body?: object) => Promise<T>) {
  const all = async <T extends { id: string }>(endpoint: string, page: Page) => localPage(await call<T[]>(endpoint), page);
  // QueryService returns the nearest newer items first on sinceId-only reads.
  // Timeline services can already return newest first. Normalize both cases.
  const get = async <T extends { id: string }>(endpoint: string, page: Page, params?: object) => {
    const items = await call<T[]>(endpoint, { ...page, ...params });
    if (page.sinceId && items.length > 1 && items[0].id < items[items.length - 1].id) return items.slice().reverse();
    return items;
  };
  return {
    channels(tab: ChannelTab, page: Page = {}, query = "", nameOnly = false) {
      if (tab === "featured") return all<Channel>("channels/featured", page);
      if (tab === "favorites") return all<Channel>("channels/my-favorites", page);
      if (tab === "search") return get<Channel>("channels/search", page, { query, type: nameOnly ? "nameOnly" : "nameAndDescription" });
      return get<Channel>(tab === "owned" ? "channels/owned" : "channels/followed", page);
    },
    channel: (channelId: string) => call<Channel>("channels/show", { channelId }),
    note: (noteId: string) => call<Note>("notes/show", { noteId }),
    archiveChannel: (channelId: string) => call<Channel>("channels/update", { channelId, isArchived: true }),
    channelNotes: (channelId: string, page: Page) => get<Note>("channels/timeline", page, { channelId }),
    channelHighlights: (channelId: string, page: Page) => get<Note>("notes/featured", page, { channelId }),
    searchChannelNotes: (channelId: string, query: string, page: Page) => get<Note>("notes/search", page, { channelId, query }),
    saveChannel: (draft: ChannelDraft, channelId?: string) => channelId
      ? call<Channel>("channels/update", { channelId, ...draft }) : call<Channel>("channels/create", draft),
    followChannel: (channelId: string, on: boolean) => call<void>(on ? "channels/follow" : "channels/unfollow", { channelId }),
    favoriteChannel: (channelId: string, on: boolean) => call<void>(on ? "channels/favorite" : "channels/unfavorite", { channelId }),
    muteChannel: (channelId: string, on: boolean, expiresAt: number | null = null) => on
      ? call<void>("channels/mute/create", { channelId, expiresAt }) : call<void>("channels/mute/delete", { channelId }),

    lists: (page: Page = {}) => all<UserList>("users/lists/list", page),
    list: (listId: string) => call<UserList>("users/lists/show", { listId }),
    publicList: (listId: string) => call<UserList>("users/lists/show", { listId, forPublic: true }),
    likeList: (listId: string, on: boolean) => call<void>(on ? "users/lists/favorite" : "users/lists/unfavorite", { listId }),
    importList: (listId: string, name: string) => call("users/lists/create-from-public", { listId, name }),
    deleteList: (listId: string) => call<void>("users/lists/delete", { listId }),
    listNotes: (listId: string, page: Page) => get<Note>("notes/user-list-timeline", page, { listId }),
    createList: (name: string) => call<UserList>("users/lists/create", { name }),
    updateList: (listId: string, name: string, isPublic: boolean) => call<UserList>("users/lists/update", { listId, name, isPublic }),
    members: (listId: string, page: Page) => get<Membership>("users/lists/get-memberships", page, { listId }),
    setMember: (listId: string, userId: string, on: boolean) => call<void>(on ? "users/lists/push" : "users/lists/pull", { listId, userId }),
    memberReplies: (listId: string, userId: string, withReplies: boolean) =>
      call<void>("users/lists/update-membership", { listId, userId, withReplies }),

    antennas: (page: Page = {}) => all<Antenna>("antennas/list", page),
    antenna: (antennaId: string) => call<Antenna>("antennas/show", { antennaId }),
    deleteAntenna: (antennaId: string) => call<void>("antennas/delete", { antennaId }),
    removeAntennaNote: (antennaId: string, noteId: string) => call<void>("antennas/remove-note", { antennaId, noteId }),
    antennaNotes: (antennaId: string, page: Page) => get<Note>("antennas/notes", page, { antennaId }),
    saveAntenna: (draft: AntennaSettings, antennaId?: string) => antennaId
      ? call<Antenna>("antennas/update", { antennaId, ...draft }) : call<Antenna>("antennas/create", draft),

    clips: (favorites: boolean, page: Page = {}) => favorites
      ? all<Clip>("clips/my-favorites", page) : get<Clip>("clips/list", page),
    clip: (clipId: string) => call<Clip>("clips/show", { clipId }),
    deleteClip: (clipId: string) => call<void>("clips/delete", { clipId }),
    clipNotes: (clipId: string, page: Page, search?: string) =>
      get<Note>("clips/notes", page, { clipId, search: search || undefined }),
    saveClip: (draft: ClipDraft, clipId?: string) => clipId
      ? call<Clip>("clips/update", { clipId, ...draft }) : call<Clip>("clips/create", draft),
    favoriteClip: (clipId: string, on: boolean) => call<void>(on ? "clips/favorite" : "clips/unfavorite", { clipId }),
    setClipNote: (clipId: string, noteId: string, on: boolean) =>
      call<void>(on ? "clips/add-note" : "clips/remove-note", { clipId, noteId }),

    favorites: (page: Page) => get<Favorite>("i/favorites", page),
    noteState: (noteId: string) => call<{ isFavorited: boolean; isMutedThread: boolean }>("notes/state", { noteId }),
    setThreadMuted: (noteId: string, on: boolean) =>
      call<void>(on ? "notes/thread-muting/create" : "notes/thread-muting/delete", { noteId }),
    setFavorite: (noteId: string, on: boolean) => call<void>(on ? "notes/favorites/create" : "notes/favorites/delete", { noteId }),
    announcements: (isActive: boolean, page: Page) => get<Announcement>("announcements", page, { isActive }),
    announcement: (announcementId: string) => call<Announcement>("announcements/show", { announcementId }),
    readAnnouncement: (announcementId: string) => call<void>("i/read-announcement", { announcementId }),
    requests: (sent: boolean, page: Page) => get<FollowRequest>(sent ? "following/requests/sent" : "following/requests/list", page),
    respond: (action: "accept" | "reject" | "cancel", userId: string) =>
      call<void>("following/requests/" + action, { userId }),
  };
}

export type CollectionsApi = ReturnType<typeof createCollections>;
