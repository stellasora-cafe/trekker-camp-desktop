// SPDX-License-Identifier: Apache-2.0

import type { createWidgets } from "./widgets";
import type { createPreferenceProfiles } from "./preferenceProfiles";
import type { createRegistry } from "./registry";
import type { createShare } from "./share";
import type { createExtensionInstaller } from "./extension-installer";
import type { createPaletteRegistry } from "./emojiPalette";
import type { createAdministration } from "./administration";
import type { createInstance } from "./instance";
import type { createAccountSettings } from "./accountSettings";
import type { createPostActions } from "./postActions";
import type { createCollections } from "./collections";
import type { createDiscovery } from "./discovery";
import type { createRooms } from "./rooms";
import type { CampError } from "./errors";

export type Timeline = "home" | "local";
export type TimelineFilter = { withRenotes: boolean; withReplies: boolean; withSensitive: boolean; onlyFiles: boolean };
export type Visibility = "public" | "home" | "followers" | "specified";
export type Page = { limit?: number; sinceId?: string; untilId?: string };

export interface LinkPreview {
  title: string;
  description: string;
  sitename: string;
  thumbnail?: string;
  icon?: string;
}

export interface SiteMeta {
  name: string | null;
  description: string | null;
  version: string;
  iconUrl: string | null;
  backgroundImageUrl: string | null;
  bannerUrl?: string | null;
  themeColor?: string | null;
  defaultLightTheme?: string | null;
  defaultDarkTheme?: string | null;
  tosUrl?: string | null;
  privacyPolicyUrl?: string | null;
  impressumUrl?: string | null;
  maxNoteTextLength: number;
  disableRegistration: boolean;
  enablePhoneVerification?: boolean;
  policies: { ltlAvailable: boolean };
  clientOptions: { showTimelineForVisitor?: boolean; showActivitiesForVisitor?: boolean };
}

export interface SiteStats {
  notesCount: number;
  originalNotesCount: number;
  usersCount: number;
  originalUsersCount: number;
  reactionsCount: number;
}

export interface Site {
  meta: SiteMeta;
  stats: SiteStats | null;
}

export interface Trend {
  tag: string;
  chart: number[];
  usersCount: number;
}

export interface User {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string;
  host?: string | null;
  emojis?: Record<string, string>;
  isBot?: boolean;
  isCat?: boolean;
  isLocked?: boolean;
  onlineStatus?: "online" | "active" | "offline" | "unknown";
  badgeRoles?: { name: string; iconUrl: string | null; displayOrder: number }[];
  avatarDecorations?: { id: string; url: string; angle?: number; flipH?: boolean; offsetX?: number; offsetY?: number }[];
}

export interface Account extends User {
  pinnedNoteIds?: string[];
  mutedWords?: (string | string[])[];
  hasUnreadAnnouncement?: boolean;
  hasUnreadChatMessages?: boolean;
  hasPendingReceivedFollowRequest?: boolean;
  policies?: { ltlAvailable: boolean; canPublicNote?: boolean; canCreateChannel?: boolean; scheduledNoteLimit?: number; noteDraftLimit?: number;
    noteEachClipsLimit?: number; canInvite?: boolean; inviteLimit?: number; inviteLimitCycle?: number; canManageCustomEmojis?: boolean; canManageAvatarDecorations?: boolean;
    canSearchNotes?: boolean; canSearchUsers?: boolean; maxFileSizeMb?: number; chatAvailability?: "available" | "readonly" | "unavailable" };
  roles?: { id: string; name: string; color: string | null; iconUrl: string | null; isModerator: boolean; isAdministrator: boolean }[];
  hasUnreadNotification?: boolean;
  unreadNotificationsCount?: number;
  bannerUrl?: string | null;
  description?: string | null;
  notesCount?: number;
  followersCount?: number;
  followingCount?: number;
  isAdmin?: boolean;
  isModerator?: boolean;
}

export interface CampEmoji {
  name: string;
  isSensitive?: boolean;
  localOnly?: boolean;
  roleIdsThatCanBeUsedThisEmojiAsReaction?: string[];
  aliases?: string[];
  category?: string | null;
  url: string;
}

export interface DriveFile {
  id: string;
  name: string;
  type: string;
  url: string;
  thumbnailUrl: string | null;
  isSensitive: boolean;
  size?: number;
  properties?: { width?: number; height?: number; orientation?: number; avgColor?: string };
  comment?: string | null;
  blurhash?: string | null;
}

export interface Note {
  id: string;
  createdAt: string;
  deletedAt?: string | null;
  userId: string;
  user: User;
  text: string | null;
  visibility: Visibility;
  cw?: string | null;
  replyId?: string | null;
  reply?: Note | null;
  url?: string | null;
  uri?: string | null;
  renoteId?: string | null;
  renote?: Note | null;
  isHidden?: boolean;
  visibleUserIds?: string[];
  mentions?: string[];
  localOnly?: boolean;
  channelId?: string | null;
  channel?: { id: string; name: string; userId?: string | null; color: string; isSensitive: boolean } | null;
  files?: DriveFile[];
  fileIds?: string[];
  emojis?: Record<string, string>;
  reactions: Record<string, number>;
  reactionCount: number;
  reactionEmojis?: Record<string, string>;
  myReaction?: string | null;
  reactionAcceptance?: string | null;
  repliesCount: number;
  renoteCount: number;
  clippedCount?: number;
  poll?: { choices: { text: string; votes: number; isVoted: boolean }[]; multiple: boolean; expiresAt?: string | null } | null;
}

