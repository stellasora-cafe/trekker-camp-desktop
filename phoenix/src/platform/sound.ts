// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { AudioPlayer, Sound } from "nsh";
import type { DriveFile } from "../camp/types";

// Web utility/sound.ts, in the order used by the selector. Audio stays on the site.
export const soundNames = [
  "syuilo/n-aec", "syuilo/n-aec-4va", "syuilo/n-aec-4vb", "syuilo/n-aec-8va",
  "syuilo/n-aec-8vb", "syuilo/n-cea", "syuilo/n-cea-4va", "syuilo/n-cea-4vb",
  "syuilo/n-cea-8va", "syuilo/n-cea-8vb", "syuilo/n-eca", "syuilo/n-eca-4va",
  "syuilo/n-eca-4vb", "syuilo/n-eca-8va", "syuilo/n-eca-8vb", "syuilo/n-ea",
  "syuilo/n-ea-4va", "syuilo/n-ea-4vb", "syuilo/n-ea-8va", "syuilo/n-ea-8vb",
  "syuilo/n-ea-harmony", "syuilo/up", "syuilo/down", "syuilo/pope1",
  "syuilo/pope2", "syuilo/waon", "syuilo/popo", "syuilo/triple",
  "syuilo/bubble1", "syuilo/bubble2", "syuilo/poi1", "syuilo/poi2",
  "syuilo/pirori", "syuilo/pirori-wet", "syuilo/pirori-square-wet", "syuilo/square-pico",
  "syuilo/reverved", "syuilo/ryukyu", "syuilo/kick", "syuilo/snare",
  "syuilo/queue-jammed", "aisha/1", "aisha/2", "aisha/3",
  "noizenecio/kick_gaba1", "noizenecio/kick_gaba2", "noizenecio/kick_gaba3", "noizenecio/kick_gaba4",
  "noizenecio/kick_gaba5", "noizenecio/kick_gaba6", "noizenecio/kick_gaba7",
] as const;
export const soundEvents = ["noteMy", "note", "notification", "reaction", "chatMessage"] as const;
export type SoundEvent = typeof soundEvents[number];
type Builtin = typeof soundNames[number];
export interface SoundChoice {
  type: Builtin | "_driveFile_" | null;
  fileId?: string;
  volume: number;
}
export interface SoundSettings {
  notUseSound: boolean;
  useSoundOnlyWhenActive: boolean;
  masterVolume: number;
  on: Record<SoundEvent, SoundChoice>;
}

const defaults: Record<SoundEvent, Builtin> = {
  noteMy: "syuilo/n-cea-4va", note: "syuilo/n-aec", notification: "syuilo/n-ea",
  reaction: "syuilo/bubble2", chatMessage: "syuilo/waon",
};
const level = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;

export function normalizeSoundChoice(raw?: unknown, fallback: Builtin | null = null): SoundChoice {
  const entry = raw as Partial<SoundChoice> | undefined;
  const volume = level(entry?.volume, 1);
  if (entry?.type === "_driveFile_" && typeof entry.fileId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(entry.fileId)) {
    return { type: entry.type, fileId: entry.fileId, volume };
  }
  const type = entry?.type;
  return { type: type === null || (type && type !== "_driveFile_" && soundNames.includes(type)) ? type : fallback, volume };
}

export function soundSettings(raw?: unknown): SoundSettings {
  const prefs = raw as Partial<SoundSettings> | undefined;
  const on = {} as SoundSettings["on"];
  for (const event of soundEvents) on[event] = normalizeSoundChoice(prefs?.on?.[event], defaults[event]);
  return {
    notUseSound: prefs?.notUseSound === true,
    useSoundOnlyWhenActive: prefs?.useSoundOnlyWhenActive === true,
    masterVolume: level(prefs?.masterVolume, 0.5),
    on,
  };
}

interface Context {
  settings(): SoundSettings;
  hidden(): boolean;
  asset(path: string): string;
  file(id: string): Promise<DriveFile>;
}

