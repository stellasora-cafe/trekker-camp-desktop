// SPDX-License-Identifier: Apache-2.0

import { platform, Storage } from "nsh";
import process from "process";

// A pending encryption cannot overwrite a newer draft or undo a logout.
const pending = new Map<string, Promise<void>>();
const temporaryDrafts = new Map<string, string>();
const blockedSessions = new Set<string>();

function serialize<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const result = (pending.get(key) ?? Promise.resolve()).then(operation);
  const done = result.then(() => {}, () => {});
  pending.set(key, done);
  void done.then(() => {
    if (pending.get(key) === done) pending.delete(key);
  });
  return result;
}

function protectedStore<T>(origin: string, profile: string, slot: string[]) {
  const site = new URL(origin);
  if (!["https:", "http:"].includes(site.protocol)) throw new Error("站点地址无效");
  const key = JSON.stringify(["phoenix", site.origin, profile, ...slot]);
  const block = slot[0] === "session" ? JSON.stringify(["phoenix", site.origin, profile, "skipRestore"]) : null;
  const desktop = ["windows", "macos", "linux"].includes(platform.os);
  async function unblock() {
    if (!block) return;
    if (blockedSessions.has(block) || await Storage.getItem(block) === "1") await Storage.removeItem(block);
    blockedSessions.delete(block);
  }
  return {
    load(): Promise<T | null> {
      return serialize(key, async () => {
        const temporary = temporaryDrafts.get(key);
        if (temporary !== undefined) return JSON.parse(temporary) as T;
        if (!desktop || !process.dataDir) return null;
        if (block && (blockedSessions.has(block) || await Storage.getItem(block) === "1")) return null;
        const { PhoenixVault } = await import("phoenix-native");
        const entry = await PhoenixVault.load(key);
        return entry === null ? null : JSON.parse(entry) as T;
      });
    },
    save(value: T): Promise<void> {
      const data = JSON.stringify(value);
      return serialize(key, async () => {
        try {
          if (!desktop) throw new Error("当前平台仅支持临时登录");
          if (!process.dataDir) throw new Error("本机数据目录不可用");
          const { PhoenixVault } = await import("phoenix-native");
          await PhoenixVault.save(key, data);
          await unblock();
          temporaryDrafts.delete(key);
        } catch (error) {
          // Keep the latest draft usable in memory. Reject so the composer
          // reports temporary storage and can guard against losing it on quit.
          if (slot[0] === "draft" && platform.os !== "windows") temporaryDrafts.set(key, data);
          throw error;
        }
      });
    },
    clear(): Promise<void> {
      return serialize(key, async () => {
        if (desktop && process.dataDir) {
          try {
            const { PhoenixVault } = await import("phoenix-native");
            await PhoenixVault.clear(key);
          } catch (error) {
            // A locked file may remain readable. Never restore a rejected login.
            // The ordinary store receives only the block flag, never the token.
            if (block) {
              blockedSessions.add(block);
              await Storage.setItem(block, "1").catch(() => {});
            }
            throw error;
          }
          await unblock();
        }
        temporaryDrafts.delete(key);
      });
    },
  };
}

export function createCredentials(origin: string, profile = "default") {
  return protectedStore<string>(origin, profile, ["session"]);
}

export function createDraftStore<T>(origin: string, userId: string, profile = "default") {
  if (!userId) throw new Error("草稿需要登录账号");
  return protectedStore<T>(origin, profile, ["draft", userId]);
}
