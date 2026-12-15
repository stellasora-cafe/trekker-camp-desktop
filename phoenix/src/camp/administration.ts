// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { CampError } from "./errors";
import { createAdminSettings } from "./admin-settings";
import { createAdminRoles } from "./admin-roles";
import { createAdminWebhooks } from "./admin-webhooks";
import { createAdminQueue } from "./admin-queue";
import type { Account, DriveFile, SiteStats, User } from "./types";

export type AdminUser = User & { createdAt: string; updatedAt?: string | null; isSuspended?: boolean; notesCount?: number };
export type ManagedRole = { id: string; name: string; isPublic?: boolean; target: "manual" | "conditional";
  description?: string; canEditMembersByModerator?: boolean; isAdministrator?: boolean; isModerator?: boolean;
  usersCount?: number; policies?: Record<string, { value: unknown; useDefault: boolean; priority: number }> };
export type Invite = { id: string; code: string; createdAt: string; expiresAt?: string | null; usedAt?: string | null;
  createdBy?: User | null; usedBy?: User | null; used: boolean };
export type ModAction = { id: string; createdAt: string; type: string; userId: string; user: AdminUser };
type AdFields = { url: string; imageUrl: string; memo: string; place: string; priority: string; ratio: number;
  dayOfWeek: number; isSensitive: boolean };
export type Advertisement = AdFields & { id: string; startsAt: string; expiresAt: string };
type AdRequest = AdFields & { startsAt: number; expiresAt: number };
type Assignment = { id: string; createdAt: string; expiresAt?: string | null; user: AdminUser };
export type UserDetails = {
  isModerator: boolean; isSuspended: boolean; lastActiveDate: string | null; moderationNote: string;
  roles: ManagedRole[]; policies: Record<string, unknown>; roleAssigns: { roleId: string; expiresAt: string | null }[];
};
export type UserCommand = "suspend-user" | "unsuspend-user" | "unset-user-avatar" | "unset-user-banner";
export type AdminFile = DriveFile & { createdAt: string; userId?: string; user?: User; md5?: string };
export type Report = {
  id: string; createdAt: string; resolved: boolean; resolvedAs?: "accept" | "reject" | null;
  targetUserId: string; targetUser: User; reporterId: string; reporter: User; comment: string;
  moderationNote?: string; assignee?: User; heartlink?: unknown;
};
export type Publication = {
  title: string; text: string; imageUrl: string | null; icon: "info" | "warning" | "error" | "success";
  display: "normal" | "banner" | "dialog"; forExistingUsers: boolean; silence: boolean; needConfirmationToRead: boolean;
};
export type Bulletin = Publication & { id: string; createdAt: string; autoArchiveAt?: string | null; reads: number; isActive: boolean };
export type EmojiFields = {
  name: string; aliases: string[]; category: string | null; license: string | null; isSensitive: boolean;
  localOnly: boolean; roleIdsThatCanBeUsedThisEmojiAsReaction: string[];
};
export type AdminEmoji = EmojiFields & { id: string; url: string };
export type DecorationFields = { name: string; url: string; description: string; category: string | null; roleIdsThatCanBeUsedThisDecoration: string[] };
export type Ornament = DecorationFields & { id: string };
export type BulkAction = "set-category" | "set-license" | "add-aliases" | "remove-aliases" | "set-aliases" | "delete";

export function canAdminister(user: Account | null | undefined, path: string) {
  if (!user) return false;
  const admin = user.isAdmin === true;
  const moderator = admin || user.isModerator === true;
  const emojis = admin || user.policies?.canManageCustomEmojis === true;
  const decorations = admin || user.policies?.canManageAvatarDecorations === true;
  if (path === "/custom-emojis-manager") return emojis;
  if (path === "/avatar-decorations") return decorations;
  if (path === "/admin/emojis" || path === "/admin/emojis2") return moderator && emojis;
  if (path === "/admin/avatar-decorations") return moderator && decorations;
  if (/^\/admin\/(?:modlog|database|settings|branding|moderation|verification-settings|email-settings|object-storage|security|external-services|performance|roles\/(?:new|[\w-]+\/edit))$/.test(path)) return admin;
  return moderator && (path === "/admin" || path.startsWith("/admin/"));
}

function person(row: AdminUser): AdminUser {
  const { id, username, host, name, avatarUrl, avatarDecorations, onlineStatus, isBot, isCat, createdAt, updatedAt, isSuspended, notesCount } = row;
  return { id, username, host, name, avatarUrl, avatarDecorations, onlineStatus, isBot, isCat, createdAt, updatedAt, isSuspended, notesCount };
}

