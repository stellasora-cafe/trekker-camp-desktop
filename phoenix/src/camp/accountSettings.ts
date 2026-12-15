// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { CampError } from "./errors";
import type { DriveFile, User } from "./types";

export type Installed = NonNullable<User["avatarDecorations"]>[number];
export type Decoration = { id: string; name: string; category?: string | null; url: string; roleIdsThatCanBeUsedThisDecoration: string[] };
export type WordRule = string | string[];
export type Audience = "public" | "followers" | "private";
export type NoticeRule = { type: "all" | "following" | "follower" | "mutualFollow" | "followingOrFollower" | "never" }
  | { type: "list"; userListId: string };
export type Field = { name: string; value: string };
export type SettingsData = {
  id: string; name: string | null; description: string | null; followedMessage: string | null;
  location: string | null; birthday: string | null; lang: string | null; fields: Field[];
  avatarId: string | null; bannerId: string | null; avatarUrl: string; bannerUrl: string | null;
  avatarDecorations: Installed[]; decorationLimit: number; roleIds: string[];
  isBot: boolean; isCat: boolean; isLocked: boolean; autoAcceptFollowed: boolean; followApprovalLocalSeconds: number | null;
  followingVisibility: Audience; followersVisibility: Audience; publicReactions: boolean; hideOnlineStatus: boolean;
  isExplorable: boolean; noCrawle: boolean; preventAiLearning: boolean; requireSigninToViewContents: boolean;
  makeNotesFollowersOnlyBefore: number | null; makeNotesHiddenBefore: number | null;
  chatScope: "everyone" | "followers" | "following" | "mutual" | "none";
  alwaysMarkNsfw: boolean; autoSensitive: boolean; mutedWords: WordRule[]; hardMutedWords: WordRule[];
  notificationRecieveConfig: Record<string, NoticeRule>;
};
export type Changes = Partial<Omit<SettingsData, "id" | "avatarUrl" | "bannerUrl" | "decorationLimit" | "roleIds" | "avatarDecorations">> &
  { avatarDecorations?: Omit<Installed, "url">[] };
export type ClientSession = {
  id: string; kind: "web" | "desktop"; name: string; platform: string; createdAt: string;
  lastActiveAt: string; ip: string; isCurrent: boolean;
};
export type Application = {
  id: string; name: string | null; createdAt: string; lastUsedAt?: string | null;
  iconUrl: string | null; permission: string[]; description: string | null;
};
export type Relation = "mute" | "renote-mute" | "blocking" | "following";
export type Member = { id: string; user: User; createdAt: string; expiresAt?: string | null };
export type SortFile = "+size" | "-createdAt";
export type FileInfo = DriveFile & { createdAt: string; size: number };
export type Archive = "notes" | "favorites" | "clips" | "following" | "user-lists" | "mute" | "blocking" | "antennas";
export type Importable = Exclude<Archive, "notes" | "favorites" | "clips">;
export type AccountInfo = {
  id: string; createdAt: string; isDeleted: boolean; movedTo: string | null;
  policies: Record<string, string | number | boolean | null>;
  roles: { id: string; name: string; description?: string; iconUrl?: string | null; isModerator?: boolean; isAdministrator?: boolean }[];
};
export type HookEvent = "follow" | "followed" | "note" | "reply" | "renote" | "reaction" | "mention" | "unfollow";
export type HookDraft = { name: string; url: string; secret: string; on: HookEvent[] };
export type Hook = HookDraft & { id: string; userId: string; active: boolean };
type Raw = SettingsData & { policies?: { avatarDecorationLimit?: number }; roles?: { id: string }[] };

// MeDetailed includes private fields which have no place in settings state.
function project(me: Raw, id: string): SettingsData {
  if (!me || !id || me.id !== id) throw new CampError("BAD_RESPONSE");
  const { name, description, followedMessage, location, birthday, lang, avatarId, bannerId, avatarUrl, bannerUrl,
    isBot, isCat, isLocked, autoAcceptFollowed, followApprovalLocalSeconds, followingVisibility, followersVisibility,
    publicReactions, hideOnlineStatus, isExplorable, noCrawle, preventAiLearning, requireSigninToViewContents,
    makeNotesFollowersOnlyBefore, makeNotesHiddenBefore, chatScope, alwaysMarkNsfw, autoSensitive } = me;
  return { id, name, description, followedMessage, location, birthday, lang, avatarId, bannerId, avatarUrl, bannerUrl,
    isBot, isCat, isLocked, autoAcceptFollowed, followApprovalLocalSeconds, followingVisibility, followersVisibility,
    publicReactions, hideOnlineStatus, isExplorable, noCrawle, preventAiLearning, requireSigninToViewContents,
    makeNotesFollowersOnlyBefore, makeNotesHiddenBefore, chatScope, alwaysMarkNsfw, autoSensitive,
    fields: me.fields ?? [], avatarDecorations: me.avatarDecorations ?? [], roleIds: me.roles?.map(r => r.id) ?? [],
    decorationLimit: me.policies?.avatarDecorationLimit ?? 0, notificationRecieveConfig: me.notificationRecieveConfig ?? {},
    mutedWords: me.mutedWords ?? [], hardMutedWords: me.hardMutedWords ?? [] };
}

