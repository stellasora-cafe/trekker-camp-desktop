// SPDX-License-Identifier: Apache-2.0

import { expect, open, test, type App } from "nsh/test";
import { author, launch, post } from "../../tests/fixtures";
import { LOCAL } from "../app/resources";
import { createRooms, fitsRoom, type Target } from "../camp/rooms";
import type { User } from "../camp/types";
import { roomsTitle, uploadLimits } from "./Rooms";

const requests = (app: App, path: string) => app.requests().filter(r => r.url.endsWith("/api/client/" + path));
const body = (app: App, path: string) => JSON.parse(requests(app, path).at(-1)!.body || "{}");
const peer: User = { id: "guide", name: "向导", username: "guide", avatarUrl: "" };
const visitor = { ...peer, id: "visitor", name: "旅伴", username: "visitor" };
const room = { id: "hike", name: "夜间徒步", protocolVersion: 0 };
const target: Target = { id: room.id, kind: "room" };
const photo = (id: string) => ({
  id, type: "image/png", name: id + ".png", url: LOCAL + "/" + id + ".png", thumbnailUrl: null, isSensitive: false,
});
const message = (n: number) => ({
  id: "msg" + n, createdAt: new Date(1790000000000 + n * 1000).toISOString(),
  text: "山间消息 " + n, fromUserId: peer.id, fromUser: peer, toRoomId: room.id, encryptionVersion: 0,
});
const direct = {
  ...message(31), toRoomId: null, toUserId: author.id, toUser: author,
  encryptionVersion: 1, wire: "sensitive-frame", text: "forbidden", file: photo("secret"),
};
const pending = {
  ...message(32), fromUserId: visitor.id, fromUser: visitor, toRoomId: null,
  toUserId: author.id, toUser: author, kind: "request", text: "一起看星星吗",
};
const roomPost = "chat/messages/create-to-room";
const timeline = "chat/messages/room-timeline";
type Routes = NonNullable<Parameters<typeof launch>[0]>["routes"];
async function signedIn(route: string, routes: Routes, width = 900) {
  const app = await open("../../App.tsx", { ...launch({ width, routes }), reducedMotion: true });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-" + route);
  return app;
}
const history: Routes = {
  "chat/history": req => {
    const data = JSON.parse(req.body || "{}");
    return { body: data.room ? [{ ...message(30), toRoom: room, isRead: false }] : data.requests ? [pending] : [direct] };
  },
  "chat/rooms/show": { body: room },
  "users/show": req => ({ body: JSON.parse(req.body || "{}").userId === visitor.id ? visitor : peer }),
  "chat/messages/user-timeline": req => ({ body: [JSON.parse(req.body || "{}").userId === visitor.id ? pending : direct] }),
  [timeline]: { body: [message(30)] },
};

test("rooms accept only camp paths and strip encrypted or mismatched message content", async () => {
  expect(roomsTitle("/my/drive")).toBe("网盘");
  expect(roomsTitle("/my/drive/folder/trip")).toBe("网盘");
  expect(roomsTitle("/my/drive/file/map")).toBe("文件信息");
  expect(roomsTitle("/my/drive/map")).toBeUndefined();
  expect(roomsTitle("/chat/messages/message1")).toBe("心链");
  for (const path of ["/chat", "/chat/room/hike", "/chat/user/guide"]) expect(roomsTitle(path)).toBe("心链");
  for (const path of ["//outside/room", "/chat/user/", "/chat/room/../bad", "/chat/user/%2F", "/my/drive?x"]) {
    expect(roomsTitle(path)).toBeUndefined();
  }
  const api = createRooms(async <T>(endpoint: string) => (endpoint === "users/show" ? peer : [direct]) as T);
  const dm: Target = { kind: "user", id: peer.id };
  const view = await api.thread(author.id, dm);
  expect(view.writable).toBe(false);
  expect(view.rows[0].locked).toBe(true);
  expect(/sensitive-frame|forbidden|secret/.test(JSON.stringify(view))).toBe(false);
  let rejected = false;
  try { await api.thread("different", dm); } catch { rejected = true; }
  expect(rejected).toBe(true);
});

