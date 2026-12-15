// SPDX-License-Identifier: Apache-2.0

import { CampError } from "./errors";
import type { DriveFile, Note, User } from "./types";

export type Folder = { id: string; name: string };
type NestedFolder = Folder & { parent?: NestedFolder | null };
export type DriveInfo = DriveFile & { folderId?: string | null; folder?: NestedFolder; userId?: string; createdAt: string };
export function folderPath(directory?: NestedFolder | null) {
  const path: Folder[] = [];
  for (let folder = directory; folder; folder = folder.parent) {
    if (!valid(folder.id) || path.some(f => f.id === folder.id)) throw new CampError("BAD_RESPONSE");
    path.push({ id: folder.id, name: folder.name });
  }
  return path.reverse();
}
export const maxSelected = 100;
export function validDriveName(name: string, file: boolean) {
  return !!name.trim() && name.length <= 200 && (!file || (!/[\\/]/.test(name) && !name.includes("..")));
}
// room-at-rest.ts stores a prefix and unpadded base64url of IV, tag and text.
// Check the exact UTF-8 budget without replicating server cryptography.
export const roomBytes = Math.floor((4096 - "hl-srv-v1:".length) * 3 / 4) - 12 - 16;
export function fitsRoom(text: string) {
  return text.length <= roomBytes && new TextEncoder().encode(text).length <= roomBytes;
}
export type Target = { kind: "room" | "user"; id: string };
export type HistoryKind = "room" | "user" | "requests";
export type Message = {
  id: string; createdAt: string; sender?: User; mine: boolean;
  locked: boolean; deleted: boolean; text: string; file?: DriveFile;
  reactions: { user: User; reaction: string }[];
};
export type Conversation = {
  target: Target; title: string; peer?: User; message: Message; unread: boolean;
};

export type Room = {
  id: string; name: string; description?: string; ownerId?: string; owner?: User;
  protocolVersion?: number; isMuted?: boolean; invitationExists?: boolean;
};
export type RoomContact = { id: string; user: User };
export type RoomList = "joining" | "owned" | "invitations";
export type Attachment = { file: File } | { drive: DriveFile };
type Envelope = {
  id: string; createdAt: string; fromUserId: string; fromUser?: User;
  toUserId?: string | null; toUser?: User; toRoomId?: string | null; toRoom?: Room;
  encryptionVersion?: number; deletedAt?: string | null; text?: string | null;
  itemType?: string; kind?: string; wire?: string | null;
  file?: DriveFile | null; isRead?: boolean;
  reactions?: Message["reactions"];
};
type Call = <T>(endpoint: string, body?: object) => Promise<T>;

// A cursor always names the last *displayed* row. One extra row distinguishes
// a full final page from one with an older page and avoids an empty next click.
function page<T>(rows: T[], limit: number, id: (row: T) => string) {
  if (!Array.isArray(rows)) throw new CampError("BAD_RESPONSE");
  return { rows: rows.slice(0, limit), next: rows.length > limit ? id(rows[limit - 1]) : undefined };
}
const key = (item: { id: string }) => item.id;
const title = (room: Room) => room.protocolVersion === 0 ? room.name || "群聊" : "加密群聊";
const valid = (id?: string | null): id is string => !!id && /^[a-zA-Z0-9_-]{1,128}$/.test(id);

function summary(room: Room): Room {
  if (!valid(room?.id)) throw new CampError("BAD_RESPONSE");
  if (room.protocolVersion !== 0) return { id: room.id, name: "加密群聊", protocolVersion: room.protocolVersion };
  const { id, name, description, ownerId, owner, isMuted, invitationExists } = room;
  return { id, name, description, ownerId, owner, isMuted, invitationExists, protocolVersion: 0 };
}

function project(row: Envelope, me: string, target: Target): Message {
  const mine = row.fromUserId === me;
  const matches = target.kind === "room" ? row.toRoomId === target.id && !row.toUserId
    : !row.toRoomId && (mine ? row.toUserId === target.id : row.fromUserId === target.id && row.toUserId === me);
  if (!matches || !valid(row.id) || !valid(row.fromUserId)) throw new CampError("BAD_RESPONSE");
  const locked = row.encryptionVersion !== 0;
  const deleted = !!row.deletedAt;
  // Keep only the renderable projection. Heartlink envelopes, signatures and
  // room metadata must not reach previews, labels or local draft storage.
  return {
    id: row.id, createdAt: row.createdAt, mine, locked, deleted,
    sender: row.fromUser?.id === row.fromUserId ? row.fromUser : undefined,
    text: !locked && !deleted && typeof row.text === "string" ? row.text : "",
    file: !locked && !deleted ? row.file ?? undefined : undefined,
    reactions: !locked && !deleted && target.kind === "room" ? (row.reactions ?? []).filter(r => !!r.user?.id && !!r.reaction) : [],
  };
}