export function parseWordRules(value: string): WordRule[] {
  return value.split("\n").map(line => line.trim()).filter(Boolean).map((line, index) => {
    const match = line.match(/^\/(.+)\/(.*)$/);
    if (!match) return line.split(" ");
    try { new RegExp(match[1], match[2]); }
    catch { throw new Error("折叠关键词的第 " + (index + 1) + " 行的正则表达式有错误"); }
    return line;
  });
}

export function createAccountSettings(call: <T>(endpoint: string, body?: object) => Promise<T>) {
  return {
    read: async (id: string) => project(await call<Raw>("i"), id),
    update: async (id: string, patch: Changes) => project(await call<Raw>("i/update", patch), id),
    decorations: () => call<Decoration[]>("get-avatar-decorations"),
    lists: () => call<{ id: string; name: string }[]>("users/lists/list"),
    testNotification: () => call<void>("notifications/test-notification"),
    flush: () => call<void>("notifications/flush"),
    async members(kind: Relation, untilId?: string) {
      type Row = Omit<Member, "user"> & { mutee?: User; blockee?: User; followee?: User };
      const rows = await call<Row[]>(kind + "/list", {
        limit: 10, untilId, ...(kind === "following" ? { notification: true } : {}),
      });
      return rows.map(({ id, createdAt, expiresAt, mutee, blockee, followee }): Member => {
        const user = kind === "following" ? followee : kind === "blocking" ? blockee : mutee;
        if (!user?.id) throw new CampError("BAD_RESPONSE");
        return { id, createdAt, expiresAt, user };
      });
    },
    remove: (kind: Relation, userId: string) => kind === "following"
      ? call<void>("following/update", { userId, notify: "none" })
      : call<void>(kind + "/delete", { userId }),
    sessions: () => call<ClientSession[]>("i/client-sessions"),
    revokeSession: (sessionId: string) => call<void>("i/revoke-client-session", { sessionId }),
    applications: () => call<Application[]>("i/apps", { sort: "+lastUsedAt", limit: 100 }),
    revokeApp: (tokenId: string) => call<void>("i/revoke-token", { tokenId }),
    async accountInfo(id: string): Promise<AccountInfo> {
      const me = await call<AccountInfo>("i");
      if (!id || me?.id !== id) throw new CampError("BAD_RESPONSE");
      const { createdAt, isDeleted, movedTo } = me;
      const roles = (me.roles ?? []).map(({ id, name, description, iconUrl, isModerator, isAdministrator }) =>
        ({ id, name, description, iconUrl, isModerator, isAdministrator }));
      return { id, createdAt, isDeleted, movedTo, roles, policies: me.policies ?? {} };
    },
    readAllChat: () => call<void>("chat/read-all", {}),
    exportData: (kind: Archive, excludeMuting = false, excludeInactive = false) =>
      call<void>("i/export-" + kind, kind === "following" ? { excludeMuting, excludeInactive } : {}),
    importData: (kind: Importable, fileId: string, withReplies = false) =>
      call<void>("i/import-" + (kind === "mute" ? "muting" : kind), kind === "following" ? { fileId, withReplies } : { fileId }),
    async webhooks() {
      type Row = { id: string; name: string; url: string; active: boolean; latestSentAt: string | null; latestStatus: number | null };
      const hooks = await call<Row[]>("i/webhooks/list");
      return hooks.map(({ id, name, url, active, latestSentAt, latestStatus }) => ({
        id, name: name || url.split(/[?#]/)[0], active, latestSentAt, latestStatus,
      }));
    },
    async webhook(userId: string, webhookId: string): Promise<Hook> {
      const hook = await call<Hook>("i/webhooks/show", { webhookId });
      if (!userId || hook?.userId !== userId || hook.id !== webhookId || !Array.isArray(hook.on)) throw new CampError("BAD_RESPONSE");
      return { id: webhookId, userId, name: hook.name, url: hook.url, secret: hook.secret ?? "", active: hook.active, on: hook.on };
    },
    createWebhook: async (hook: HookDraft) => { await call("i/webhooks/create", hook); },
    updateWebhook: (webhookId: string, hook: HookDraft, active: boolean) =>
      call<void>("i/webhooks/update", { webhookId, ...hook, active }),
    deleteWebhook: (webhookId: string) => call<void>("i/webhooks/delete", { webhookId }),
    testWebhook: (webhookId: string, type: HookEvent, override: { secret: string; url: string }) =>
      call<void>("i/webhooks/test", { webhookId, type, override }),
    usage: () => call<{ capacity: number; usage: number }>("drive"),
    driveChart: (userId: string) => call<{ incSize: number[]; decSize: number[] }>("charts/user/drive", { userId, span: "day", limit: 35 }),
    files: (sort: SortFile, cursor?: string) => call<FileInfo[]>("drive/files", {
      sort, limit: 10, ...(sort === "-createdAt" ? { sinceId: cursor } : { untilId: cursor }),
    }),
    editFile: (fileId: string, patch: { isSensitive?: boolean; comment?: string | null; name?: string }) =>
      call<FileInfo>("drive/files/update", { fileId, ...patch }),
    deleteFile: (fileId: string) => call<void>("drive/files/delete", { fileId }),
  };
}

export type AccountSettingsApi = ReturnType<typeof createAccountSettings>;