test("a full page of Heartlink controls and tombstones retains the raw cursor without exposing content", async () => {
  const controls = Array.from({ length: 21 }, (_, i) => ({
    ...direct, id: "event" + i, itemType: i % 2 ? "control" : "tombstone", wire: i % 2 ? direct.wire : null,
  }));
  const api = createRooms(async <T>(endpoint: string) => (endpoint === "users/show" ? peer : controls) as T);
  const view = await api.thread(author.id, { kind: "user", id: peer.id });
  expect(view.rows).toHaveLength(0);
  expect(view.next).toBe("event19");
  expect(view.writable).toBe(false);
});

test("outbound chat checks room ownership, device protocol and page lifetime before dispatch", async () => {
  expect(fitsRoom("星".repeat(1012))).toBe(true);
  expect(fitsRoom("星".repeat(1012) + "a")).toBe(false);
  expect(fitsRoom("🌠".repeat(759))).toBe(true);
  expect(fitsRoom("🌠".repeat(760))).toBe(false);
  const calls: string[] = [];
  let active = true;
  const api = createRooms(async <T>(endpoint: string) => {
    calls.push(endpoint);
    active = false;
    return room as T;
  });
  const dm: Target = { kind: "user", id: peer.id };
  for (const recipient of [dm, target]) {
    let refused = false;
    try { await api.send(author.id, recipient, "不要越过身份边界", () => active); } catch { refused = true; }
    expect(refused).toBe(true);
  }
  expect(calls).toEqual(["chat/rooms/show"]);
  for (const version of [undefined, 1, 2]) {
    const guarded = createRooms(async <T>(endpoint: string) => {
      calls.push(endpoint);
      return { ...room, protocolVersion: version } as T;
    });
    expect(await guarded.send(author.id, target, "仅限普通群", () => true)).toBeNull();
  }
  expect(calls.filter(e => e !== "chat/rooms/show")).toHaveLength(0);
});

test("drive paging keeps the last visible cursor and multipart uploads target only the chosen folder", async () => {
  const folders: (string | null)[] = [];
  const api = createRooms(async <T>(endpoint: string, body?: object) => {
    if (endpoint === "drive/files/create") {
      const form = body as FormData;
      folders.push(form.get("folderId") as string | null);
      expect((form.get("file") as File).name).toBe("guide.txt");
      return photo("guide") as T;
    }
    return Array.from({ length: 31 }, (_, i) => photo("item" + i)) as T;
  });
  const data = await api.files(null);
  expect(data.rows).toHaveLength(30);
  expect(data.next).toBe("item29");
  expect((await api.folders("parent")).next).toBe("item29");
  const file = new File(["text"], "guide.txt", { type: "text/plain" });
  await api.upload("parent", file);
  await api.upload(null, file);
  expect(folders).toEqual(["parent", null]);
});

test("drive retries, enters a folder, previews a sensitive image, uploads and returns to root", async () => {
  let failed = false;
  let uploaded = false;
  const app = await signedIn("drive", {
    "drive/folders": req => ({ body: JSON.parse(req.body || "{}").folderId ? [] : [{ id: "summit", name: "山顶" }] }),
    "drive/files": req => {
      if (!failed) { failed = true; return { status: 503, body: { error: { code: "NETWORK" } } }; }
      const folder = JSON.parse(req.body || "{}").folderId;
      return { body: folder ? [uploaded ? photo("sent") : { ...photo("horizon"), isSensitive: true }] : [] };
    },
    "drive/files/create": () => { uploaded = true; return { body: { ...photo("sent"), folderId: "summit" } }; },
  });
  await app.waitFor("drive-files-retry");
  await app.press("drive-files-retry");
  await app.waitFor("drive-folder-summit");
  await app.press("drive-folder-summit");
  await app.waitFor("drive-media-horizon");
  expect(body(app, "drive/files").folderId).toBe("summit");
  expect(body(app, "drive/folders").folderId).toBe("summit");
  expect(app.requests().some(r => r.url.endsWith("/horizon.png"))).toBe(false);
  await app.press("drive-media-horizon");
  await app.press("drive-media-horizon");
  await app.waitFor("关闭图片");
  await app.keyboard.press("Escape");
  app.onPick(() => null);
  await app.press("drive-upload");
  expect(requests(app, "drive/files/create")).toHaveLength(0);
  app.onPick(() => [{ name: "guide.txt", data: new Uint8Array([65, 66, 67]) }]);
  await app.press("drive-upload");
  await app.waitFor("drive-media-sent");
  expect(app.shows("drive-error")).toBe(false);
  expect(app.shows("上传成功")).toBe(false);
  expect(requests(app, "drive/files/create")).toHaveLength(1);
  await app.press("drive-up");
  await app.waitFor("drive-folder-summit");
  expect(body(app, "drive/files").folderId).toBeNull();
  expect(app.shows("drive-media-sent")).toBe(false);
});

