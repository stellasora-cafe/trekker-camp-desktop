// SPDX-License-Identifier: Apache-2.0

import { CampError } from "./errors";
import { accountView, checkedNote } from "./model";
import type { Account, DriveFile, Note, Trend } from "./types";

type ListVisibility = "public" | "followers" | "private";

export interface Profile extends Account {
  canChat?: boolean;
  isMuted?: boolean;
  isRenoteMuted?: boolean;
  withReplies?: boolean;
  notify?: "normal" | "none";
  memo?: string | null;
  publicReactions?: boolean;
  isFollowing?: boolean;
  isFollowed?: boolean;
  isBlocking?: boolean;
  isBlocked?: boolean;
  isSuspended?: boolean;
  hasPendingFollowRequestFromYou?: boolean;
  followersVisibility?: ListVisibility;
  followingVisibility?: ListVisibility;
  createdAt?: string;
  birthday?: string | null;
  location?: string | null;
  fields?: { name: string; value: string }[];
  verifiedLinks?: string[];
  pinnedNotes?: Note[];
}

export type ProfileTab = "featured" | "notes" | "all" | "files" | "following" | "followers" | "media" | "clips" | "lists" | "reactions";
export type Directory = "popular" | "active" | "recent" | "pinned";
export type Collection = "gallery" | "pages" | "play";
export type CatalogTab = "recent" | "featured" | "my" | "liked" | "search";
export type WorkTarget =
  | { collection: "gallery" | "play"; id: string }
  | { collection: "pages"; username: string; name: string };
export interface Work {
  id: string;
  collection: Collection;
  title: string;
  user: Profile;
  summary?: string | null;
  name?: string;
  cover?: DriveFile;
  createdAt?: string;
  updatedAt?: string;
  isLiked: boolean;
  likedCount: number;
  private: boolean;
}

export interface ReadingBlock {
  id: string;
  text?: string;
  heading?: string;
  level?: number;
  file?: DriveFile;
  noteId?: string;
  detailed?: boolean;
}

export interface WorkDetail extends Work {
  files?: DriveFile[];
  blocks?: ReadingBlock[];
  alignCenter?: boolean;
  browserOnly: boolean;
}

export type GalleryDraft = { title: string; description: string | null; fileIds: string[]; isSensitive: boolean };
export type Earned = { name: string; unlockedAt: number };
export type NotesChart = { inc: number[]; diffs: { withFile: number[]; renote: number[]; reply: number[]; normal: number[] } };
export type FollowChart = { local: { followings: { inc: number[] }; followers: { inc: number[] } } };
export type PageViews = { pv: { visitor: number[]; user: number[] }; upv: { visitor: number[]; user: number[] } };
export type ProfileAction =
  | { kind: "mute"; enabled: boolean; expiresAt?: number | null }
  | { kind: "renote-mute" | "blocking"; enabled: boolean }
  | { kind: "memo"; memo: string }
  | { kind: "report"; comment: string }
  | { kind: "notify"; notify: "none" | "normal" }
  | { kind: "replies"; withReplies: boolean }
  | { kind: "removeFollower" };

interface WorkResponse {
  id: string;
  user: Profile;
  title: string;
  summary?: string | null;
  description?: string | null;
  name?: string;
  createdAt?: string;
  updatedAt?: string;
  likedCount?: number;
  isLiked?: boolean;
  visibility?: string;
  isSensitive?: boolean;
  files?: DriveFile[];
  attachedFiles?: DriveFile[];
  eyeCatchingImage?: DriveFile | null;
  content?: unknown;
  variables?: unknown;
  script?: unknown;
  alignCenter?: boolean;
}

type Liked = { id: string; post?: WorkResponse; page?: WorkResponse; flash?: WorkResponse };
export type SearchFilter = { userId?: string; rangeStartAt?: number; rangeEndAt?: number };
export type DiscoveryFeed =
  | { kind: "profile"; userId: string; tab: ProfileTab }
  | { kind: "search"; query: string; type: "note" | "user"; filter?: SearchFilter }
  | { kind: "tag"; tag: string }
  | { kind: "userTag"; tag: string }
  | { kind: "directory"; sort: Directory }
  | { kind: "role"; roleId: string }
  | { kind: "catalog"; collection: Collection; tab: CatalogTab; userId?: string; query?: string }
  | { kind: "featured" | "polls" | "trends" | "roles" };

