// SPDX-License-Identifier: Apache-2.0
// Loopback-only fixture. The binary still performs HTTP, WS, rendering and native decoding.
import assert from "node:assert/strict";
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const [mode, path, portArg, goalArg, switchesArg, durationArg, driver] = process.argv.slice(2);
const dir = resolve(path);
const port = Number(portArg);
const origin = "http://127.0.0.1:" + port;
const rows = Number(goalArg);
const switches = Number(switchesArg);
const duration = Number(durationArg);
assert(["wheel", "offset"].includes(driver));
const fast = process.argv[9] === "fast";
if (fast) assert(driver === "wheel" && process.platform === "win32");
const config = { rows, switches, duration, driver, fast, backend: process.platform === "linux" ? "linux" : "windows",
  liveNotifications: true, fonts: process.env.PHOENIX_TEST_FONTS ? "4 WOFF2" : "2 TTF" };
assert(port >= 1024 && port <= 65535 && rows >= 5 && rows <= 16000 && switches % 2 === 0 && duration >= 0);
const lab = resolve(dir, "..");
const input = join(lab, "bench/input");
const read = file => readFileSync(join(dir, file), "utf8");
const write = (file, text) => writeFileSync(join(dir, file), text);
const id = "cafe.stellasora.camp.phoenix.endurance" + port;
assert(dir.startsWith(join(lab, "endurance-")));
if (mode === "prepare") {
  const manifest = JSON.parse(read("nsh.json"));
  assert.equal(manifest.id, "cafe.stellasora.camp.phoenix");
  manifest.id = id;
  manifest.name = "Phoenix Endurance";
  manifest.capabilities.network.http = [{ host: "127.0.0.1", port, schemes: ["http", "ws"] }];
  delete manifest.updater;
  write("nsh.json", JSON.stringify(manifest));
  const change = (file, needle, replacement) => {
    const text = read(file);
    assert.equal(text.split(needle).length, 2, file + " missing instrument point " + needle);
    write(file, text.replace(needle, () => replacement));
  };
  change("src/app/resources.ts", "http://localhost:3000", origin);
  change("src/app/controller.ts", "build.development ? LOCAL : CAMP", "LOCAL");
  change("src/app/controller.ts", "openBrowser: openExternal", "openBrowser: async () => {}");
  change("App.tsx", "import { cleanup", 'import { drive } from "./verify/endurance";\nimport { cleanup');
  change("App.tsx", "cleanup(app.dispose);", "cleanup(app.dispose);\n  drive(app.model);");
  change("App.tsx", 'id="main" title="旅人营地 Phoenix"', 'id="main" title="Phoenix 压力测试 · ' + port + '" activate={false}');
  const timeline = "src/features/Reading.tsx";
  change(timeline, 'import { Canvas', 'import { bindList, observeRows, observeOffset } from "../../verify/endurance";\nimport { Canvas');
  change(timeline, 'p.onList(value);', 'p.onList(value); bindList(value);');
  change(timeline, 'testID="timeline"', 'testID="timeline" onScroll={e => observeOffset(e.offset.y)}');
  change(timeline, 'visible(e.viewableItems)', '{ visible(e.viewableItems); observeRows(e.viewableItems); }');
  if (fast) {
    const images = "src/ui/ManagedImage.tsx";
    change(images, 'import { imageActive,', 'import { lease, loaded } from "../../verify/image-readiness";\nimport { imageActive,');
    change(images, 'if (src()) return imageActive();',
      'const url = src(); if (url) { lease(src, url); const remove = imageActive(); return () => { remove(); lease(src); }; }');
    change(images, 'imageLoaded();', 'loaded(src, src()); imageLoaded();');
    const driver = "verify/endurance.ts";
    change(driver, 'import { effect,', 'import { pictures, watch } from "./image-readiness";\nimport { effect,');
    change(driver, "viewUpdates++;", 'viewUpdates++; if (phase === "scroll") watch(rows);');
    change(driver, 'event, phase, elapsedMs:', 'event, phase, pictures, elapsedMs:');
  }
  write("scenario.json", JSON.stringify(config));
  process.exit(0);
}
assert.equal(mode, "serve");
assert.equal(JSON.parse(read("nsh.json")).id, id);
const req = createRequire(join(lab, "site/packages/backend/package.json"));
const { WebSocketServer } = req("ws");
const fixture = JSON.parse(readFileSync(join(input, "notes.json"), "utf8"));
const emoji = process.env.PHOENIX_TEST_EMOJI ?? join(lab, "site/packages/backend/node_modules/@misskey-dev/emoji-assets/built/twemoji");
const fonts = process.env.PHOENIX_TEST_FONTS;
assert.equal(fixture.length, 1000);
const me = { id: "fixture", username: "traveller", name: "旅人", avatarUrl: origin + "/avatars/0.png", unreadNotificationsCount: 0 };
const extras = [
  "$[ruby 星塔 ほし]  $[fg.color=09a6ad **营地**] :camp:",
  "$[bounce.speed=1.6s $[fg.color=a86f00 今夜]] 一起出发 🌙",
  "> 引用旅途\n\n**晨光** [相册](https://example.invalid/)",
  "#营地手记 @traveller 与 `cargo test`",
  "~~黄昏~~ <small>列车即将进站</small> $[ruby 旅人 たびびと]",
  "$[bg.color=e7f5f9 $[fg.color=4b5082 翻过远山]] :camp:",
  "$[spin.speed=4s :camp:] 今日の写真",
  "风吹过山谷，留下树叶的声音。",
];
const total = rows + 500;
const stamp = Date.now();
// p1 follows live1. Keep timestamps so even a pushed note that has left
// the notification window still has a consistent detail view and cursor.
const pushedAt = [];
function position(id) {
  if (/^p[1-9]\d*$/.test(id)) return Number(id.slice(1));
  if (/^live[1-9]\d*$/.test(id)) return 1 - Number(id.slice(4));
  return NaN;
}
function note(n) {
  if (n <= 0) {
    const index = 1 - n;
    return { ...note(1 + index % fixture.length), id: "live" + index, createdAt: pushedAt[index - 1] };
  }
  const row = fixture[(n - 1) % fixture.length];
  const user = { id: row.username, username: row.username, name: row.name, avatarUrl: origin + "/" + row.avatar };
  const url = origin + "/" + row.media + "?note=" + n;
  const files = row.media ? [{
    id: "file" + n, url, thumbnailUrl: url, type: row.media.endsWith(".gif") ? "image/gif" : "image/png",
    isSensitive: false, name: "相册", properties: { width: 320, height: 180 },
  }] : [];
  return {
    id: "p" + n, user, userId: user.id, createdAt: new Date(stamp - n * 61000).toISOString(),
    visibility: "public", text: "第 " + n + " 站 · " + row.text + "\n" + extras[n % extras.length],
    files, emojis: { camp: origin + "/emoji/camp.png" },
    reactions: n % 7 === 1 ? { "❤": 2 } : {}, reactionCount: n % 7 === 1 ? 2 : 0, repliesCount: row.replies, renoteCount: row.renotes,
  };
}
const counts = { previews: 0, pages: 0, detail: 0, ws: 0, files: 0, unknown: 0, polls: 0, live: 0 };
const alerts = [];
let streaming = false;
let finished = false;
const server = createServer(async (request, response) => {
  const url = new URL(request.url, origin);
  const path = url.pathname;
  const send = (result, status = 200) => {
    response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    response.end(JSON.stringify(result));
  };
  if (request.headers.host !== "127.0.0.1:" + port || request.headers.origin) return send({}, 403);
  try {
    let data = "";
    for await (const part of request) {
      data += part;
      if (data.length > 32768) throw Error("oversize body");
    }
    const body = data ? JSON.parse(data) : {};
    if (path === "/scenario") return send(config);
    if (path === "/visibility") {
      assert.equal(request.method, "POST");
      assert.equal(typeof body.hidden, "boolean");
      if (body.hidden) write("scroll-paused", "1");
      else rmSync(join(dir, "scroll-paused"), { force: true });
      return send({});
    }
    if (path === "/url") {
      counts.previews++;
      return send({ url: "https://example.invalid/", title: "旅人相册", description: "同行的记忆", sitename: "旅人营地" });
    }
    if (path === "/evidence") {
      assert.equal(request.method, "POST");
      if (body.phase === "long-run") streaming = true;
      if (driver === "wheel" && streaming && body.event === "pages-complete" && body.pages === switches + 2) {
        write("visible-complete", String(body.stamp));
      }
      if (driver === "wheel" && !streaming) {
        if (body.event === "pages-complete") write("scroll-start", String(body.stamp));
        if (body.event === "last-scroll") write("scroll-end", String(body.stamp));
      }
      const item = { ...body, counts };
      appendFileSync(join(dir, "trace.jsonl"), JSON.stringify(item) + "\n");
      if (body.event !== "sample") console.log(body.event, body.elapsedMs, body.unique, body.pages);
      if (body.event === "finished" || body.event?.startsWith("failed")) {
        finished = true;
        write("result.json", JSON.stringify(item, null, 2));
        setTimeout(() => process.exit(0), 3000).unref();
      }
      return send({});
    }
    if (path === "/_desktop/frontend/manifest.json") return send({ hostApi: 2 });
    if (path.startsWith("/avatar/@")) {
      response.writeHead(302, { Location: "/avatars/0.png" });
      return response.end();
    }
    if (/^\/twemoji\/[a-f0-9-]+\.svg$/.test(path)) {
      const file = join(emoji, path.slice("/twemoji/".length));
      if (!existsSync(file)) return send({}, 404);
      counts.files++;
      response.writeHead(200, { "Content-Type": "image/svg+xml" });
      return response.end(readFileSync(file));
    }
    if (/^\/(media|avatars|emoji)\/[a-z0-9-]+\.(gif|png)$/i.test(path) || path.startsWith("/client-assets/")) {
      const font = path.match(/\/MiSans-(Regular|Medium|Semibold|Bold)\.woff2$/);
      const file = font ? fonts ? join(fonts, "MiSans-" + font[1] + ".woff2") :
        join(input, font[1] === "Regular" || font[1] === "Medium" ? "MiSans-Regular.ttf" : "MiSans-Bold.ttf")
        : path.startsWith("/client-assets/") ? join(dir, "src/ui/branding/app-icon-192-v1.png") : join(input, path);
      if (!existsSync(file)) return send({}, 404);
      counts.files++;
      if (fast && url.searchParams.has("note")) await new Promise(resolve => setTimeout(resolve, 80));
      response.writeHead(200, { "Content-Type": font ? (fonts ? "font/woff2" : "font/ttf") : path.endsWith(".gif") ? "image/gif" : "image/png" });
      return response.end(readFileSync(file));
    }
    switch (path.slice("/api/client/".length)) {
      case "client-auth/start": return send({ requestId: "fixture", secret: "test", expiresAt: new Date(Date.now() + 60000).toISOString(), authorizeUrl: origin + "/client-auth/fixture" });
      case "client-auth/check": return send({ status: "approved", i: "local-fixture", id: me.id });
      case "i": return send({ ...me, unreadNotificationsCount: counts.live, hasUnreadNotification: counts.live > 0 });
      case "meta": return send({ name: "旅人营地", maxNoteTextLength: 20000, disableRegistration: true });
      case "stats": return send({ usersCount: 3, notesCount: total });
      case "client-resources": counts.polls++; return send({ revision: "1" });
      // The read-only session never marks items read. Catch-up after display
      // wake must agree with the same events delivered to the socket.
      case "i/notifications-grouped":
      case "i/notifications": {
        const limit = Math.min(100, body.limit || 20);
        if (body.sinceId) {
          const cursor = alerts.findIndex(item => item.id === body.sinceId);
          return send(alerts.slice(cursor + 1, cursor + 1 + limit));
        }
        const before = body.untilId ? alerts.findIndex(item => item.id === body.untilId) : alerts.length;
        return send(alerts.slice(Math.max(0, before - limit), before).reverse());
      }
      case "charts/active-users": return send({ read: Array(30).fill(0) });
      case "hashtags/trend": case "notes/featured": return send([]);
      case "notes/local-timeline": case "notes/timeline": {
        const page = [];
        const cursor = body.untilId || body.sinceId;
        const index = cursor ? position(cursor) : -pushedAt.length;
        if (!Number.isSafeInteger(index)) return send({}, 400);
        for (let i = 1; i <= Math.min(100, body.limit || 20); i++) {
          const n = index + (body.sinceId ? -i : i);
          if (n <= -pushedAt.length || n > total) break;
          page.push(note(n));
        }
        counts.pages++;
        return send(page);
      }
      case "notes/show": {
        counts.detail++;
        const index = position(body.noteId);
        return Number.isSafeInteger(index) && index > -pushedAt.length && index <= total
          ? send(note(index)) : send({}, 404);
      }
      case "notes/replies": return send([note(5), note(6), note(7)]);
      default: counts.unknown++; return send({}, 404);
    }
  } catch (error) {
    console.error(error.message);
    if (!response.headersSent) send({}, 400);
    else response.destroy();
  }
});
const ws = new WebSocketServer({ server, path: "/client-streaming" });
ws.on("connection", socket => {
  counts.ws++;
  socket.on("message", data => {
    if (data.toString() === '{"type":"ping"}') socket.send('{"type":"pong"}');
  });
});
// Exercise the bounded unread queue while revisiting pages, after the measured scroll.
setInterval(() => {
  if (!streaming || finished || !ws.clients.size) return;
  const n = ++counts.live;
  pushedAt.push(new Date().toISOString());
  const post = note(1 - n);
  const frame = JSON.stringify({ type: "channel", body: { id: "feed", type: "note", body: post } });
  const alert = { id: "alert" + n, type: "reply", user: post.user, note: post, createdAt: post.createdAt };
  alerts.push(alert);
  if (alerts.length > 200) alerts.shift();
  for (const socket of ws.clients) if (socket.readyState === 1) {
    socket.send(frame);
    // The same notification can arrive under both stream names. Only one should remain unread.
    for (const type of ["notification", "unreadNotification"]) {
      socket.send(JSON.stringify({ type: "channel", body: { id: "main", type, body: alert } }));
    }
  }
}, 60_000).unref();
server.listen(port, "127.0.0.1", () => write("server-ready", String(process.pid)));
setTimeout(() => { if (!finished) process.exit(2); }, duration + 2 * 60 * 60 * 1000).unref();
