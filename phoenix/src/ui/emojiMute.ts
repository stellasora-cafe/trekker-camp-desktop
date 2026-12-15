// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { context, signal } from "nsh";

function key(code: string, host?: string | null) {
  // The Web palette sends VS16 while existing heart reactions may omit it.
  if (code === "❤️") return "❤";
  if (!code.startsWith(":") || !code.endsWith(":")) return code;
  const name = code.slice(1, -1);
  if (name.endsWith("@.")) return ":" + name.slice(0, -2) + ":";
  return host && host !== "." && !name.includes("@") ? ":" + name + "@" + host + ":" : code;
}

export function createEmojiMute(save: () => void) {
  const muted = signal<ReadonlySet<string>>(new Set());
  const pending = signal("");
  return {
    has: (code: string, host?: string | null) => muted().has(key(code, host)),
    toggle(code: string, host?: string | null) { pending.set(key(code, host)); },
    question() {
      const name = pending();
      if (!name) return "";
      return muted().has(name) ? "取消对" + name + "的隐藏" : "隐藏" + name;
    },
    cancel() { pending.set(""); },
    confirm() {
      const name = pending();
      if (!name) return;
      pending.set("");
      const next = new Set(muted());
      if (!next.delete(name)) next.add(name);
      muted.set(next);
      save();
    },
    restore(codes: string[]) {
      pending.set("");
      muted.set(new Set(codes.map(code => key(code))));
    },
    values: () => Array.from(muted()),
  };
}

export type EmojiMuteStore = ReturnType<typeof createEmojiMute>;
export const EmojiMute = context<EmojiMuteStore | null>(null);