interface Role {
  id: string;
  name: string;
  target: string;
  displayOrder: number;
  iconUrl?: string | null;
  description?: string | null;
  color?: string | null;
  usersCount?: number;
}

export interface DiscoveryRow {
  id: string;
  note?: Note;
  file?: DriveFile;
  reaction?: { type: string; createdAt: string };
  shortcut?: { name: string; description?: string | null; path: string; count?: number };
  user?: Profile;
  role?: Role;
  trend?: Trend;
  work?: Work;
}

type Member = { id: string; follower?: Profile; followee?: Profile; user?: Profile };
export type Cursor = number | string;

// The profile's file grid, its note filter and the gallery use different
// page sizes. An untilId belongs to the server row, including a reaction.
function pageSize(feed: DiscoveryFeed) {
  if (feed.kind === "role") return 30;
  if (feed.kind === "profile") {
    if (feed.tab === "media") return 15;
    if (["followers", "following", "reactions", "clips"].includes(feed.tab)) return 20;
  }
  if (feed.kind === "catalog") {
    if (feed.userId) return feed.collection === "gallery" ? 6 : 20;
    if (feed.tab === "liked" || feed.tab === "my") return 5;
    if (feed.collection === "gallery" && feed.tab === "recent") return 6;
    if (feed.collection === "play" && feed.tab === "featured") return 5;
  }
  return 10;
}

export const canViewReactions = (me: Account | null, user: Profile) =>
  !!user.publicReactions || !!(me && (me.id === user.id || me.isAdmin || me.isModerator));

// A detailed lookup of the signed-in user may also contain private settings.
function publicProfile(raw: Profile, full = false): Profile {
  const view: Profile = accountView(raw);
  if (!full) return view;
  const { isFollowing, isFollowed, isBlocking, isBlocked, isSuspended, hasPendingFollowRequestFromYou,
    isMuted, isRenoteMuted, withReplies, notify, memo, publicReactions, canChat,
    followingVisibility, followersVisibility, createdAt, location, birthday, fields, verifiedLinks, pinnedNotes } = raw;
  return { ...view, isFollowing, isFollowed, isBlocking, isBlocked, isSuspended, hasPendingFollowRequestFromYou,
    isMuted, isRenoteMuted, withReplies, notify, memo, publicReactions, canChat,
    followingVisibility, followersVisibility, createdAt, location, birthday, fields, verifiedLinks,
    pinnedNotes: pinnedNotes?.map(checkedNote) };
}

export function canViewConnections(me: Account | null, user: Profile, tab: "following" | "followers") {
  if (me && (me.id === user.id || me.isAdmin || me.isModerator)) return true;
  const visibility = tab === "following" ? user.followingVisibility : user.followersVisibility;
  return visibility !== "private" && (visibility !== "followers" || !!user.isFollowing);
}

function galleryFile(file: DriveFile, sensitive?: boolean) {
  return sensitive && !file.isSensitive ? { ...file, isSensitive: true } : file;
}

// Keep previews small. Neither Play source nor Page content enters the result window.
function preview(collection: Collection, raw: WorkResponse, liked = false): Work {
  if (!raw?.id || !raw.user?.username || typeof raw.title !== "string") throw new CampError("BAD_RESPONSE");
  const cover = collection === "gallery" && raw.files?.[0] ? galleryFile(raw.files[0], raw.isSensitive)
    : collection === "pages" ? raw.eyeCatchingImage ?? undefined : undefined;
  return { collection, id: raw.id, title: raw.title, name: raw.name, user: publicProfile(raw.user),
    summary: collection === "gallery" ? raw.description : raw.summary, createdAt: raw.createdAt, updatedAt: raw.updatedAt,
    cover, isLiked: raw.isLiked ?? liked, likedCount: raw.likedCount ?? 0, private: raw.visibility === "private" };
}