test("DM requests never expose envelopes, fetch protected files or send plain text", async () => {
  const app = await signedIn("chat", history, 1440);
  await app.waitFor("chat-requests");
  await app.press("chat-requests");
  await app.waitFor("chat-user-visitor");
  await app.press("chat-user-visitor");
  await app.waitFor("一起看星星吗");
  expect(app.shows("chat-input")).toBe(false);
  await app.press("chat-back");
  await app.waitFor("chat-user-guide");
  await app.press("chat-user-guide");
  await app.waitFor("chat-unlock");
  expect(app.shows("chat-input")).toBe(false);
  expect(app.shows("forbidden")).toBe(false);
  expect(app.requests().some(r => r.url.endsWith("/secret.png"))).toBe(false);
  await app.press("chat-unlock");
  await app.waitUntil(() => app.openedUrls().includes(LOCAL + "/chat/user/guide"));
  expect(requests(app, "chat/messages/create-to-user")).toHaveLength(0);
  expect(requests(app, "heartlink/dm/request")).toHaveLength(0);
});

test("chat pages older messages, resumes on foreground and sends once only after an explicit press", async () => {
  const messages = Array.from({ length: 21 }, (_, i) => message(30 - i));
  const app = await signedIn("chat", {
    ...history,
    [timeline]: req => {
      const { untilId, limit } = JSON.parse(req.body || "{}");
      const start = untilId ? messages.findIndex(item => item.id === untilId) + 1 : 0;
      return { body: messages.slice(start, start + limit) };
    },
    [roomPost]: req => {
      const sent = { ...message(33), fromUser: author, fromUserId: author.id, text: JSON.parse(req.body || "{}").text };
      messages.unshift(sent);
      return { body: sent };
    },
  });
  await app.waitFor("chat-room-hike");
  await app.press("chat-room-hike");
  await app.waitFor("chat-input");
  await app.press("chat-next");
  await app.waitFor("chat-message-msg10");
  expect(body(app, timeline).untilId).toBe("msg11");
  expect(app.layout("chat-message-msg30")).toBeNull();
  await app.press("chat-latest");
  await app.waitUntil(() => !body(app, timeline).untilId);
  await app.setLifecycle("background");
  messages.unshift(message(32));
  await app.setLifecycle("active");
  await app.waitUntil(() => !!app.layout("chat-message-msg32") || app.shows("chat-latest"));
  if (app.shows("chat-latest")) await app.press("chat-latest");
  await app.waitUntil(() => !!app.layout("chat-message-msg32"));
  await app.type("chat-input", "看星星");
  await app.compose("chat-input", "xing");
  await app.keyboard.press("Ctrl+Enter");
  await app.compose("chat-input", "");
  expect(requests(app, roomPost)).toHaveLength(0);
  await app.press("chat-send");
  await app.waitUntil(() => !!app.layout("chat-message-msg33"));
  expect(body(app, roomPost)).toEqual({ toRoomId: room.id, text: "看星星" });
  expect(app.value("chat-input")).toBe("");
  expect(requests(app, roomPost)).toHaveLength(1);
});

test("a protocol upgrade between reading and pressing send closes the plain input without posting", async () => {
  let upgraded = false;
  const app = await signedIn("chat", {
    ...history,
    "chat/rooms/show": () => ({ body: { ...room, protocolVersion: upgraded ? 1 : 0 } }),
  });
  await app.waitFor("chat-room-hike");
  await app.press("chat-room-hike");
  await app.waitFor("chat-input");
  await app.type("chat-input", "仅限旧协议");
  upgraded = true;
  await app.press("chat-send");
  await app.waitFor("chat-unlock");
  expect(app.shows("chat-input")).toBe(false);
  expect(app.value("chat-unsent")).toBe("仅限旧协议");
  expect(requests(app, roomPost)).toHaveLength(0);
});