export interface CampNotification {
  id: string;
  createdAt: string;
  type: string;
  user?: User;
  userId?: string;
  note?: Note;
  reaction?: string;
  body?: string;
  header?: string | null;
  icon?: string | null;
  achievement?: string;
  message?: string | null;
  role?: { name: string; iconUrl?: string | null };
  invitation?: { room: { name: string } };
  fileId?: string;
  exportedEntity?: string;
  reactions?: { user: User; reaction: string }[];
  users?: User[];
}

export interface CreatePoll {
  choices: string[];
  multiple: boolean;
  expiresAt?: number | null;
  expiredAfter?: number | null;
}

export interface CreateNote {
  reactionAcceptance?: string | null;
  poll?: CreatePoll;
  text?: string | null;
  cw?: string | null;
  visibility: Visibility;
  visibleUserIds?: string[];
  fileIds?: string[];
  replyId?: string | null;
  url?: string | null;
  uri?: string | null;
  renoteId?: string | null;
  channelId?: string | null;
  localOnly?: boolean;
}

export type ConnectionState = "connecting" | "online" | "reconnecting" | "offline";
export interface ResourceUpdate {
  revision: string;
  paths: string[];
}
export interface StreamHandlers {
  onNote?(note: Note): void;
  onNotification?(item: CampNotification): void;
  onReadAll?(): void;
  onRoomsChanged?(newMessage: boolean): void;
  onDriveFileCreated?(file: DriveFile): void;
  onAccount?(me: Account): void;
  onResources?(update: ResourceUpdate): void;
  onState?(state: ConnectionState): void;
  /** Fetch missing pages from the application's current cursors after reconnecting. */
  onReconnect?(): void;
}

export interface SessionVault {
  load(): Promise<string | null>;
  save(token: string): Promise<void>;
  clear(): Promise<void>;
}

export interface CampOptions {
  origin: string;
  version?: string;
  vault?: SessionVault;
  openBrowser?(url: string): Promise<void>;
  onRevoked?(): void;
  onUpdateRequired?(): void;
  onAvailability?(available: boolean): void;
  onPersistenceError?(error: CampError): void;
}

export interface CampClient {
  readonly widgets: ReturnType<typeof createWidgets>;
  readonly paletteRegistry: ReturnType<typeof createPaletteRegistry>;
  readonly preferenceProfiles: ReturnType<typeof createPreferenceProfiles>;
  readonly registry: ReturnType<typeof createRegistry>;
  readonly share: ReturnType<typeof createShare>;
  readonly extensionInstaller: ReturnType<typeof createExtensionInstaller>;
  readonly administration: ReturnType<typeof createAdministration>;
  readonly instance: ReturnType<typeof createInstance>;
  readonly accountSettings: ReturnType<typeof createAccountSettings>;
  readonly postActions: ReturnType<typeof createPostActions>;
  readonly collections: ReturnType<typeof createCollections>;
  readonly discovery: ReturnType<typeof createDiscovery>;
  readonly rooms: ReturnType<typeof createRooms>;
  readonly origin: string;
  readonly persistent: boolean;
  handshake(): Promise<void>;
  site(): Promise<Site>;
  watchPreview(href: string, receive: (info: LinkPreview | null) => void): () => void;
  trends(): Promise<Trend[]>;
  visitors(): Promise<number[]>;
  featured(): Promise<Note[]>;
  login(): Promise<Account>;
  reopenLogin(): Promise<boolean>;
  cancelLogin(): Promise<void>;
  restore(): Promise<Account | null>;
  me(): Promise<Account>;
  logout(): Promise<{ revoked: boolean }>;
  timeline(feed: Timeline, page?: Page, filter?: TimelineFilter): Promise<Note[]>;
  userNotes(userId: string, page?: Page): Promise<Note[]>;
  note(id: string, signal?: AbortSignal): Promise<Note>;
  replies(id: string, page?: Page): Promise<Note[]>;
  react(id: string, reaction: string | null): Promise<void>;
  vote(id: string, choice: number): Promise<void>;
  driveFiles(page?: Page): Promise<DriveFile[]>;
  searchLocalUsers(query: string): Promise<User[]>;
  listEmojis(): Promise<CampEmoji[]>;
  unrenote(id: string): Promise<void>;
  upload(file: File, signal?: AbortSignal): Promise<DriveFile>;
  createNote(input: CreateNote): Promise<Note>;
  notifications(page?: Page, excludeTypes?: string[], grouped?: boolean): Promise<CampNotification[]>;
  mentions(page: Page, direct: boolean): Promise<Note[]>;
  catchUp(feed: Timeline, sinceId: string, filter?: TimelineFilter): Promise<Note[]>;
  catchUpNotifications(sinceId: string, grouped?: boolean): Promise<CampNotification[]>;
  markNotificationsRead(): Promise<void>;
  resources(): Promise<{ revision: string }>;
  watchQueueStats(receive: (event: "stats" | "statsLog", body: unknown) => void): () => void;
  watchServerStats(receive: (event: "stats" | "statsLog", body: unknown) => void, history: boolean): () => void;
  watchFeed(kind: "channel" | "list" | "antenna" | "role" | Timeline, id: string, receive: (note: Note) => void): () => void;
  subscribe(feed: Timeline | null, handlers: StreamHandlers, filter?: TimelineFilter): () => void;
  dispose(): void;
}
