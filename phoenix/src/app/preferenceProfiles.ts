// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { computed, effect, network, signal, Storage, untracked } from "nsh";
import { readProfile, samePreference, type PreferenceRecord, type PreferencesProfile } from "../camp/preferenceProfiles";
import { soundEvents } from "../platform/sound";
import { mediaHidden } from "../ui/media";
import { interfaceSettings, type InterfaceSettings } from "./interface";
import type { AppModel } from "./model";
import { selectedTheme } from "./themes";

type Owner = { server: string; account: string };
type Values = Record<string, unknown>;
const fields = {
  animation: "animation", animatedMfm: "animatedMfm", useBlurEffect: "useBlurEffect",
  showFixedPostForm: "showFixedPostForm", showReactionsCount: "showReactionsCount",
  useGroupedNotifications: "useGroupedNotifications",
  loadRawImages: "loadRawImages", imageNewTab: "imageNewTab", nsfw: "nsfw",
  confirmWhenRevealingSensitiveMedia: "confirmWhenRevealingSensitiveMedia",
  highlightSensitiveMedia: "highlightSensitiveMedia", mediaListWithOneImageAppearance: "mediaListWithOneImageAppearance",
  enableInfiniteScroll: "infiniteScroll", "chat.sendOnEnter": "chatSendOnEnter", "chat.showSenderName": "chatShowSenderName",
  keepCw: "keepCw", rememberNoteVisibility: "rememberNoteVisibility", defaultNoteVisibility: "defaultNoteVisibility",
  confirmOnReact: "confirmOnReact", showNavbarSubButtons: "showNavbarSubButtons", menu: "menu",
  "deck.columnGap": "columnGap", "deck.columnAlign": "columnAlign", statusbars: "statusbars",
} as const satisfies Record<string, keyof InterfaceSettings>;
const palettes = {
  emojiPalettes: "palettes", emojiPaletteForMain: "main", emojiPaletteForReaction: "reaction",
  emojiPickerScale: "scale", emojiPickerWidth: "width", emojiPickerHeight: "height", emojiPickerStyle: "style",
} as const;
const sound = ["masterVolume", "notUseSound", "useSoundOnlyWhenActive"] as const;

function values(ui: InterfaceSettings) {
  const out: Values = {
    lightTheme: selectedTheme(ui.themes, "light"), darkTheme: selectedTheme(ui.themes, "dark"), themes: ui.themes.installed,
  };
  for (const [key, local] of Object.entries(fields)) out[key] = ui[local];
  for (const [key, local] of Object.entries(palettes)) out[key] = ui.emojiPalette[local];
  for (const key of sound) out["sound." + key] = ui.sounds[key];
  for (const key of soundEvents) out["sound.on." + key] = ui.sounds.on[key];
  return out;
}

function serverOnly(key: string) {
  return key === "emojiPalettes" || key === "emojiPaletteForMain" || key === "emojiPaletteForReaction";
}

function matched(owner: Owner, key: string, rows: PreferenceRecord[] = []) {
  const match = (server: string | null, account: string | null) => rows.find(([scope]) =>
    (scope.server ?? null) === server && (scope.account ?? null) === account && scope.device == null);
  return match(owner.server, owner.account) ?? match(owner.server, null) ??
    (serverOnly(key) ? undefined : match(null, null));
}