test("only a focused writable room accepts Ctrl+Enter and the UTF-8 limit preserves long drafts", async () => {
  const app = await signedIn("chat", {
    ...history,
    [roomPost]: req => ({ body: {
      ...message(34), text: JSON.parse(req.body || "{}").text, fromUserId: author.id, fromUser: author,
    } }),
  });
  await app.waitFor("chat-room-hike");
  await app.press("chat-room-hike");
  await app.waitFor("chat-input");
  const large = "星".repeat(1013);
  await app.paste("chat-input", { text: large });
  expect(app.shows("消息过长")).toBe(false);
  await app.keyboard.press("Ctrl+Enter");
  await app.waitFor("消息过长");
  expect(app.value("chat-input")).toBe(large);
  expect(requests(app, roomPost)).toHaveLength(0);
  await app.clear("chat-input");
  expect(app.shows("消息过长")).toBe(false);
  await app.type("chat-input", "第一行");
  await app.keyboard.press("Enter");
  await app.type("chat-input", "第二行");
  expect(requests(app, roomPost)).toHaveLength(0);
  await app.keyboard.press("Ctrl+Enter");
  await app.waitUntil(() => requests(app, roomPost).length > 0);
  expect(body(app, roomPost)).toEqual({ toRoomId: room.id, text: "第一行\n第二行" });
  expect(requests(app, roomPost)).toHaveLength(1);
});

test("chat Enter preference keeps IME and modified Enter from sending and shows only other senders", async () => {
  const options = launch({ width: 900, routes: {
    ...history,
    [timeline]: { body: [{ ...message(31), fromUserId: author.id, fromUser: author }, message(30)] },
    [roomPost]: req => ({ body: {
      ...message(32), fromUserId: author.id, fromUser: author, text: JSON.parse(req.body || "{}").text,
    } }),
  } });
  const key = JSON.stringify(["phoenix", LOCAL, "desktop", author.id]);
  const ui = { chatSendOnEnter: true, chatShowSenderName: true, sounds: { notUseSound: true } };
  const app = await open("../../App.tsx", {
    ...options, reducedMotion: true, storage: { ...options.storage, [key]: JSON.stringify({ ui }) },
  });
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-chat");
  await app.waitFor("chat-room-hike");
  await app.press("chat-room-hike");
  await app.waitFor("chat-input");
  await app.waitFor("chat-sender-msg30");
  expect(app.shows("chat-sender-msg31")).toBe(false);
  await app.type("chat-input", "候选");
  await app.compose("chat-input", "ni");
  await app.keyboard.press("Enter");
  await app.compose("chat-input", "");
  await app.wait(40);
  await app.keyboard.press("Ctrl+Enter");
  expect(requests(app, roomPost)).toHaveLength(0);
  await app.clear("chat-input");
  await app.type("chat-input", "第一行");
  await app.keyboard.press("Shift+Enter");
  await app.type("chat-input", "第二行");
  expect(requests(app, roomPost)).toHaveLength(0);
  await app.keyboard.press("Enter");
  await app.waitUntil(() => requests(app, roomPost).length > 0);
  expect(body(app, roomPost)).toEqual({ toRoomId: room.id, text: "第一行\n第二行" });
  expect(requests(app, roomPost)).toHaveLength(1);
});

test("chat policy keeps a read-only member out of the plain room editor", async () => {
  const app = await signedIn("chat", {
    ...history, i: { body: { ...author, policies: { ltlAvailable: true, chatAvailability: "readonly" } } },
  });
  await app.waitFor("chat-room-hike");
  await app.press("chat-room-hike");
  await app.waitFor("此服务器或者账户内的心链为只读。无法发布新信息或创建及加入群聊。");
  expect(app.shows("chat-unlock")).toBe(false);
  expect(app.shows("chat-message-msg30")).toBe(true);
  expect(app.shows("chat-sender-msg30")).toBe(false);
  expect(app.shows("chat-input")).toBe(false);
  expect(requests(app, roomPost)).toHaveLength(0);
});

test("a revoked desktop session during room preflight never dispatches text or retains its view", async () => {
  let revoked = false;
  const app = await signedIn("chat", {
    ...history,
    "chat/rooms/show": () => revoked ? { status: 401, body: {} } : { body: room },
  });
  await app.waitFor("chat-room-hike");
  await app.press("chat-room-hike");
  await app.waitFor("chat-input");
  await app.type("chat-input", "旧账号");
  revoked = true;
  await app.press("chat-send");
  await app.waitFor("login");
  expect(app.layout("chat-input")).toBeNull();
  expect(requests(app, roomPost)).toHaveLength(0);
});