export function createRooms(call: Call) {
  async function show(id: string) {
    const room = await call<Room>("chat/rooms/show", { roomId: id });
    if (room?.id !== id) throw new CampError("BAD_RESPONSE");
    return summary(room);
  }
  async function plain(id: string, active: () => boolean) {
    if (!active()) throw new CampError("CANCELLED");
    const room = await show(id);
    if (!active()) throw new CampError("CANCELLED");
    if (room.protocolVersion !== 0) throw new CampError("UPGRADE_REQUIRED");
    return room;
  }
  async function upload(folderId: string | null, file: File) {
    const form = new FormData();
    if (folderId) form.append("folderId", folderId);
    form.append("file", file, file.name);
    const result = await call<DriveFile & { folderId?: string | null }>("drive/files/create", form);
    if (!result?.id) throw new CampError("BAD_RESPONSE");
    return result;
  }
  return {
    upload,
    async folder(folderId: string) {
      const folder = await call<NestedFolder>("drive/folders/show", { folderId });
      if (folder?.id !== folderId) throw new CampError("BAD_RESPONSE");
      return folderPath(folder);
    },
    deleteFolder: (folderId: string) => call<void>("drive/folders/delete", { folderId }),
    async file(fileId: string, me: string) {
      const result = await call<DriveInfo>("drive/files/show", { fileId });
      if (result?.id !== fileId || (result.userId && result.userId !== me)) throw new CampError("NO_SUCH_FILE");
      return result;
    },
    async notes(fileId: string, untilId?: string) {
      return page(await call<Note[]>("drive/files/attached-notes", { fileId, limit: 11, untilId }), 10, key);
    },
    editFile: (fileId: string, change: { folderId?: string | null; comment?: string | null; isSensitive?: boolean }) =>
      call<DriveInfo>("drive/files/update", { fileId, ...change }),
    deleteFile: (fileId: string) => call<void>("drive/files/delete", { fileId }),
    async files(folderId: string | null, untilId?: string) {
      return page(await call<DriveFile[]>("drive/files", { folderId, limit: 31, untilId }), 30, key);
    },
    async folders(folderId: string | null, untilId?: string) {
      return page(await call<Folder[]>("drive/folders", { folderId, limit: 31, untilId }), 30, key);
    },
    async createFolder(parentId: string | null, name: string) {
      if (!validDriveName(name, false)) throw new CampError("INVALID_FILE_NAME");
      const folder = await call<Folder>("drive/folders/create", { parentId, name: name.trim() });
      if (!folder?.id || !folder.name) throw new CampError("BAD_RESPONSE");
      return folder;
    },
    async rename(kind: "file" | "folder", id: string, name: string) {
      if (!validDriveName(name, kind === "file")) throw new CampError("INVALID_FILE_NAME");
      const item = await call<Folder>("drive/" + kind + "s/update", { [kind + "Id"]: id, name: name.trim() });
      if (item?.id !== id || !item.name) throw new CampError("BAD_RESPONSE");
      return item;
    },
    async moveFolder(folderId: string, parentId: string | null) {
      if (folderId === parentId) throw new CampError("RECURSIVE_NESTING");
      const folder = await call<Folder>("drive/folders/update", { folderId, parentId });
      if (folder?.id !== folderId) throw new CampError("BAD_RESPONSE");
    },
    async moveFiles(fileIds: string[], folderId: string | null) {
      if (!fileIds.length || fileIds.length > maxSelected || new Set(fileIds).size !== fileIds.length) {
        throw new CampError("CANCELLED");
      }
      await call<void>("drive/files/move-bulk", { fileIds, folderId });
    },
    async rooms(type: RoomList) {
      if (type === "owned") return (await call<Room[]>("chat/rooms/owned")).map(summary);
      const rows = type === "joining" ? await call<{ room: Room }[]>("chat/rooms/joining")
        : await call<{ room: Room }[]>("chat/rooms/invitations/inbox", { limit: 100 });
      return rows.map(row => summary(row.room));
    },
    async createRoom(name: string) {
      if (!name.trim() || name.length > 256) throw new CampError("CANCELLED");
      return summary(await call<Room>("chat/rooms/create", { name, description: "" }));
    },
    async members(roomId: string, owner: boolean) {
      const get = async (action: string) => (await call<RoomContact[]>("chat/rooms/" + action, { roomId, limit: 50 }))
        .map(({ id, user }) => ({ id, user }));
      const [members, invitations] = await Promise.all([get("members"), owner ? get("invitations/outbox") : []]);
      return { members, invitations };
    },
    async manage(roomId: string, action: "join" | "ignore" | "leave" | "delete" | "invite" | "mute" | "update",
      active: () => boolean, values: { userId?: string; mute?: boolean; name?: string; description?: string } = {}) {
      const room = await plain(roomId, active);
      if (action === "join" && !room.invitationExists) throw new CampError("CANCELLED");
      if (action === "invite" && !valid(values.userId)) throw new CampError("CANCELLED");
      const endpoint = action === "invite" ? "invitations/create" : action === "ignore" ? "invitations/ignore" : action;
      await call("chat/rooms/" + endpoint, { roomId, ...values });
    },
    async message(me: string, messageId: string) {
      const record = await call<Envelope>("chat/messages/show", { messageId });
      if (record?.id !== messageId) throw new CampError("BAD_RESPONSE");
      const id = record.toRoomId || (record.fromUserId === me ? record.toUserId : record.fromUserId);
      if (!valid(id)) throw new CampError("BAD_RESPONSE");
      const target: Target = { id, kind: record.toRoomId ? "room" : "user" };
      return { target, message: project(record, me, target) };
    },
    async search(me: string, roomId: string, query: string, active: () => boolean) {
      await plain(roomId, active);
      const rows = await call<Envelope[]>("chat/messages/search", { roomId, query, limit: 30 });
      return rows.map(r => project(r, me, { kind: "room", id: roomId }));
    },
    async react(roomId: string, message: Message, reaction: string, mine: boolean, active: () => boolean) {
      if (message.locked || message.deleted || !reaction) throw new CampError("CANCELLED");
      await plain(roomId, active);
      await call(mine ? "chat/messages/unreact" : "chat/messages/react", { messageId: message.id, reaction });
    },
    async removeMessage(message: Message) {
      if (!message.mine || message.locked || message.deleted) throw new CampError("CANCELLED");
      await call("chat/messages/delete", { messageId: message.id });
    },
    async history(me: string, kind: HistoryKind, untilId?: string) {
      // roomHistory has no cursor and runs one query per returned room.
      // Keep the Web limit. Only DMs and requests support untilId.
      const room = kind === "room";
      const size = kind === "requests" ? 20 : 10;
      const raw = await call<Envelope[]>("chat/history", room
        ? { room: true, limit: size }
        : { room: false, requests: kind === "requests", limit: size + 1, untilId });
      const result = page(raw, size, key);
      const rows = result.rows.map((row): Conversation => {
        const peer = row.fromUserId === me ? row.toUser : row.fromUser;
        const id = room ? row.toRoomId : row.fromUserId === me ? row.toUserId : row.fromUserId;
        if (!valid(id) || (room ? row.toRoom?.id !== id : peer?.id !== id)) throw new CampError("BAD_RESPONSE");
        const target: Target = { kind: room ? "room" : "user", id };
        return {
          target, title: room ? title(row.toRoom!) : peer!.name || peer!.username,
          peer: room ? undefined : peer, message: project(row, me, target), unread: row.isRead === false,
        };
      });
      return { rows, next: room ? undefined : result.next };
    },
    async thread(me: string, target: Target, untilId?: string) {
      const { kind, id } = target;
      const [info, response] = await Promise.all([
        kind === "room" ? show(id) : call<User>("users/show", { userId: id }),
        call<Envelope[]>("chat/messages/" + kind + "-timeline", {
          [kind + "Id"]: id, limit: 21, untilId,
        }),
      ]);
      if (info?.id !== id) throw new CampError("BAD_RESPONSE");
      const result = page(response, 20, key);
      // As in the Web timeline, controls and tombstones are not messages.
      // Compute the cursor on the raw page so entirely hidden pages advance.
      const rows = result.rows.filter(row => row.encryptionVersion !== 1 ||
        (row.itemType !== "control" && row.itemType !== "tombstone" && !row.deletedAt &&
         row.wire !== null && (!row.kind || row.kind === "message")))
        .map(row => project(row, me, target)).reverse();
      const peer = kind === "user" ? info as User : undefined;
      return {
        rows, next: result.next, peer, title: peer ? peer.name || peer.username : title(info as Room),
        room: kind === "room" ? info as Room : undefined,
        writable: kind === "room" && (info as Room).protocolVersion === 0 &&
          !(info as Room).invitationExists && response.every(row => row.encryptionVersion === 0),
      };
    },
    async send(me: string, target: Target, text: string, active: () => boolean, attachment?: Attachment, uploaded?: (file: DriveFile) => void) {
      if (target.kind !== "room" || (!text.trim() && !attachment) || !fitsRoom(text) || !active()) throw new CampError("CANCELLED");
      // The room may have been upgraded, or the desktop account switched,
      // since the timeline opened. Never post a fallback to an encrypted path.
      const room = await show(target.id);
      if (!active()) throw new CampError("CANCELLED");
      if (room.protocolVersion !== 0 || room.invitationExists) return null;
      let fileId: string | undefined;
      if (attachment && "file" in attachment) {
        const file = await upload(null, attachment.file);
        if (!active()) throw new CampError("CANCELLED");
        uploaded?.(file);
        fileId = file.id;
        const latest = await show(target.id);
        if (!active()) throw new CampError("CANCELLED");
        if (latest.protocolVersion !== 0 || latest.invitationExists) return null;
      } else fileId = attachment?.drive.id;
      if (attachment && !valid(fileId)) throw new CampError("BAD_RESPONSE");
      const response = await call<Envelope>("chat/messages/create-to-room", { toRoomId: target.id, text: text || undefined, fileId });
      const sent = project(response, me, target);
      if (!sent.mine || sent.locked || sent.deleted) throw new CampError("BAD_RESPONSE");
      return sent;
    },
  };
}
