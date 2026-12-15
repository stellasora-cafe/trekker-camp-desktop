// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import type { Account, Note } from "../camp/types";

type Filters = NonNullable<Account["mutedWords"]>;
const cache = new WeakMap<Filters, (string[] | RegExp)[]>();

// Match the soft mute in utility/check-word-mute.ts. A new account or a new
// filter list releases the compiled expressions with its original array.
function compiled(filters: Filters) {
  const existing = cache.get(filters);
  if (existing) return existing;
  const rules: (RegExp | string[])[] = [];
  for (const filter of filters) {
    if (Array.isArray(filter)) {
      const words = filter.filter(word => word !== "");
      if (words.length) rules.push(words);
    } else {
      const parts = /^\/(.+)\/(.*)$/.exec(filter);
      if (!parts) continue;
      try { rules.push(new RegExp(parts[1], parts[2])); } catch { continue; }
    }
  }
  cache.set(filters, rules);
  return rules;
}

export function isWordMuted(note: Note, account: Account | null): boolean {
  if (!account?.mutedWords?.length || note.userId === account.id) return false;
  const text = ((note.cw ?? "") + "\n" + (note.text ?? "")).trim();
  if (!text) return false;
  return compiled(account.mutedWords).some(rule => {
    if (Array.isArray(rule)) return rule.every(word => text.includes(word));
    rule.lastIndex = 0;
    return rule.test(text);
  });
}