test("an uncertain write keeps its text through the composer overlay and never auto-retries", async () => {
  const app = await signedIn("chat", {
    ...history, [roomPost]: { status: 503, body: { error: { code: "NETWORK" } } },
  });
  await app.waitFor("chat-room-hike");
  await app.press("chat-room-hike");
  await app.waitFor("chat-input");
  await app.type("chat-input", "上山前再看一次");
  await app.press("chat-send");
  await app.waitFor("网络连接异常，请稍后重试。");
  await app.press("nav-compose");
  await app.waitFor("post-text");
  await app.keyboard.press("Escape");
  await app.waitFor("chat-input");
  expect(app.value("chat-input")).toBe("上山前再看一次");
  expect(requests(app, roomPost)).toHaveLength(1);
});

test("drive validates names, role upload limits, selection counts and stale destinations before requests", async () => {
  const calls: string[] = [];
  const api = createRooms(async <T>(endpoint: string) => {
    calls.push(endpoint);
    return { id: "archive", name: "归档" } as T;
  });
  expect(uploadLimits(128)).toEqual({ limit: 4, maxSize: 128 * 1048576 });
  expect(uploadLimits(2000)).toEqual({ limit: 1, maxSize: 512 * 1048576 });
  for (const invalid of [0, -1, NaN, Infinity, undefined]) expect(uploadLimits(invalid)).toEqual(uploadLimits(30));
  for (const work of [
    () => api.rename("file", "file1", "a../b"),
    () => api.createFolder(null, "  "),
    () => api.rename("folder", "archive", "a".repeat(201)),
    () => api.moveFolder("archive", "archive"),
    () => api.moveFiles([], null),
    () => api.moveFiles(["f", "f"], null),
    () => api.moveFiles(Array.from({ length: 101 }, (_, i) => "file" + i), "archive"),
  ]) {
    let failed = false;
    try { await work(); } catch { failed = true; }
    expect(failed).toBe(true);
  }
  expect(calls).toHaveLength(0);
  await api.moveFiles(Array.from({ length: 100 }, (_, i) => "file" + i), null);
  expect(calls).toEqual(["drive/files/move-bulk"]);
});

test("drive bulk move preserves selection on cancel and waits for a destination confirmation", async () => {
  let moved = false;
  const app = await signedIn("drive", {
    "drive/folders": req => ({ body: JSON.parse(req.body || "{}").folderId ? [] : [{ id: "summit", name: "山顶" }] }),
    "drive/files": req => ({ body: !!JSON.parse(req.body || "{}").folderId === moved
      ? [photo("a"), { ...photo("b"), isSensitive: true }] : [] }),
    "drive/files/move-bulk": () => { moved = true; return { status: 204 }; },
  }, 1440);
  await app.waitFor("drive-media-a");
  await app.press("drive-select");
  await app.press("drive-page-all");
  await app.waitFor("2/100");
  expect(app.requests().some(r => r.url.endsWith("/b.png"))).toBe(false);
  await app.press("drive-move");
  await app.waitFor("drive-target-summit");
  await app.press("drive-cancel");
  expect(requests(app, "drive/files/move-bulk")).toHaveLength(0);
  await app.press("drive-move");
  await app.waitFor("drive-target-summit");
  await app.press("drive-target-summit");
  await app.waitFor("此文件夹为空");
  expect(requests(app, "drive/files/move-bulk")).toHaveLength(0);
  await app.press("drive-ok");
  await app.waitUntil(() => !app.shows("drive-dialog"));
  expect(requests(app, "drive/files/move-bulk")).toHaveLength(1);
  expect(app.shows("移动完成")).toBe(false);
  expect(body(app, "drive/files/move-bulk")).toEqual({ fileIds: ["a", "b"], folderId: "summit" });
  await app.waitFor("drive-folder-summit");
  await app.waitUntil(() => !app.shows("waiting-dialog"));
  await app.press("drive-folder-summit");
  await app.waitFor("drive-media-b");
});