// Validate the whole page before mounting any block. Unknown or interactive
// content stays on the site and never triggers partial native loads or actions.
function staticBlocks(page: WorkResponse): ReadingBlock[] | undefined {
  if ((page.script != null && (typeof page.script !== "string" || page.script.trim())) ||
      (page.variables != null && (!Array.isArray(page.variables) || page.variables.length))) return;
  const files = new Map(page.attachedFiles?.map(file => [file.id, file]));
  const output: ReadingBlock[] = [];
  function append(blocks: unknown, depth: number): boolean {
    // Match packages/backend/src/const.ts, counting the outermost block as level 1.
    if (!Array.isArray(blocks) || (blocks.length && depth >= 6)) return false;
    for (const value of blocks) {
      if (!value || typeof value !== "object" || output.length >= 1024 || value.script || value.action) return false;
      if (value.type !== "section" && value.children != null) return false;
      const id = "block-" + output.length;
      if (value.type === "section" && typeof value.title === "string") {
        output.push({ id, heading: value.title, level: depth });
        if (!append(value.children, depth + 1)) return false;
      } else if (value.type === "text" && typeof value.text === "string") {
        output.push({ id, text: value.text });
      } else if (value.type === "image" && files.has(value.fileId)) {
        output.push({ id, file: files.get(value.fileId) });
      } else if (value.type === "note" && typeof value.note === "string" && /^[a-zA-Z0-9_-]+$/.test(value.note)) {
        output.push({ id, noteId: value.note, detailed: value.detailed === true });
      } else return false;
    }
    return true;
  }
  return append(page.content, 0) ? output : undefined;
}

