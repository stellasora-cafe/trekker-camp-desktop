// SPDX-License-Identifier: Apache-2.0

import type { App, OpenOptions, StubRequest, StubResponse } from "nsh/test";
import type { Account, Note } from "../src/camp";
import { LOCAL } from "../src/app/resources";

export const author: Account = {
  id: "camper", username: "traveller", name: "星野", avatarUrl: "", unreadNotificationsCount: 1,
};
export function post(index: number, extra: Partial<Note> = {}): Note {
  return {
    id: "n" + index, createdAt: new Date(1_790_000_000_000 + index * 1_000).toISOString(),
    userId: author.id, user: author, text: "营地手记 " + index + " · 一起去看星星吧",
    visibility: "public", reactionCount: 0, reactions: {}, repliesCount: 0, renoteCount: 0,
    ...extra,
  };
}

export function newNotesLayout(app: App, list = "timeline", prompt = "new-notes") {
  const feed = app.layout(list)!;
  const button = app.layout(prompt)!;
  const offsetX = button.x + button.width / 2 - feed.x - feed.width / 2;
  const gap = button.y - feed.y;
  if (Math.abs(offsetX) >= 1 || Math.abs(gap - 10) >= 1 || button.width >= feed.width / 2) {
    throw Error("New notes button is outside its timeline anchor: " + JSON.stringify({ feed, button }));
  }
  return { feed, button, offsetX, gap };
}

export function noticeLayout(app: App, id: string, width: number, top = 66) {
  const box = app.layout(id)!;
  const offsetX = box.x + box.width / 2 - width / 2;
  if (Math.abs(offsetX) >= 1 || Math.abs(box.y - top) >= 1 || box.width > width - 32) {
    throw Error("Notice outside its window anchor: " + JSON.stringify({ id, width, box, top }));
  }
  return { id, width, box, offsetX };
}

type Responder = StubResponse | ((req: StubRequest) => StubResponse);
export function launch(options: {
  platform?: "windows" | "linux" | "macos";
  width?: number;
  height?: number;
  scheme?: "light" | "dark";
  routes?: Record<string, Responder>;
  manifest?: StubResponse;
} = {}): OpenOptions {
  const row = post(80);
  const notes = Array.from({ length: 80 }, (_, index) => post(80 - index));
  const page = (req: StubRequest) => {
    const { untilId, limit } = JSON.parse(req.body || "{}");
    const start = untilId ? notes.findIndex(note => note.id === untilId) + 1 : 0;
    return { body: notes.slice(start, start + limit) };
  };
  const api: Record<string, Responder> = {
    "client-resources": { body: { revision: "1" } },
    meta: { body: { name: "旅人营地", maxNoteTextLength: 3000, disableRegistration: false } },
    stats: { body: { originalUsersCount: 4, originalNotesCount: 80 } },
    "notes/featured": { body: [] },
    "hashtags/trend": { body: [] },
    "charts/active-users": { body: { read: [42, 15, 12, 20, 0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36, 39, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 1] } },
    "client-auth/start": () => ({ body: {
      requestId: "demo", secret: "once", expiresAt: new Date(Date.now() + 120000).toISOString(),
      authorizeUrl: LOCAL + "/client-auth/demo",
    } }),
    "client-auth/check": { body: { status: "approved", i: "test-device", id: author.id } },
    i: { body: author },
    "i/client-sessions": { body: [{ isCurrent: true, kind: "desktop", id: "demo" }] },
    "i/revoke-client-session": { status: 204 },
    "i/notifications": { body: [{ id: "alert", type: "reply", note: row, user: author, createdAt: row.createdAt }] },
    "notifications/mark-all-as-read": { status: 204 },
    "notes/timeline": page, "notes/local-timeline": page,
    "notes/show": { body: row }, "notes/replies": { body: [post(81, { text: "明天出发！" })] },
    "notes/reactions/create": { status: 204 }, "notes/reactions/delete": { status: 204 },
    "notes/create": req => ({ body: { createdNote: post(82, JSON.parse(req.body || "{}")) } }),
    "drive/files/create": { body: {
      id: "image", type: "image/png", url: LOCAL + "/test.png", thumbnailUrl: null, name: "营地.png", isSensitive: false,
    } },
    ...options.routes,
  };
  api["i/notifications-grouped"] ??= api["i/notifications"];
  const network: Record<string, Responder> = {
    [LOCAL + "/_desktop/frontend/manifest.json"]: options.manifest ?? { body: { hostApi: 2 } },
  };
  for (const [key, value] of Object.entries(api)) network["POST " + LOCAL + "/api/client/" + key] = value;
  return {
    platform: options.platform ?? "windows",
    width: options.width ?? 1440, height: options.height ?? 900,
    colorScheme: options.scheme ?? "light", network, storage: { "phoenix.site": LOCAL },
  };
}
