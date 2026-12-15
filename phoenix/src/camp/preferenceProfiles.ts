// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { CampError } from "./errors";

interface Scope {
  server?: string | null;
  account?: string | null;
  device?: string | null;
}
export type PreferenceRecord = [Scope, unknown, { sync?: boolean }];
export interface PreferencesProfile {
  id: string;
  version: string;
  type: "main";
  modifiedAt: number;
  name: string;
  preferences: Record<string, PreferenceRecord[]>;
}

const scope = ["client", "preferences", "backups"];
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Preserve the complete Web profile, including fields from newer Web versions.
// Never turn an invalid response or a failed read into an empty backup.
export function readProfile(value: unknown): PreferencesProfile {
  if (!object(value) || !value.id || typeof value.id !== "string" || typeof value.version !== "string" ||
      value.type !== "main" || typeof value.name !== "string" || !Number.isSafeInteger(value.modifiedAt) ||
      !object(value.preferences) || !Object.values(value.preferences).every(records => Array.isArray(records) &&
        records.every(row => Array.isArray(row) && row.length === 3 && object(row[0]) && object(row[2]) &&
          ["server", "account", "device"].every(k => row[0][k] == null || typeof row[0][k] === "string") &&
          (row[2].sync == null || typeof row[2].sync === "boolean")))) {
    throw new Error("配置文件格式无效。");
  }
  return value as unknown as PreferencesProfile;
}

// Objects returned through PostgreSQL jsonb may have a different key order.
export function samePreference(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => samePreference(v, b[i]));
  return object(a) && object(b) && Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every(key => Object.prototype.hasOwnProperty.call(b, key) && samePreference(a[key], b[key]));
}

export function createPreferenceProfiles(call: <T>(endpoint: string, body?: object) => Promise<T>) {
  async function get(key: string) {
    return readProfile(await call<unknown>("i/registry/get", { scope, key }));
  }
  return {
    async keys() {
      const names = await call<string[]>("i/registry/keys", { scope });
      if (!Array.isArray(names) || names.some(name => typeof name !== "string" || !name)) throw new CampError("BAD_RESPONSE");
      return names;
    },
    get,
    remove: (key: string) => call<void>("i/registry/remove", { scope, key }),
    async save(value: PreferencesProfile, expected: PreferencesProfile | null, active: () => boolean) {
      const key = value.name;
      if (!key.trim()) throw new Error("需指定配置名以开启自动备份。");
      const remote = await get(key).catch(e => {
        if (e instanceof CampError && e.code === "NO_SUCH_KEY") return null;
        throw e;
      });
      if (!active()) throw new CampError("CANCELLED");
      if (samePreference(remote, value)) return true;
      if (!samePreference(remote, expected)) return false;
      await call<void>("i/registry/set", { scope, key, value });
      return true;
    },
  };
}

export type PreferenceProfilesApi = ReturnType<typeof createPreferenceProfiles>;