async function replaceName(app: App, name: string) {
  await app.waitFor("drive-name");
  await app.clear("drive-name");
  await app.type("drive-name", name);
  await app.press("drive-ok");
}

test("drive creates a folder and renames its file and the folder in narrow navigation", async () => {
  let folderName = "";
  let fileName = "intro.png";
  const app = await signedIn("drive", {
    "drive/folders": req => ({ body: !folderName || JSON.parse(req.body || "{}").folderId ? [] : [{ id: "trip", name: folderName }] }),
    "drive/files": req => ({ body: JSON.parse(req.body || "{}").folderId ? [{ ...photo("intro"), name: fileName }] : [] }),
    "drive/folders/create": req => {
      folderName = JSON.parse(req.body || "{}").name;
      return { body: { id: "trip", name: folderName } };
    },
    "drive/folders/update": req => {
      folderName = JSON.parse(req.body || "{}").name;
      return { body: { id: "trip", name: folderName } };
    },
    "drive/files/update": req => {
      fileName = JSON.parse(req.body || "{}").name;
      return { body: { ...photo("intro"), name: fileName } };
    },
  });
  await app.waitFor("drive-menu");
  await app.press("drive-menu");
  await app.waitFor("drive-create");
  await app.press("drive-create");
  await app.waitFor("drive-name");
  await app.type("drive-name", "露营");
  await app.press("drive-ok");
  await app.waitFor("drive-folder-trip");
  expect(body(app, "drive/folders/create")).toEqual({ parentId: null, name: "露营" });
  await app.waitUntil(() => !app.shows("waiting-dialog"));
  await app.press("drive-folder-trip");
  await app.waitFor("drive-media-intro");
  await app.press("drive-select");
  await app.press("drive-mark-intro");
  await app.press("drive-rename");
  await replaceName(app, "山顶.png");
  await app.waitFor("山顶.png");
  expect(body(app, "drive/files/update")).toEqual({ fileId: "intro", name: "山顶.png" });
  await app.waitUntil(() => !app.shows("waiting-dialog"));
  await app.press("drive-menu");
  await app.waitFor("drive-rename-folder");
  await app.press("drive-rename-folder");
  await replaceName(app, "相片");
  await app.waitFor("相片");
  expect(body(app, "drive/folders/update")).toEqual({ folderId: "trip", name: "相片" });
});

test("drive skips an oversized selection and uploads the remaining files one by one", async () => {
  const app = await signedIn("drive", {
    i: { body: { ...author, policies: { ltlAvailable: true, maxFileSizeMb: 1 } } },
    "drive/folders": { body: [] },
    "drive/files": { body: [] },
  });
  await app.waitFor("drive-upload");
  app.onPick(() => [
    { name: "one.txt", data: new Uint8Array([65]) },
    { name: "huge.txt", data: new Uint8Array(1048577) },
    { name: "two.txt", data: new Uint8Array([66]) },
  ]);
  await app.press("drive-upload");
  await app.waitFor("无法上传文件，超过文件大小限制。");
  expect(requests(app, "drive/files/create")).toHaveLength(2);
});

test("drive deep links reconstruct the directory and reject another owner's private file", async () => {
  const api = createRooms(async <T>(endpoint: string) => (endpoint === "drive/folders/show"
    ? { id: "summit", name: "山顶", parent: { id: "trip", name: "露营" } }
    : { ...photo("map"), userId: "other" }) as T);
  expect(await api.folder("summit")).toEqual([{ id: "trip", name: "露营" }, { id: "summit", name: "山顶" }]);
  let rejected = false;
  try { await api.file("map", author.id); } catch { rejected = true; }
  expect(rejected).toBe(true);
});

test("file information loads attached posts lazily and preserves the Web delete confirmation", async () => {
  const file = { ...photo("map"), userId: author.id, createdAt: post(80).createdAt, size: 128, comment: "露营路线图" };
  const app = await signedIn("drive", {
    "drive/folders": { body: [] }, "drive/files": { body: [file] }, "drive/files/show": { body: file },
    "drive/files/attached-notes": { body: [post(98)] }, "drive/files/delete": { status: 204 },
  });
  await app.waitFor("drive-menu-map");
  await app.press("drive-menu-map");
  await app.press("drive-info-map");
  await app.waitFor("file-delete");
  expect(body(app, "drive/files/show")).toEqual({ fileId: "map" });
  expect(requests(app, "drive/files/attached-notes")).toHaveLength(0);
  await app.press("file-notes");
  await app.waitFor("note-n98");
  expect(body(app, "drive/files/attached-notes").fileId).toBe("map");
  await app.press("file-about");
  await app.waitFor("file-delete");
  await app.press("file-delete");
  await app.press("drive-file-delete-cancel");
  expect(requests(app, "drive/files/delete")).toHaveLength(0);
  await app.press("file-delete");
  await app.press("drive-file-delete-confirm");
  await app.waitFor("drive");
  expect(body(app, "drive/files/delete")).toEqual({ fileId: "map" });
});

