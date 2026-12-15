// SPDX-License-Identifier: Apache-2.0

import { signal, Storage } from "nsh";
import type { SessionVault, User } from "../camp/types";
import { createCredentials } from "../platform/vault";

type Entry = { profile: string; user: User };
type Directory = { active: string; entries: Entry[] };
type Index = Pick<typeof Storage, "getItem" | "setItem">;

export function newProfile() {
  return "account-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
}

function summary(user: User): User {
  const avatar = URL.parse(user.avatarUrl);
  const safe = avatar && !avatar.username && !avatar.password && ["http:", "https:"].includes(avatar.protocol);
  return { id: user.id, username: user.username, name: user.name ?? null,
    avatarUrl: safe ? avatar.origin + avatar.pathname : "" };
}

// The directory contains only public account cards. Credentials are never
// written to Storage, even if the platform keyring is temporarily unavailable.
export function createAccounts(origin: string, index: Index = Storage, store = createCredentials) {
  const key = JSON.stringify(["phoenix", new URL(origin).origin, "accounts"]);
  const records = signal<Entry[]>([]);
  const temporary = new Map<string, string>();
  let active = "default";
  let pending = Promise.resolve();

  function save() {
    const data: Directory = { active: temporary.has(active) ? newProfile() : active,
      entries: records().filter(e => !temporary.has(e.profile)) };
    const value = JSON.stringify(data);
    const write = pending.then(() => index.setItem(key, value));
    pending = write.catch(() => {});
    return write;
  }

  async function load() {
    const raw = await index.getItem(key);
    if (!raw) return;
    const data: Directory = JSON.parse(raw);
    const valid = (slot: string) => typeof slot === "string" && /^(default|account-[a-z0-9]+-[a-z0-9]+)$/.test(slot);
    if (!valid(data?.active) || !Array.isArray(data.entries)) throw new Error("无效的账户目录");
    active = data.active;
    const items = data.entries.filter(e => valid(e?.profile) && typeof e.user?.id === "string" &&
      typeof e.user.username === "string" && typeof e.user.avatarUrl === "string");
    records.set(items.map(e => ({ profile: e.profile, user: summary(e.user) })));
  }

  function forget(profile: string) {
    temporary.delete(profile);
    if (!records().some(e => e.profile === profile)) return Promise.resolve();
    records.update(all => all.filter(e => e.profile !== profile));
    return save();
  }

  function vault(profile: string): SessionVault {
    const secure = store(origin, profile);
    return {
      async load() { return temporary.get(profile) ?? await secure.load(); },
      async save(token) {
        try {
          await secure.save(token);
          temporary.delete(profile);
        } catch (e) {
          temporary.set(profile, token);
          throw e;
        }
      },
      async clear() {
        try { await secure.clear(); } finally { await forget(profile); }
      },
    };
  }

  async function remember(profile: string, me: User, select: boolean) {
    const user = summary(me);
    const entry = { profile, user };
    const prior = records().find(e => e.user.id === user.id);
    if (select) active = profile;
    const next = records().filter(e => e.profile !== profile || e.user.id === user.id);
    records.set(prior ? next.map(e => e === prior ? entry : e) : [...next, entry]);
    await save();
    if (prior && prior.profile !== profile) await vault(prior.profile).clear();
  }

  return {
    load, vault, remember,
    selected: () => active,
    accounts: () => records().map(e => e.user),
    profile: (id: string) => records().find(e => e.user.id === id)?.profile,
    transient: (profile: string) => temporary.has(profile),
    dispose() { temporary.clear(); },
  };
}
