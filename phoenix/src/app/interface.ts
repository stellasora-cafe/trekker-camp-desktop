// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import type { Timeline, TimelineFilter, Visibility } from "../camp/types";
import type { IconName } from "../ui/control";
import { emojiPaletteSettings, type EmojiPaletteSettings } from "./emojiPalette";
import { statusbars, type Statusbar } from "./statusbar";
import { themePreferences, type ThemePreferences } from "./themes";
import { normalizeSoundChoice, soundSettings, type SoundChoice, type SoundSettings } from "../platform/sound";

// navbar.ts, preferences/def.ts. The timeline and settings buttons stay outside
// the configurable section. The rest are still available from More.
type Item = { icon: IconName; label: string; path?: string; id?: string };
export const navigation = {
  notifications: { icon: "bell", label: "通知", path: "/my/notifications" },
  drive: { icon: "cloud", label: "网盘", path: "/my/drive" },
  followRequests: { icon: "user-plus", label: "关注请求", path: "/my/follow-requests", id: "follow-requests" },
  explore: { icon: "hash", label: "发现", path: "/explore" },
  announcements: { icon: "speakerphone", label: "公告", path: "/announcements" },
  search: { icon: "search", label: "搜索", path: "/search" },
  lookup: { icon: "world-search", label: "查找其他魔王" },
  qr: { icon: "qrcode", label: "二维码", path: "/qr" },
  lists: { icon: "list", label: "列表", path: "/my/lists" },
  antennas: { icon: "antenna", label: "天线", path: "/my/antennas" },
  favorites: { icon: "star", label: "收藏", path: "/my/favorites" },
  pages: { icon: "news", label: "页面", path: "/pages" },
  play: { icon: "player-play", label: "Play", path: "/play" },
  gallery: { icon: "icons", label: "相册", path: "/gallery" },
  clips: { icon: "paperclip", label: "便签", path: "/my/clips" },
  channels: { icon: "device-tv", label: "频道", path: "/channels" },
  chat: { icon: "messages", label: "心链", path: "/chat" },
  achievements: { icon: "medal", label: "成就", path: "/my/achievements" },
  games: { icon: "device-gamepad", label: "Misskey Games", path: "/games" },
  ui: { icon: "devices", label: "切换界面" },
  about: { icon: "info-circle", label: "关于" },
  tools: { icon: "tool", label: "工具" },
  reload: { icon: "refresh", label: "刷新" },
  profile: { icon: "user", label: "个人资料", id: "account" },
  cacheClear: { icon: "trash", label: "清除缓存" },
} satisfies Record<string, Item>;
export type NavigationKey = keyof typeof navigation;
export type MenuKey = NavigationKey | "-";
export const navigationKeys = Object.keys(navigation) as NavigationKey[];
export const navItem = (key: NavigationKey): Item => navigation[key];
export const defaultMenu: MenuKey[] = [
  "notifications", "clips", "drive", "followRequests", "chat", "-",
  "explore", "announcements", "channels", "search", "-", "ui",
];

export type ColumnType = "main" | "widgets" | "notifications" | "tl" | "mentions" | "direct" | "chat" |
  "antenna" | "list" | "channel" | "clip" | "roleTimeline";
export interface DeckColumn {
  id: string;
  type: ColumnType;
  name?: string;
  width: number;
  flexible?: boolean;
  target?: string;
  targetName?: string;
  collapsed?: boolean;
  group?: string;
  soundSetting?: SoundChoice;
}

export interface InterfaceSettings {
  menu: MenuKey[];
  menuDisplay: "sideFull" | "sideIcon";
  showNavbarSubButtons: boolean;
  ui: "default" | "deck";
  columns: DeckColumn[];
  columnGap: number;
  columnAlign: "left" | "center";
  deckProfile: string;
  profiles: { name: string; columns: DeckColumn[] }[];
  scheme: "light" | "dark" | "system";
  themes: ThemePreferences;
  timelineFilter: TimelineFilter;
  timelineSource: Timeline;
  showFixedPostForm: boolean;
  useGroupedNotifications: boolean;
  chatSendOnEnter: boolean;
  chatShowSenderName: boolean;
  keepCw: boolean;
  postFormTipClosed: boolean;
  rememberNoteVisibility: boolean;
  defaultNoteVisibility: Visibility;
  lastVisibility: Visibility;
  showReactionsCount: boolean;
  confirmOnReact: boolean;
  imageNewTab: boolean;
  loadRawImages: boolean;
  confirmWhenRevealingSensitiveMedia: boolean;
  highlightSensitiveMedia: boolean;
  nsfw: "respect" | "force" | "ignore";
  mediaListWithOneImageAppearance: "expand" | "16_9" | "1_1" | "2_3";
  emojiPalette: EmojiPaletteSettings;
  statusbars: Statusbar[];
  sounds: SoundSettings;
  animation: boolean;
  animatedMfm: boolean;
  infiniteScroll: boolean;
  useBlurEffect: boolean;
}