export function createDiscovery(call: <T>(endpoint: string, body?: object) => Promise<T>) {
  async function page(feed: DiscoveryFeed, cursor?: Cursor): Promise<{ rows: DiscoveryRow[]; next?: Cursor }> {
    const limit = pageSize(feed);
    const byId = typeof cursor === "string" ? { limit, untilId: cursor } : { limit };
    const offset = typeof cursor === "number" ? cursor : 0;
    const byOffset = { limit, offset };

    function result<T extends { id: string }>(items: T[], map: (item: T) => DiscoveryRow, mode: "id" | "offset" | "once" = "id") {
      if (!Array.isArray(items) || items.some(item => !item?.id)) throw new CampError("BAD_RESPONSE");
      // A relationship page uses its assignment IDs, not the users' IDs.
      const next = mode === "once" || items.length < limit ? undefined :
        mode === "offset" ? offset + items.length : items.at(-1)!.id;
      return { rows: items.map(map), next: next === cursor ? undefined : next };
    }
    const asUser = (user: Profile) => ({ id: "user-" + user.id, user: publicProfile(user) });
    const notes = async (endpoint: string, body: object, mode: "id" | "offset" = "id") =>
      result(await call<Note[]>(endpoint, body), note => ({ id: "note-" + note.id, note: checkedNote(note) }), mode);
    switch (feed.kind) {
      case "catalog": {
        const { collection, tab, userId, query } = feed;
        const row = (raw: WorkResponse) => ({ id: collection + "-" + raw.id, work: preview(collection, raw) });
        if (userId) {
          const endpoint = { gallery: "users/gallery/posts", pages: "users/pages", play: "users/flashs" }[collection];
          return result(await call<WorkResponse[]>(endpoint, { ...byId, userId }), row);
        }
        if (tab === "liked") {
          const endpoint = { gallery: "i/gallery/likes", pages: "i/page-likes", play: "flash/my-likes" }[collection];
          const likes = await call<Liked[]>(endpoint, { ...byId, ...(query && collection === "play" ? { search: query } : {}) });
          return result(likes, item => {
            const work = collection === "gallery" ? item.post : collection === "play" ? item.flash : item.page;
            if (!work) throw new CampError("BAD_RESPONSE");
            return { id: collection + "-" + work.id, work: preview(collection, work, true) };
          });
        }
        if (tab === "my") {
          const endpoint = { gallery: "i/gallery/posts", pages: "i/pages", play: "flash/my" }[collection];
          return result(await call<WorkResponse[]>(endpoint, byId), row);
        }
        if (collection === "gallery") return tab === "featured"
          ? result(await call<WorkResponse[]>("gallery/featured"), row, "once")
          : result(await call<WorkResponse[]>("gallery/posts", byId), row);
        if (collection === "pages") return result(await call<WorkResponse[]>("pages/featured"), row, "once");
        if (tab === "search") return result(await call<WorkResponse[]>("flash/search", { ...byId, query }), row);
        return result(await call<WorkResponse[]>("flash/featured", byOffset), row, "offset");
      }
      case "profile": {
        const { userId, tab } = feed;
        if (tab === "reactions") {
          type Reaction = { id: string; type: string; createdAt: string; note: Note };
          return result(await call<Reaction[]>("users/reactions", { userId, ...byId }), item => ({
            id: "reaction-" + item.id, note: checkedNote(item.note), reaction: { type: item.type, createdAt: item.createdAt },
          }));
        }
        if (tab === "lists") {
          type PublicList = { id: string; name: string; userIds?: string[] };
          return result(await call<PublicList[]>("users/lists/list", { userId }), item => ({
            id: "list-" + item.id, shortcut: { name: item.name, path: "/list/" + encodeURIComponent(item.id), count: item.userIds?.length },
          }), "once");
        }
        if (tab === "clips") {
          type PublicClip = { id: string; name: string; description?: string | null };
          return result(await call<PublicClip[]>("users/clips", { userId, ...byId }), item => ({
            id: "clip-" + item.id, shortcut: { name: item.name, description: item.description, path: "/clips/" + encodeURIComponent(item.id) },
          }));
        }
        if (tab === "media") {
          const { rows, next } = await notes("users/notes", { userId, ...byId, withFiles: true });
          return { rows: rows.flatMap(({ note }) => note?.isHidden || note?.deletedAt ? [] :
            (note?.files ?? []).map(file => ({ id: "media-" + note!.id + "-" + file.id, file, note }))), next };
        }
        if (tab === "following" || tab === "followers") {
          const items = await call<Member[]>("users/" + tab, { userId, ...byId });
          return result(items, item => {
            const user = tab === "following" ? item.followee : item.follower;
            if (!user) throw new CampError("BAD_RESPONSE");
            return asUser(user);
          });
        }
        if (tab === "featured") return notes("users/featured-notes", { userId, ...byId });
        return notes("users/notes", { userId, ...byId, withRenotes: tab === "all", withReplies: tab === "all",
          withChannelNotes: tab === "all", withFiles: tab === "files" });
      }
      case "search":
        if (feed.type === "user") {
          return result(await call<Profile[]>("users/search", { query: feed.query, origin: "local", ...byOffset }), asUser, "offset");
        }
        return notes("notes/search", { query: feed.query, host: ".", ...feed.filter, ...byId });
      case "tag":
        return notes("notes/search-by-tag", { tag: feed.tag, ...byId });
      case "userTag": {
        const people = await call<Profile[]>("hashtags/users", { tag: feed.tag, origin: "combined", sort: "+follower", offset, limit: 30 });
        const { rows } = result(people, asUser, "once");
        return { rows, next: people.length === 30 ? offset + people.length : undefined };
      }
      case "featured":
        return notes("notes/featured", byId);
      case "polls":
        return notes("notes/polls/recommendation", { excludeChannels: true, ...byOffset }, "offset");
      case "trends": {
        const trends = await call<Trend[]>("hashtags/trend");
        if (!Array.isArray(trends) || trends.some(item => !item?.tag)) throw new CampError("BAD_RESPONSE");
        return { rows: trends.map(trend => ({ id: "topic-" + trend.tag, trend })) };
      }
      case "directory": {
        if (feed.sort === "pinned") return result(await call<Profile[]>("pinned-users"), asUser, "once");
        const sort = { popular: "+follower", active: "+updatedAt", recent: "+createdAt" }[feed.sort];
        return result(await call<Profile[]>("users", { ...byOffset, origin: "local", sort,
          ...(feed.sort === "active" ? {} : { state: "alive" }) }), asUser, "offset");
      }
      case "roles": {
        const items = await call<Role[]>("roles/list");
        if (!Array.isArray(items)) throw new CampError("BAD_RESPONSE");
        return result(items.filter(role => role.target === "manual").sort((a, b) => b.displayOrder - a.displayOrder),
          role => ({ id: "role-" + role.id, role }), "once");
      }
      case "role":
        return result(await call<Member[]>("roles/users", { roleId: feed.roleId, ...byId }), item => {
          if (!item.user) throw new CampError("BAD_RESPONSE");
          return asUser(item.user);
        });
    }
  }

  return {
    page,
    async galleryDraft(postId: string) {
      const entry = await call<WorkResponse>("gallery/posts/show", { postId });
      if (entry?.id !== postId || !entry?.user?.id || !Array.isArray(entry.files)) throw new CampError("BAD_RESPONSE");
      return { title: entry.title, description: entry.description ?? null, isSensitive: !!entry.isSensitive,
        files: entry.files, userId: entry.user.id };
    },
    async saveGallery(draft: GalleryDraft, postId?: string) {
      const result = postId
        ? await call<{ id: string }>("gallery/posts/update", { postId, ...draft })
        : await call<{ id: string }>("gallery/posts/create", draft);
      if (!result?.id) throw new CampError("BAD_RESPONSE");
      return result.id;
    },
    deleteGallery: (postId: string) => call<void>("gallery/posts/delete", { postId }),
    achievements: (userId: string) => call<Earned[]>("users/achievements", { userId }),
    claim: (name: "viewAchievements3min" | "clickedClickHere") => call<void>("i/claim-achievement", { name }),
    notesChart: (userId: string, days: number) => call<NotesChart>("charts/user/notes", { userId, limit: days, span: "day" }),
    followChart: (userId: string) => call<FollowChart>("charts/user/following", { userId, limit: 30, span: "day" }),
    views: (userId: string) => call<PageViews>("charts/user/pv", { userId, limit: 30, span: "day" }),
    changeProfile(userId: string, action: ProfileAction) {
      switch (action.kind) {
        case "mute": return action.enabled
          ? call<void>("mute/create", { userId, expiresAt: action.expiresAt ?? null }) : call<void>("mute/delete", { userId });
        case "renote-mute":
        case "blocking": return call<void>(action.kind + (action.enabled ? "/create" : "/delete"), { userId });
        case "notify": return call<void>("following/update", { userId, notify: action.notify });
        case "replies": return call<void>("following/update", { userId, withReplies: action.withReplies });
        case "memo": return call<void>("users/update-memo", { userId, memo: action.memo });
        case "report": return call<void>("users/report-abuse", { userId, comment: action.comment });
        case "removeFollower": return call<void>("following/invalidate", { userId });
      }
    },
    async work(target: WorkTarget): Promise<WorkDetail> {
      const raw = target.collection === "pages" ?
        await call<WorkResponse>("pages/show", { username: target.username, name: target.name }) :
        target.collection === "gallery" ? await call<WorkResponse>("gallery/posts/show", { postId: target.id }) :
        await call<WorkResponse>("flash/show", { flashId: target.id });
      const work = preview(target.collection, raw);
      if (target.collection === "gallery") {
        return { ...work, browserOnly: false, files: raw.files?.map(file => galleryFile(file, raw.isSensitive)) };
      }
      if (target.collection === "play") return { ...work, browserOnly: true };
      const blocks = staticBlocks(raw);
      return { ...work, blocks, browserOnly: !blocks, alignCenter: raw.alignCenter === true };
    },
    embeddedNote: async (noteId: string) => checkedNote(await call<Note>("notes/show", { noteId })),
    like(work: Work, liked: boolean) {
      const { id, collection } = work;
      const endpoint = { gallery: "gallery/posts", pages: "pages", play: "flash" }[collection];
      const params = collection === "gallery" ? { postId: id } : collection === "pages" ? { pageId: id } : { flashId: id };
      return call<void>(endpoint + (liked ? "/like" : "/unlike"), params);
    },
    profile: async (username: string, host?: string) =>
      publicProfile(await call<Profile>("users/show", { username, ...(host ? { host } : {}) }), true),
    byId: async (userId: string) => publicProfile(await call<Profile>("users/show", { userId }), true),
    changeFollow: (userId: string, action: "follow" | "unfollow" | "cancel") =>
      call<void>(action === "follow" ? "following/create" : action === "unfollow" ? "following/delete" : "following/requests/cancel", { userId }),
  };
}