export function createSoundEngine(ctx: Context) {
  const sounds = new Map<string, Sound>();
  const files = new Map<string, string>();
  let player: AudioPlayer | undefined;
  let generation = 0;
  let next = 0;

  function closePlayer() {
    player?.dispose();
    player = undefined;
  }

  function reset() {
    generation++;
    next = 0;
    closePlayer();
    for (const sound of sounds.values()) {
      sound.stop();
      sound.dispose();
    }
    sounds.clear();
    files.clear();
  }

  function volume(choice: SoundChoice) {
    const current = ctx.settings();
    return current.notUseSound || (current.useSoundOnlyWhenActive && ctx.hidden()) ? 0 : current.masterVolume * choice.volume;
  }

  async function builtin(name: Builtin, choice: SoundChoice, run: number) {
    const path = "/client-assets/sounds/" + name + ".mp3";
    const src = ctx.asset(path);
    if (!src) return false;
    // These Web tracks last 8.73s and 6.86s. NSH Sound is limited to 5s.
    if (name === "syuilo/queue-jammed" || name === "syuilo/reverved") return stream(src, choice, run);
    let sound = sounds.get(src);
    if (!sound?.duration) {
      sound?.dispose();
      sounds.delete(src);
      try {
        sound = await Sound.load(src);
      } catch (error) {
        // A later site revision can also replace a short sound with a long track.
        if (generation !== run || src !== ctx.asset(path) || (error as { code?: string })?.code !== "ERR_NSH_QUOTA_EXCEEDED") return false;
        return stream(src, choice, run);
      }
      if (generation !== run || src !== ctx.asset(path)) {
        sound.dispose();
        return false;
      }
      // Keep the five events plus the last preview. A resource revision changes the URL.
      if (sounds.size >= soundEvents.length + 1) {
        const first = sounds.keys().next().value!;
        sounds.get(first)!.dispose();
        sounds.delete(first);
      }
      sounds.set(src, sound);
    }
    const gain = volume(choice);
    if (gain) sound.play({ volume: gain });
    return true;
  }

  async function drive(id: string, choice: SoundChoice, run: number, selected?: DriveFile) {
    let src = files.get(id);
    if (!src) {
      const file = selected ?? await ctx.file(id);
      if (generation !== run || file.id !== id || !file.url || !file.type.startsWith("audio/")) return false;
      src = ctx.asset(file.url);
      if (!src) return false;
      if (files.size >= soundEvents.length + 1) files.delete(files.keys().next().value!);
      files.set(id, src);
    }
    const ok = await stream(src, choice, run);
    if (!ok && generation === run) files.delete(id);
    return ok;
  }

  async function stream(src: string, choice: SoundChoice, run: number) {
    const gain = volume(choice);
    if (!gain) return true;
    closePlayer();
    const current = player = new AudioPlayer(src, { volume: gain });
    const close = () => { if (player === current) closePlayer(); };
    current.on("end", close);
    current.on("error", close);
    try {
      await current.play();
      return generation === run;
    } catch {
      close();
      return false;
    }
  }

  async function play(choice: SoundChoice, event?: SoundEvent, selected?: DriveFile): Promise<boolean> {
    if (choice.type === null || Date.now() < next) return false;
    if (!volume(choice)) return true;
    const run = generation;
    next = Infinity;
    try {
      if (choice.type !== "_driveFile_") return await builtin(choice.type, choice, run);
      if (choice.fileId && await drive(choice.fileId, choice, run, selected).catch(() => false)) return true;
      if (!event || generation !== run || !volume(choice)) return false;
      return await builtin(defaults[event], choice, run);
    } catch {
      return false;
    } finally {
      if (generation === run) next = Date.now() + 25;
    }
  }
  return {
    play: (event: SoundEvent | SoundChoice) =>
      typeof event === "string" ? play(ctx.settings().on[event], event) : play(event),
    preview: (choice: SoundChoice, file?: DriveFile) => play(choice, undefined, file),
    reset,
  };
}
export type SoundEngine = ReturnType<typeof createSoundEngine>;