test("room attachment upload is deferred and refuses a protocol change before or during upload", async () => {
  for (const point of [1, 2]) {
    let checks = 0;
    const calls: string[] = [];
    const api = createRooms(async <T>(path: string) => {
      calls.push(path);
      if (path === "chat/rooms/show") return { ...room, protocolVersion: ++checks >= point ? 1 : 0 } as T;
      if (path === "drive/files/create") return photo("file") as T;
      throw new Error("unexpected request");
    });
    const file = new File(["route"], "trip.txt");
    expect(await api.send(author.id, target, "", () => true, { file })).toBeNull();
    expect(calls.filter(x => x === "drive/files/create")).toHaveLength(point - 1);
    expect(calls.includes(roomPost)).toBe(false);
  }
});

test("a plain chat can send a single drive file without uploading it again", async () => {
  const app = await signedIn("chat", {
    ...history, "drive/folders": { body: [] }, "drive/files": { body: [photo("spot")] },
    [roomPost]: { body: { ...message(33), text: null, file: photo("spot"), fromUser: author, fromUserId: author.id } },
  });
  await app.waitFor("chat-room-hike");
  await app.press("chat-room-hike");
  await app.waitFor("chat-attach");
  await app.press("chat-attach");
  await app.press("chat-choose");
  await app.waitFor("chat-pick-spot");
  await app.press("chat-pick-spot");
  await app.waitFor("chat-clear-attachment");
  expect(requests(app, roomPost)).toHaveLength(0);
  await app.press("chat-send");
  await app.waitUntil(() => requests(app, roomPost).length > 0);
  expect(body(app, roomPost)).toEqual({ toRoomId: room.id, fileId: "spot" });
  expect(requests(app, "drive/files/create")).toHaveLength(0);
});

test("room owner edits metadata on the native tab while retaining a pending chat draft", async () => {
  let details = { ...room, ownerId: author.id, owner: author, description: "从营地出发" };
  const app = await signedIn("chat", {
    ...history, "chat/rooms/show": () => ({ body: details }),
    "chat/rooms/update": req => {
      const data = JSON.parse(req.body || "{}");
      details = { ...details, description: data.description };
      return { body: details };
    },
  });
  await app.waitFor("chat-room-hike");
  await app.press("chat-room-hike");
  await app.waitFor("chat-input");
  await app.type("chat-input", "带上地图");
  await app.press("room-tab-info");
  await app.waitFor("room-description");
  await app.clear("room-description");
  await app.type("room-description", "明天出发");
  await app.press("room-save");
  await app.waitUntil(() => requests(app, "chat/rooms/update").length === 1 && !app.shows("waiting-dialog"));
  expect(body(app, "chat/rooms/update")).toEqual({ roomId: room.id, name: room.name, description: "明天出发" });
  await app.press("room-tab-messages");
  expect(app.value("chat-input")).toBe("带上地图");
  expect(requests(app, roomPost)).toHaveLength(0);
});

test("encrypted rooms never expose metadata or invoke plain member operations", async () => {
  const calls: string[] = [];
  const api = createRooms(async <T>(path: string) => {
    calls.push(path);
    const detail = { ...room, protocolVersion: 1, name: "secret", metadataCiphertext: "private" };
    return (path === "chat/rooms/owned" ? [detail] : detail) as T;
  });
  expect(/private|secret/.test(JSON.stringify(await api.rooms("owned")))).toBe(false);
  let rejected = false;
  try { await api.manage(room.id, "invite", () => true, { userId: peer.id }); } catch { rejected = true; }
  expect(rejected).toBe(true);
  expect(calls).toEqual(["chat/rooms/owned", "chat/rooms/show"]);
});
