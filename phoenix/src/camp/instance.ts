// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { CampError } from "./errors";
import { checkedNote } from "./model";
import type { CampEmoji, Note, User } from "./types";

export interface Advertisement {
  id: string; imageUrl: string; url: string; ratio: number;
  place: "square" | "horizontal" | "horizontal-big" | "vertical";
}
export interface InstanceDetails {
  bannerUrl?: string | null;
  maintainerName?: string | null;
  maintainerEmail?: string | null;
  inquiryUrl?: string | null;
  feedbackUrl?: string | null;
  repositoryUrl?: string | null;
  providesTarball?: boolean;
  serverRules?: string[];
  ads?: Advertisement[];
}
export type DetailedEmoji = CampEmoji & { isSensitive?: boolean; license?: string | null };
export type InviteCode = {
  id: string; code: string; used: boolean; expiresAt?: string | null; usedAt?: string | null; usedBy?: User | null;
};
export interface RoleInfo { id: string; name: string; description?: string; isExplorable: boolean; isPublic: boolean }
export interface Retention { createdAt: string; users: number; data: Record<string, number> }
export type Period = "day" | "hour";
export const chartNames = {
  users: "用户数量：增加/减少", "users-total": "用户总数", "active-users": "活跃用户数",
  notes: "帖子：增加/减少", "local-notes": "本地帖子量增减", "notes-total": "帖子总数",
  "drive-files": "文件总数增减", drive: "存储空间用量增减",
};
export type ChartName = keyof typeof chartNames;
export type Series = { label: string; values: number[]; color: string; line?: boolean };
type Counters = { inc: number[]; dec: number[]; total: number[] };
type Notes = { local: Counters & { diffs: { renote: number[]; reply: number[]; normal: number[]; withFile: number[] } } };
type Drive = { local: { incCount: number[]; decCount: number[]; incSize: number[]; decSize: number[] } };
type Active = Record<string, number[]>;
const mutedAds = { scope: ["client", "base"], key: "mutedAds" };
const diff = (inc: number[], dec: number[]) => inc.map((value, index) => value - (dec[index] || 0));

export function createInstance(call: <T>(endpoint: string, body?: object) => Promise<T>) {
  return {
    async details() {
      const { bannerUrl, maintainerName, maintainerEmail, inquiryUrl, feedbackUrl, repositoryUrl,
        providesTarball, serverRules, ads } = await call<InstanceDetails>("meta", { detail: true });
      return { bannerUrl, maintainerName, maintainerEmail, inquiryUrl, feedbackUrl, repositoryUrl,
        providesTarball, serverRules: serverRules ?? [], ads: ads ?? [] };
    },
    stats: () => call<{ originalUsersCount: number; originalNotesCount: number }>("stats"),
    emoji: (name: string) => call<DetailedEmoji>("emoji", { name }),
    async reduceAd(id: string) {
      const ids = await call<string[]>("i/registry/get", mutedAds).catch(e => {
        if (e instanceof CampError && e.code === "NO_SUCH_KEY") return [] as string[];
        throw e;
      });
      if (!Array.isArray(ids)) throw new CampError("BAD_RESPONSE");
      if (!ids.includes(id)) await call<void>("i/registry/set", { ...mutedAds, value: [...ids, id] });
    },
    invitations: (untilId?: string) => call<InviteCode[]>("invite/list", { limit: 10, ...(untilId ? { untilId } : {}) }),
    inviteLimit: async () => (await call<{ remaining: number | null }>("invite/limit")).remaining,
    createInvite: () => call<InviteCode>("invite/create"),
    deleteInvite: (inviteId: string) => call<void>("invite/delete", { inviteId }),
    role: (roleId: string) => call<RoleInfo>("roles/show", { roleId }),
    async roleNotes(roleId: string, untilId?: string, sinceId?: string) {
      const notes = await call<Note[]>("roles/notes", {
        roleId, limit: 15, ...(untilId ? { untilId } : {}), ...(sinceId ? { sinceId } : {}),
      });
      return notes.map(checkedNote).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    },
    foundTreasure: () => call<void>("i/claim-achievement", { name: "foundTreasure" }),
    retention: () => call<Retention[]>("retention"),
    async heatmap(src: "notes" | "active-users", weeks: number) {
      const body = { span: "day", limit: weeks * 7 };
      return src === "notes" ? (await call<Notes>("charts/notes", body)).local.inc :
        (await call<Active>("charts/active-users", body)).readWrite ?? [];
    },
    async chart(src: ChartName, span: Period): Promise<Series[]> {
      const body = { span, limit: 500 };
      if (src === "active-users") {
        const raw = await call<Active>("charts/active-users", body);
        const keys = [
          ["readWrite", "Read & Write", "#fe6919"], ["write", "Write", "#bde800"], ["read", "Read", "#008ffb"],
          ["registeredWithinWeek", "< Week", "#00e396"], ["registeredWithinMonth", "< Month", "#feb019"],
          ["registeredWithinYear", "< Year", "#ff4560"], ["registeredOutsideWeek", "> Week", "#feb019"],
          ["registeredOutsideMonth", "> Month", "#ff4560"], ["registeredOutsideYear", "> Year", "#e300db"],
        ];
        return keys.map(([key, label, color]) => ({ label, color, values: raw[key] ?? [] }))
          .filter(item => item.values.length);
      }
      if (src === "users" || src === "users-total") {
        const { local } = await call<{ local: Counters }>("charts/users", body);
        return [{ label: "Local", color: "#008ffb", values: src === "users" ? diff(local.inc, local.dec) : local.total }];
      }
      if (src === "drive-files" || src === "drive") {
        const { local } = await call<Drive>("charts/drive", body);
        const inc = src === "drive" ? local.incSize : local.incCount;
        const dec = src === "drive" ? local.decSize : local.decCount;
        return [
          { label: "All", color: "#888888", values: diff(inc, dec), line: true },
          { label: "Local +", color: "#00e396", values: inc },
          { label: "Local -", color: "#ff4560", values: dec.map(n => -n) },
        ];
      }
      const { local } = await call<Notes>("charts/notes", body);
      if (src === "notes-total") return [{ label: "Local", color: "#008ffb", values: local.total }];
      return [
        { label: "All", values: diff(local.inc, local.dec), color: "#888888", line: true },
        { label: "Renotes", values: local.diffs.renote, color: "#00e396" },
        { label: "Replies", values: local.diffs.reply, color: "#feb019" },
        { label: "Normal", values: local.diffs.normal, color: "#008ffb" },
        { label: "With file", values: local.diffs.withFile, color: "#e300db" },
      ];
    },
  };
}