// Validate against the same normalizers as local desktop settings. Unsupported
// Web records (including unknown menu items) stay intact in the source profile.
export function restoreSettings(profile: PreferencesProfile, ui: InterfaceSettings, owner: Owner) {
  const patch: Values = {};
  const emojiPalette = { ...ui.emojiPalette };
  const sounds = { ...ui.sounds, on: { ...ui.sounds.on } };
  const themes = { ...ui.themes };
  function accept(key: string, target: object, field: string) {
    const record = matched(owner, key, profile.preferences[key]);
    if (record) Object.assign(target, { [field]: record[1] });
  }
  for (const [key, field] of Object.entries(fields)) accept(key, patch, field);
  for (const [key, field] of Object.entries(palettes)) accept(key, emojiPalette, field);
  for (const key of sound) accept("sound." + key, sounds, key);
  for (const key of soundEvents) accept("sound.on." + key, sounds.on, key);
  accept("themes", themes, "installed");
  accept("lightTheme", themes, "light");
  accept("darkTheme", themes, "dark");
  const next = interfaceSettings({ ...ui, ...patch, sounds, emojiPalette, themes });
  const normalized = values(next);
  for (const [key, field] of Object.entries(fields)) {
    if (Object.hasOwn(patch, field) && !samePreference(normalized[key], patch[field])) {
      Object.assign(next, { [field]: ui[field] });
    }
  }
  if (!samePreference(emojiPalette.palettes, next.emojiPalette.palettes)) next.emojiPalette = ui.emojiPalette;
  // The Web backup's per-key sync metadata is opaque here. Importing a new
  // palette must never initiate a write to the separate sync registry.
  if (!samePreference(next.emojiPalette.palettes, ui.emojiPalette.palettes)) next.emojiPalette.sync = false;
  return next;
}

interface Stored {
  profile: PreferencesProfile;
  // Only values absent from Web or unsupported by this client need a baseline.
  exceptions: Values;
  auto: boolean;
  linked: boolean;
}

function snapshot(profile: PreferencesProfile, ui: InterfaceSettings, owner: Owner, linked: boolean, auto = false): Stored {
  const exceptions: Values = {};
  for (const [key, value] of Object.entries(values(ui))) {
    if (!samePreference(value, matched(owner, key, profile.preferences[key])?.[1])) exceptions[key] = value;
  }
  return { profile, exceptions, auto, linked };
}

export function updateProfile(state: Pick<Stored, "profile" | "exceptions">, ui: InterfaceSettings, owner: Owner) {
  const { profile, exceptions } = state;
  const preferences = { ...profile.preferences };
  let changed = false;
  for (const [key, value] of Object.entries(values(ui))) {
    const rows = preferences[key] ?? [];
    const record = matched(owner, key, rows);
    if (record) {
      if (Object.hasOwn(exceptions, key) || samePreference(value, record[1])) continue;
      const next = rows.slice();
      next[rows.indexOf(record)] = [record[0], value, record[2]];
      preferences[key] = next;
    } else {
      if (samePreference(value, exceptions[key])) continue;
      preferences[key] = [...rows, [serverOnly(key) ? { server: owner.server } : {}, value, {}]];
    }
    changed = true;
  }
  return changed ? { ...profile, preferences, modifiedAt: Date.now() } : profile;
}

export function profileFileName(profile: PreferencesProfile) {
  const base = (profile.name || profile.id).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim().replace(/[ .]+$/, "");
  return (base || "preferences") + ".misskeypreferences";
}

export function profileKey(origin: string, account: string) {
  return JSON.stringify(["phoenix", origin, "preferences-profile", account]);
}

