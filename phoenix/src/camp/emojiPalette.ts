// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { CampError } from "./errors";

export interface Palette { id: string; name: string; emojis: string[] }
type Scope = { server?: string | null; account?: string | null; device?: string | null };
type RecordEntry = [Scope, unknown];
const key = { scope: ["client", "preferences", "sync"], key: "default:emojiPalettes" };

export function validPalettes(value: unknown): value is Palette[] {
  return Array.isArray(value) && value.length > 0 && value.every(item =>
    typeof item?.id === "string" && item.id && typeof item.name === "string" &&
    Array.isArray(item.emojis) && item.emojis.every((code: unknown) => typeof code === "string")) &&
    new Set(value.map(item => item.id)).size === value.length;
}

export function samePalettes(a: Palette[] | null, b: Palette[] | null) {
  if (a === b) return true;
  return !!a && !!b && a.length === b.length && a.every(({ id, name, emojis }, i) =>
    id === b[i].id && name === b[i].name && emojis.length === b[i].emojis.length &&
    emojis.every((code, index) => code === b[i].emojis[index]));
}

// Web stores a list of [scope, value] pairs under one registry key. The
// authenticated account's override wins, then its server-wide preference.
export function createPaletteRegistry(call: <T>(endpoint: string, body?: object) => Promise<T>) {
  async function load(server: string, account: string) {
    const entries: RecordEntry[] = await call<RecordEntry[]>("i/registry/get", key).catch(e => {
      if (e instanceof CampError && e.code === "NO_SUCH_KEY") return [];
      throw e;
    });
    if (!Array.isArray(entries) || entries.some(pair =>
      !Array.isArray(pair) || pair.length !== 2 || !pair[0] || typeof pair[0] !== "object")) throw new CampError("BAD_RESPONSE");
    const target = (owner: string | null) => entries.findIndex(([scope]) =>
      scope.server === server && (scope.account ?? null) === owner && scope.device == null);
    const override = target(account);
    const index = override < 0 ? target(null) : override;
    const palettes = index < 0 ? null : entries[index][1];
    if (index >= 0 && !validPalettes(palettes)) throw new CampError("BAD_RESPONSE");
    return { palettes: palettes as Palette[] | null, entries, index };
  }

  return {
    async get(server: string, account: string) {
      return (await load(server, account)).palettes;
    },
    async save(server: string, account: string, expected: Palette[] | null, next: Palette[],
      waitFor?: (request: Promise<void>) => Promise<void>) {
      const { palettes, entries, index } = await load(server, account);
      if (samePalettes(palettes, next)) return { saved: true as const };
      if (!samePalettes(palettes, expected)) return { saved: false as const, remote: palettes };
      if (index < 0) entries.push([{ server }, next]);
      else entries[index] = [entries[index][0], next];
      const request = call<void>("i/registry/set", { ...key, value: entries });
      await (waitFor ? waitFor(request) : request);
      return { saved: true as const };
    },
  };
}
