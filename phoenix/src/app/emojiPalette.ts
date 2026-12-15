// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { samePalettes, validPalettes, type Palette } from "../camp/emojiPalette";
import type { Account, CampEmoji, Note } from "../camp/types";
import type { AppModel } from "./model";

export interface EmojiPaletteSettings {
  palettes: Palette[];
  main: string | null;
  reaction: string | null;
  scale: number;
  width: number;
  height: number;
  style: "auto" | "popup" | "drawer";
  recent: string[];
  sync: boolean;
}

export function newPalette(emojis: string[] = []): Palette {
  return { id: Date.now().toString(36) + Math.random().toString(36).slice(2), name: "", emojis };
}

export function emojiPaletteSettings(value?: Partial<EmojiPaletteSettings>): EmojiPaletteSettings {
  const palettes = validPalettes(value?.palettes) ? value.palettes :
    [newPalette(["👍", "❤️", "😆", "🤔", "😮", "🎉", "💢", "😥", "😇", "🍮"])];
  const selected = (id?: string | null) => id && palettes.some(item => item.id === id) ? id : null;
  const size = (n: number | undefined, fallback: number, max: number) =>
    typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= max ? n : fallback;
  return {
    palettes, main: selected(value?.main), reaction: selected(value?.reaction),
    scale: size(value?.scale, 2, 5), width: size(value?.width, 2, 5), height: size(value?.height, 3, 4),
    style: value?.style === "drawer" || value?.style === "popup" ? value.style : "auto",
    recent: Array.isArray(value?.recent) ? value.recent.filter(item => typeof item === "string").slice(0, 32) : [],
    sync: value?.sync === true && palettes === value.palettes,
  };
}

export function selectedEmojis(value: EmojiPaletteSettings, reaction: boolean) {
  const id = reaction ? value.reaction : value.main;
  return (value.palettes.find(entry => entry.id === id) ?? value.palettes[0]).emojis;
}

export function insertEmojiAt(text: string, range: { start: number; end: number }, code: string) {
  const caret = range.start + code.length;
  return { text: text.slice(0, range.start) + code + text.slice(range.end), selection: { start: caret, end: caret } };
}

export function mergePalettes(local: Palette[], remote: Palette[]) {
  const merged = [...local];
  for (const item of remote) {
    const same = merged.find(entry => entry.id === item.id);
    if (!same) merged.push(item);
    else if (!samePalettes([same], [item])) return null;
  }
  return merged;
}

export function moveEmoji(rows: Palette[], from: string, index: number, to: string, position: number) {
  const source = rows.find(row => row.id === from);
  const dest = rows.find(row => row.id === to);
  if (!source || !dest || !source.emojis[index] || (source === dest && index === position)) return rows;
  const original = [...source.emojis];
  const [code] = original.splice(index, 1);
  const result = source === dest ? original : [...dest.emojis];
  result.splice(Math.max(0, position), 0, code);
  return rows.map(row => row.id === to ? { ...row, emojis: result } : row.id === from ? { ...row, emojis: original } : row);
}

export function canReactWith(emoji?: CampEmoji, note?: Note, account?: Account | null) {
  if (!note || !emoji) return true;
  const roles = emoji.roleIdsThatCanBeUsedThisEmojiAsReaction ?? [];
  const local = (note.user.host ?? null) === (account?.host ?? null) &&
    (note.renote?.user.host == null || note.renote.user.host === account?.host);
  return (!emoji.localOnly || local) && !(emoji.isSensitive &&
    (note.reactionAcceptance === "nonSensitiveOnly" || note.reactionAcceptance === "nonSensitiveOnlyForLocalLikeOnlyForRemote")) &&
    (!roles.length || !!account?.roles?.some(role => roles.includes(role.id)));
}

export function setPalette(app: AppModel, patch: Partial<EmojiPaletteSettings>) {
  app.setUi({ emojiPalette: emojiPaletteSettings({ ...app.ui().emojiPalette, ...patch }) });
}

export async function refreshPalettes(app: AppModel) {
  const before = app.ui().emojiPalette;
  const account = app.account()?.id;
  if (!before.sync || !account) return;
  const registry = app.paletteRegistry();
  const remote = await registry.get(new URL(app.origin()).host, account);
  const current = app.ui().emojiPalette;
  if (registry !== app.paletteRegistry() || account !== app.account()?.id || !current.sync || current.palettes !== before.palettes) return;
  if (remote && !samePalettes(current.palettes, remote)) setPalette(app, { palettes: remote });
}