export function createAdministration(call: <T>(endpoint: string, body?: object) => Promise<T>) {
  const users = async (body: object) => (await call<AdminUser[]>("admin/show-users", body)).map(person);
  return {
    settings: createAdminSettings(call),
    webhooks: createAdminWebhooks(call),
    roleEditor: createAdminRoles(call),
    queue: createAdminQueue(call),
    stats: () => call<SiteStats & { instances?: number }>("stats", {}),
    online: async () => (await call<{ count: number }>("get-online-users-count", {})).count,
    async previous(source: "users" | "notes") {
      const result = await call<{ local: { total: number[] } }>("charts/" + source, { limit: 2, span: "day" });
      return result.local.total[1];
    },
    active: () => call<{ read: number[]; write: number[] }>("charts/active-users", { limit: 7, span: "day" }),
    async userActivity(userId: string) {
      const result = await call<{ inc: number[] }>("charts/user/notes", { userId, limit: 17, span: "day" });
      return result.inc.slice(1, 17).reverse();
    },
    async tables() {
      const info = await call<Record<string, { count: number; size: number }>>("admin/get-table-stats");
      return Object.entries(info).sort((a, b) => b[1].size - a[1].size);
    },
    ads: (publishing: boolean | null, untilId?: string) =>
      call<Advertisement[]>("admin/ad/list", { publishing, limit: 10, untilId }),
    createAd: (fields: AdRequest) => call<Advertisement>("admin/ad/create", fields),
    updateAd: (id: string, fields: AdRequest) => call<void>("admin/ad/update", { id, ...fields }),
    deleteAd: (id: string) => call<void>("admin/ad/delete", { id }),
    invite: (options?: { count: number; expiresAt: string | null }) => call<Invite[]>("admin/invite/create", options),
    invites: (type: string, sort: string, offset: number) => call<Invite[]>("admin/invite/list", { type, sort, limit: 10, offset }),
    deleteInvite: (inviteId: string) => call<void>("invite/delete", { inviteId }),
    async lookupFile(query: string) {
      const info = await call<{ id: string }>("admin/drive/show-file", /^https?:\/\//.test(query) ? { url: query } : { fileId: query });
      if (!info?.id) throw new CampError("BAD_RESPONSE");
      return info.id;
    },
    async lookupUser(query: string) {
      const username = query.replace(/^@/, "");
      const row = await call<User>("users/show", { username }).catch(error => {
        if (query.startsWith("@") || !(error instanceof CampError) || error.code !== "NO_SUCH_USER") throw error;
        return call<User>("users/show", { userId: query });
      });
      if (!row?.id) throw new CampError("BAD_RESPONSE");
      return row.id;
    },
    async logs(type: string, userId: string, search: string, untilId?: string) {
      const rows = await call<ModAction[]>("admin/show-moderation-logs", {
        type: type || null, userId: userId || null, search: search || null, untilId, limit: 20,
      });
      // The structured info payload can contain invitation codes and account changes.
      return rows.map(({ id, createdAt, type, userId, user }) => ({ id, createdAt, type, userId, user: person(user) }));
    },
    moderators: () => users({ sort: "+lastActiveDate", state: "adminOrModerator", limit: 30 }),
    recent: () => users({ sort: "+createdAt", origin: "local", limit: 5 }),
    users: (sort: string, state: string, username: string, offset = 0) =>
      users({ sort, state, origin: "local", username, hostname: null, offset, limit: 10 }),
    async user(userId: string) {
      const [user, info] = await Promise.all([call<AdminUser>("users/show", { userId }), call<UserDetails>("admin/show-user", { userId })]);
      if (!userId || user?.id !== userId || !info) throw new CampError("BAD_RESPONSE");
      // A full response also contains contact details and the user's sign-in history.
      const { isModerator, isSuspended, lastActiveDate, moderationNote, roles, policies, roleAssigns } = info;
      return { user: person(user), isModerator, isSuspended, lastActiveDate, moderationNote: moderationNote ?? "",
        roles: roles ?? [], policies: policies ?? {}, roleAssigns: roleAssigns ?? [] };
    },
    userNote: (userId: string, text: string) => call<void>("admin/update-user-note", { userId, text }),
    manage: (userId: string, action: UserCommand) => call<void>("admin/" + action, { userId }),
    roles: () => call<ManagedRole[]>("admin/roles/list"),
    async role(roleId: string) {
      const role = await call<ManagedRole>("admin/roles/show", { roleId });
      if (role?.id !== roleId) throw new CampError("BAD_RESPONSE");
      return role;
    },
    async members(roleId: string, untilId?: string) {
      const rows = await call<Assignment[]>("admin/roles/users", { roleId, limit: 20, untilId });
      return rows.map(({ id, createdAt, expiresAt, user }) => ({ id, createdAt, expiresAt, user: person(user) }));
    },
    deleteRole: (roleId: string) => call<void>("admin/roles/delete", { roleId }),
    assign: (userId: string, roleId: string, expiresAt: number | null) =>
      call<void>("admin/roles/assign", { userId, roleId, expiresAt }),
    unassign: (userId: string, roleId: string) => call<void>("admin/roles/unassign", { userId, roleId }),
    files: (type: string, userId: string, untilId?: string) => call<AdminFile[]>("admin/drive/files",
      { type: type || null, userId: userId || null, origin: "local", hostname: null, limit: 10, untilId }),
    async file(fileId: string): Promise<AdminFile> {
      const [file, info] = await Promise.all([call<AdminFile>("drive/files/show", { fileId }),
        call<AdminFile>("admin/drive/show-file", { fileId })]);
      if (!fileId || file?.id !== fileId || info?.id !== fileId) throw new CampError("BAD_RESPONSE");
      // Keep server access keys, request headers and IPs out of page state.
      const { userId, md5, createdAt } = info;
      return { ...file, userId, md5, createdAt };
    },
    sensitive: (fileId: string, isSensitive: boolean) => call<DriveFile>("drive/files/update", { fileId, isSensitive }),
    deleteFile: (fileId: string) => call<void>("drive/files/delete", { fileId }),
    reports: (state: string, reporterOrigin: string, targetUserOrigin: string, heartlinkOnly: boolean, untilId?: string) =>
      call<Report[]>("admin/abuse-user-reports", { state, reporterOrigin, targetUserOrigin, ...(heartlinkOnly ? { heartlinkOnly } : {}), limit: 10, untilId }),
    unresolved: async () => (await call<Report[]>("admin/abuse-user-reports", { state: "unresolved", limit: 1 })).length > 0,
    reportNote: (reportId: string, moderationNote: string) =>
      call<void>("admin/update-abuse-user-report", { reportId, moderationNote }),
    resolve(report: Report, resolvedAs: "accept" | "reject" | null) {
      if (report.heartlink || report.resolved) return Promise.reject(new CampError("ACCESS_DENIED"));
      return call<void>("admin/resolve-abuse-user-report", { reportId: report.id, resolvedAs });
    },
    announcements: (status: string, untilId?: string) =>
      call<Bulletin[]>("admin/announcements/list", { status, limit: 10, untilId }),
    createAnnouncement: (data: Publication & { autoArchiveAt: number | null }) =>
      call<Bulletin>("admin/announcements/create", { ...data, userId: null }),
    updateAnnouncement: (id: string, data: Publication & { isActive: boolean; autoArchiveAt: number | null }) =>
      call<void>("admin/announcements/update", { id, ...data }),
    deleteAnnouncement: (id: string) => call<void>("admin/announcements/delete", { id }),
    emojis: (query: string, untilId?: string) => call<AdminEmoji[]>("admin/emoji/list", { query: query || null, limit: 30, untilId }),
    async emojisV2(name: string, page: number, category: string, aliases: string, license: string, sort: string) {
      type Item = Omit<EmojiFields, "roleIdsThatCanBeUsedThisEmojiAsReaction"> & {
        id: string; publicUrl: string; originalUrl: string; roleIdsThatCanBeUsedThisEmojiAsReaction: { id: string }[];
      };
      const data = await call<{ emojis: Item[]; allPages: number }>("v2/admin/emoji/list", {
        query: { name: name || undefined, category: category || undefined, aliases: aliases || undefined,
          license: license || undefined, hostType: "local" }, limit: 100, page, sortKeys: sort ? [sort] : [],
      });
      return { allPages: data.allPages, rows: data.emojis.map(({ publicUrl, originalUrl, roleIdsThatCanBeUsedThisEmojiAsReaction, ...item }): AdminEmoji =>
        ({ ...item, url: publicUrl || originalUrl, roleIdsThatCanBeUsedThisEmojiAsReaction: roleIdsThatCanBeUsedThisEmojiAsReaction.map(r => r.id) })) };
    },
    addEmoji: (fields: EmojiFields, fileId: string) => call<AdminEmoji>("admin/emoji/add", { ...fields, fileId }),
    updateEmoji: (id: string, fields: EmojiFields, fileId?: string) => call<void>("admin/emoji/update", { id, ...fields, fileId }),
    deleteEmoji: (id: string) => call<void>("admin/emoji/delete", { id }),
    bulk(action: BulkAction, ids: string[], value: string) {
      const body = action === "delete" ? { ids } : action === "set-category" ? { ids, category: value } :
        action === "set-license" ? { ids, license: value } : { ids, aliases: value.split(" ") };
      return call<void>("admin/emoji/" + action + "-bulk", body);
    },
    decorations: () => call<Ornament[]>("admin/avatar-decorations/list"),
    createDecoration: (fields: DecorationFields) => call<Ornament>("admin/avatar-decorations/create", fields),
    updateDecoration: (id: string, fields: DecorationFields) => call<void>("admin/avatar-decorations/update", { id, ...fields }),
    deleteDecoration: (id: string) => call<void>("admin/avatar-decorations/delete", { id }),
  };
}
export type AdministrationApi = ReturnType<typeof createAdministration>;
