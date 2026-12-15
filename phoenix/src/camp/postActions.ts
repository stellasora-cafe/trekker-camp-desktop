// SPDX-License-Identifier: Apache-2.0

import type { CreateNote, DriveFile, Note, Page, User } from "./types";
import type { Clip } from "./collections";

export type NoteReaction = { id: string; user: User; type: string; createdAt: string };

export type DraftInput = Omit<CreateNote, "poll"> & {
  hashtag: string;
  poll: CreateNote["poll"] | null;
  scheduledAt: number | null;
  isActuallyScheduled: boolean;
};

export type ServerDraft = Omit<DraftInput, "poll"> & {
  id: string;
  createdAt: string;
  files?: DriveFile[];
  reply?: Note | null;
  renote?: Note | null;
  channel?: { id: string; name: string } | null;
  poll?: { choices: string[]; multiple: boolean; expiresAt?: string | null; expiredAfter?: number | null } | null;
};

export function createPostActions(call: <T>(endpoint: string, body?: object) => Promise<T>) {
  async function page<T extends { id: string }>(endpoint: string, args: object, cursor: Page) {
    const rows = await call<T[]>(endpoint, { ...args, limit: 10, ...cursor });
    return cursor.sinceId && rows.length > 1 && rows[0].id < rows[rows.length - 1].id ? rows.slice().reverse() : rows;
  }
  return {
    conversation: (noteId: string, offset = 0) =>
      call<Note[]>("notes/conversation", { noteId, limit: 10, offset }).then(notes => notes.slice().reverse()),
    children: (noteId: string, untilId?: string) => call<Note[]>("notes/children", { noteId, limit: 100, untilId }),
    renotes: (noteId: string, cursor: Page) => page<Note>("notes/renotes", { noteId }, cursor),
    reactions: (noteId: string, type: string, cursor: Page) => page<NoteReaction>("notes/reactions", { noteId, type }, cursor),
    adjacent: (source: "user" | "channel", id: string, cursor: Page) => source === "user"
      ? page<Note>("users/notes", { userId: id }, cursor) : page<Note>("channels/timeline", { channelId: id }, cursor),
    clips: (noteId: string) => call<Clip[]>("notes/clips", { noteId }),
    usersById: (userIds: string[]) => call<User[]>("users/show", { userIds }),
    remove: (noteId: string) => call<void>("notes/delete", { noteId }),
    pin: (noteId: string, on: boolean) => call<void>(on ? "i/pin" : "i/unpin", { noteId }),
    channelPins: (channelId: string) =>
      call<{ pinnedNoteIds: string[] }>("channels/show", { channelId }).then(channel => channel.pinnedNoteIds),
    setChannelPins: (channelId: string, pinnedNoteIds: string[]) =>
      call<void>("channels/update", { channelId, pinnedNoteIds }),
    count: () => call<number>("notes/drafts/count"),
    drafts: (scheduled: boolean, page: Page) => call<ServerDraft[]>("notes/drafts/list", { ...page, scheduled }),
    save: (body: DraftInput, draftId?: string) => draftId
      ? call<{ updatedDraft: ServerDraft }>("notes/drafts/update", { draftId, ...body }).then(result => result.updatedDraft)
      : call<{ createdDraft: ServerDraft }>("notes/drafts/create", body).then(result => result.createdDraft),
    unschedule: (draftId: string) =>
      call("notes/drafts/update", { draftId, isActuallyScheduled: false, scheduledAt: null }),
    removeDraft: (draftId: string) => call<void>("notes/drafts/delete", { draftId }),
  };
}

export type PostActionsApi = ReturnType<typeof createPostActions>;