function createSession(app: AppModel, id: string) {
  const api = app.preferenceProfiles();
  const origin = app.origin();
  const owner = { account: id, server: new URL(origin).host };
  const key = profileKey(origin, id);
  const name = signal("");
  const auto = signal(false);
  const busy = signal(false);
  let alive = true;
  const active = () => alive && app.auth() === "signedIn" && app.account()?.id === id &&
    app.origin() === origin && app.preferenceProfiles() === api;
  let stored: Stored | undefined;
  let failed = false;
  const ready = Storage.getItem(key).then(text => {
    if (!active() || !text) return;
    const data = JSON.parse(text) as Stored;
    const profile = readProfile(data.profile);
    if (typeof data.exceptions !== "object" || !data.exceptions) throw new Error();
    stored = { profile, exceptions: data.exceptions, linked: data.linked === true, auto: data.auto === true };
    name.set(profile.name);
    auto.set(stored.auto);
  }).catch(() => { failed = true; });
  async function persist(next: Stored) {
    if (!active()) return;
    await Storage.setItem(key, JSON.stringify(next));
    if (!active()) return;
    stored = next;
    name.set(next.profile.name);
    auto.set(next.auto);
  }
  function current() {
    if (stored) return stored;
    const now = Date.now();
    const id = Math.max(0, now - 946684800000).toString(36).padStart(8, "0") +
      Math.floor(Math.random() * 1296).toString(36).padStart(2, "0");
    const profile: PreferencesProfile = {
      id, version: app.site().version || "0.2.0", type: "main", modifiedAt: now, name: "", preferences: {},
    };
    return stored = { profile, exceptions: {}, linked: false, auto: false };
  }
  async function run(action: () => Promise<void>, silent = false) {
    if (busy() || !active()) return;
    busy.set(true);
    try {
      await ready;
      if (!active()) return;
      if (failed) throw new Error("配置文件读取失败。");
      await action();
    } catch (error) {
      if (!silent && active()) app.inform(error instanceof Error ? error.message : "出错了");
    } finally {
      busy.set(false);
    }
  }
  async function backup(manual: boolean) {
    const state = current();
    const ui = app.ui();
    const profile = updateProfile(state, ui, owner);
    if (!manual && (!state.auto || (state.linked && profile === state.profile))) return;
    const saved = await api.save(profile, state.linked ? state.profile : null,
      () => active() && (manual || (!mediaHidden() && auto())));
    if (!active()) return;
    if (!saved) {
      await persist({ ...state, auto: false });
      if (active()) app.inform("同名配置文件已存在或已更新，请从备份恢复或重命名。");
      return;
    }
    await persist(snapshot(profile, ui, owner, true, true));
  }
  const timer = setInterval(() => {
    if (active() && auto() && !mediaHidden() && network().online) void run(() => backup(false), true);
  }, 180_000);
  async function apply(profile: PreferencesProfile, linked: boolean) {
    if (!active()) return;
    const before = app.ui();
    const next = restoreSettings(profile, before, owner);
    const changed = Object.fromEntries(Object.entries(next).filter(([key, value]) =>
      !samePreference(value, before[key as keyof InterfaceSettings])));
    await persist(snapshot(profile, next, owner, linked));
    if (active() && Object.keys(changed).length) app.setUi(changed);
  }
  return {
    name, auto, busy, active, run,
    dispose() { alive = false; clearInterval(timer); },
    list: api.keys,
    rename(next: string) {
      return run(async () => {
        const state = current();
        if (!next.trim() || next === state.profile.name) return;
        const profile = { ...updateProfile(state, app.ui(), owner), name: next, modifiedAt: Date.now() };
        await persist(snapshot(profile, app.ui(), owner, false, state.auto));
      });
    },
    toggle: () => run(() => auto() ? persist({ ...current(), auto: false }) : backup(true)),
    exportFile: () => run(async () => {
      const profile = updateProfile(current(), app.ui(), owner);
      await app.exportPreferences(profileFileName(profile), JSON.stringify(profile));
    }),
    importFile: (read: () => Promise<string | null>) => run(async () => {
      const text = await read();
      if (text === null || !active()) return;
      let profile: PreferencesProfile;
      try { profile = readProfile(JSON.parse(text.replace(/^\uFEFF/, ""))); }
      catch { throw new Error("配置文件格式无效。"); }
      await apply(profile, false);
    }),
    restore: (selected: string) => run(async () => {
      const profile = await api.get(selected);
      await apply(profile, profile.name === selected);
    }),
    remove: (selected: string, done: () => void) => run(async () => {
      await app.withDialog(api.remove(selected));
      if (!active()) return;
      done();
      if (stored?.profile.name === selected) await persist({ ...stored, linked: false, auto: false });
    }),
  };
}

const sessions = new WeakMap<AppModel, ReturnType<typeof createSession>>();
export function profileSession(app: AppModel) {
  return sessions.get(app)!;
}

export function installProfileBackup(app: AppModel) {
  let disposed = false;
  const identity = computed(() => app.auth() === "signedIn" && app.account() ?
    profileKey(app.origin(), app.account()!.id) : null);
  effect(() => {
    if (!identity() || disposed) return;
    const session = untracked(() => createSession(app, app.account()!.id));
    sessions.set(app, session);
    return () => { session.dispose(); sessions.delete(app); };
  });
  return () => { disposed = true; sessions.get(app)?.dispose(); sessions.delete(app); };
}