function columnSettings(value?: DeckColumn[]): DeckColumn[] {
  if (!Array.isArray(value)) return [];
  return value.filter(col => col?.id && col.type && col.width > 0).map(col =>
    col.soundSetting ? { ...col, soundSetting: normalizeSoundChoice(col.soundSetting) } : col);
}

function visibility(value?: Visibility): Visibility {
  return value === "followers" || value === "home" || value === "specified" ? value : "public";
}

export function interfaceSettings(value?: Partial<InterfaceSettings>): InterfaceSettings {
  return {
    menu: Array.isArray(value?.menu) ? value.menu.filter((k, i, m) =>
      k === "-" || (navigationKeys.includes(k) && m.indexOf(k) === i)) : [...defaultMenu],
    menuDisplay: value?.menuDisplay === "sideIcon" ? "sideIcon" : "sideFull",
    showNavbarSubButtons: value?.showNavbarSubButtons !== false,
    ui: value?.ui === "deck" ? "deck" : "default",
    columns: columnSettings(value?.columns),
    columnGap: typeof value?.columnGap === "number" ? value.columnGap : 6,
    columnAlign: value?.columnAlign === "left" ? "left" : "center",
    deckProfile: value?.deckProfile ?? "default",
    profiles: Array.isArray(value?.profiles) ? value.profiles.filter(profile => typeof profile?.name === "string")
      .map(profile => ({ name: profile.name, columns: columnSettings(profile.columns) })) : [],
    scheme: value?.scheme === "light" || value?.scheme === "dark" ? value.scheme : "system",
    themes: themePreferences(value?.themes),
    timelineFilter: {
      withRenotes: value?.timelineFilter?.withRenotes !== false,
      withReplies: value?.timelineFilter?.withReplies === true,
      withSensitive: value?.timelineFilter?.withSensitive !== false,
      onlyFiles: value?.timelineFilter?.onlyFiles === true,
    },
    timelineSource: value?.timelineSource === "home" ? "home" : "local",
    showFixedPostForm: value?.showFixedPostForm === true,
    useGroupedNotifications: value?.useGroupedNotifications !== false,
    chatSendOnEnter: value?.chatSendOnEnter === true,
    chatShowSenderName: value?.chatShowSenderName === true,
    keepCw: value?.keepCw !== false,
    postFormTipClosed: value?.postFormTipClosed === true,
    rememberNoteVisibility: value?.rememberNoteVisibility === true,
    defaultNoteVisibility: visibility(value?.defaultNoteVisibility),
    lastVisibility: visibility(value?.lastVisibility),
    showReactionsCount: value?.showReactionsCount === true,
    confirmOnReact: value?.confirmOnReact === true,
    imageNewTab: value?.imageNewTab === true,
    loadRawImages: value?.loadRawImages === true,
    confirmWhenRevealingSensitiveMedia: value?.confirmWhenRevealingSensitiveMedia === true,
    highlightSensitiveMedia: value?.highlightSensitiveMedia === true,
    nsfw: value?.nsfw === "force" || value?.nsfw === "ignore" ? value.nsfw : "respect",
    mediaListWithOneImageAppearance: value?.mediaListWithOneImageAppearance === "16_9" ||
      value?.mediaListWithOneImageAppearance === "1_1" || value?.mediaListWithOneImageAppearance === "2_3"
      ? value.mediaListWithOneImageAppearance : "expand",
    emojiPalette: emojiPaletteSettings(value?.emojiPalette),
    statusbars: statusbars(value?.statusbars),
    sounds: soundSettings(value?.sounds),
    animation: value?.animation !== false,
    animatedMfm: value?.animatedMfm !== false,
    infiniteScroll: value?.infiniteScroll !== false,
    useBlurEffect: value?.useBlurEffect !== false,
  };
}
