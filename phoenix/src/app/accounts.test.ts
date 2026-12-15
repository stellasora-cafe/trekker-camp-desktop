// SPDX-License-Identifier: Apache-2.0

import { expect, test } from "nsh/test";
import { author } from "../../tests/fixtures";
import { createAccounts, newProfile } from "./accounts";

function createStores() {
  const directory = new Map<string, string>();
  const vault = new Map<string, string>();
  const index = {
    async getItem(key: string) { return directory.get(key) ?? null; },
    async setItem(key: string, data: string) { directory.set(key, data); },
  };
  const secure = (site: string, slot = "default") => {
    const key = site + "/" + slot;
    return {
      async load() { return vault.get(key) ?? null; },
      async save(data: string) { vault.set(key, data); },
      async clear() { vault.delete(key); },
    };
  };
  return { index, secure, serialized: () => JSON.stringify([...directory.values()]) };
}

const guide = { ...author, id: "guide", username: "trail", avatarUrl: "https://avatar.example.invalid/guide?sig=temporary" };
const site = "https://camp.example.invalid";

test("account selection survives restarts while credential, avatar query and private fields stay out of the directory", async () => {
  const storage = createStores();
  const first = createAccounts(site, storage.index, storage.secure);
  await first.load();
  expect(first.selected()).toBe("default");
  await first.vault("default").save("slot-one");
  await first.remember("default", author, true);
  const second = newProfile();
  await first.vault(second).save("slot-two");
  await first.remember(second, guide, false);
  expect(first.selected()).toBe("default");
  await first.remember(second, guide, true);
  expect(storage.serialized()).not.toContain("slot-");
  expect(storage.serialized()).not.toContain("temporary");
  expect(storage.serialized()).not.toContain("unreadNotificationsCount");
  const next = createAccounts(site, storage.index, storage.secure);
  await next.load();
  expect(next.selected()).toBe(second);
  expect(await next.vault(next.selected()).load()).toBe("slot-two");
  expect(next.accounts().map(u => u.id)).toEqual([author.id, guide.id]);
  const external = createAccounts("https://other.example.invalid", storage.index, storage.secure);
  await external.load();
  expect(external.accounts()).toHaveLength(0);
  await next.vault(second).clear();
  expect(next.accounts().map(u => u.id)).toEqual([author.id]);
  expect(await next.vault(second).load()).toBe(null);
  expect(await next.vault("default").load()).toBe("slot-one");
});

test("a temporarily locked device keeps additional credentials in memory only", async () => {
  const storage = createStores();
  const book = createAccounts(site, storage.index, (origin, profile) => ({
    ...storage.secure(origin, profile), async save() { throw new Error("locked"); },
  }));
  const slot = newProfile();
  await book.vault(slot).save("slot-temporary").catch(() => {});
  await book.remember(slot, guide, true);
  expect(book.transient(slot)).toBe(true);
  expect(await book.vault(slot).load()).toBe("slot-temporary");
  expect(storage.serialized()).not.toContain("guide");
  expect(storage.serialized()).not.toContain("slot-temporary");
  book.dispose();
  expect(await book.vault(slot).load()).toBe(null);
  const cold = createAccounts(site, storage.index, storage.secure);
  await cold.load();
  expect(cold.accounts()).toHaveLength(0);
  expect(cold.selected() !== slot).toBe(true);
});
