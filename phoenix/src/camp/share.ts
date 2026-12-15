// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { CampError } from "./errors";
import { checkedNote } from "./model";
import type { DriveFile, Note, User, Visibility } from "./types";

export const visibilityOrder: Visibility[] = ["public", "home", "followers", "specified"];
export type ShareSeed = {
  text: string; visibility?: Visibility; visibleUserIds: string[]; files: DriveFile[];
  reply?: Note; quote?: Note;
};

export function shareText(params: URLSearchParams) {
  const title = params.get("title");
  const text = params.get("text");
  const url = params.get("url");
  let result = title ? "[ " + title + " ]\n" : "";
  if (title && text?.startsWith(title)) result += text.slice(title.length).trimStart();
  else if (text) result += text + "\n";
  if (url) result += URL.parse(url)?.href ?? url;
  return result.trim();
}

function localAccount(input: string, site: URL) {
  const parts = input.replace(/^@/, "").split("@");
  if (parts.length > 2 || !/^[a-zA-Z0-9_]+$/.test(parts[0]) ||
    (parts[1] && parts[1].toLowerCase() !== site.host.toLowerCase())) throw new Error("Not a user");
  return { username: parts[0], host: null };
}

function localPath(input: string, site: URL) {
  const url = URL.parse(input, site.origin);
  if (!url || url.origin !== site.origin || url.username || url.password) throw new Error("Not a user");
  return url.pathname.replace(/\/$/, "");
}

const list = (value: string | null) => [...new Set((value ?? "").split(",").filter(Boolean))];
const noteId = /^\/notes\/([a-zA-Z0-9_-]+)$/;
const userId = /^\/users\/([a-zA-Z0-9_-]+)$/;

// A pasted URL can list many people. Keep request concurrency bounded and
// preserve the requested order even when more than one response fails.
async function resolveItems<T>(values: string[], read: (value: string) => Promise<T>, active: () => boolean) {
  const results: T[] = [];
  for (let i = 0; i < values.length && active(); i += 4) {
    const batch = await Promise.allSettled(values.slice(i, i + 4).map(read));
    for (const item of batch) if (item.status === "fulfilled") results.push(item.value);
  }
  return results;
}

export function createShare(call: <T>(endpoint: string, body?: object) => Promise<T>) {
  async function user(query: { userId: string } | { username: string; host: null }) {
    const result = await call<User>("users/show", query);
    if (!result?.id || !result.username || result.host) throw new Error("Not a user");
    return result;
  }
  async function target(params: URLSearchParams, site: URL, kind: "reply" | "renote") {
    const id = params.get(kind + "Id");
    const uri = params.get(kind + "Uri");
    if (!id && !uri) return;
    const key = id || noteId.exec(localPath(uri!, site))?.[1];
    if (!key) throw new CampError("NO_SUCH_NOTE");
    const note = checkedNote(await call<Note>("notes/show", { noteId: key }));
    if (note.id !== key || note.isHidden || note.deletedAt) throw new CampError("NO_SUCH_NOTE");
    return note;
  }
  return {
    async lookup(input: string, origin: string): Promise<string> {
      const site = new URL(origin);
      let query: Parameters<typeof user>[0];
      if (/^https?:\/\//i.test(input) || input.startsWith("/")) {
        const path = localPath(input, site);
        const note = noteId.exec(path);
        if (note) return "/notes/" + note[1];
        const byId = userId.exec(path);
        if (byId) query = { userId: byId[1] };
        else if (path.startsWith("/@")) query = localAccount(decodeURIComponent(path.slice(1)), site);
        else throw new Error("Not a user");
      } else {
        query = localAccount(input.replace(/^acct:/, ""), site);
      }
      const result = await user(query);
      return "/@" + encodeURIComponent(result.username);
    },

    async prepare(path: string, origin: string, active = () => true): Promise<ShareSeed> {
      const site = new URL(origin);
      const params = new URL(path, site).searchParams;
      const visibility = visibilityOrder.find(v => v === params.get("visibility"));
      const seed: ShareSeed = { text: shareText(params), visibility, visibleUserIds: [], files: [] };
      if (visibility === "specified") {
        const byId = await resolveItems(list(params.get("visibleUserIds")), id => user({ userId: id }), active);
        const byName = await resolveItems(list(params.get("visibleAccts")),
          async name => user(localAccount(name, site)), active);
        seed.visibleUserIds = [...new Set([...byId, ...byName].map(person => person.id))];
      }
      if (active()) seed.reply = await target(params, site, "reply");
      if (active()) seed.quote = await target(params, site, "renote");
      const files = list(params.get("fileIds"));
      if (files.length > 16) throw new CampError("NO_SUCH_FILE");
      seed.files = await resolveItems(files, async fileId => {
        const file = await call<DriveFile>("drive/files/show", { fileId });
        if (!file?.url || file.id !== fileId) throw new CampError("NO_SUCH_FILE");
        return file;
      }, active);
      return seed;
    },
  };
}
export type ShareApi = ReturnType<typeof createShare>;
