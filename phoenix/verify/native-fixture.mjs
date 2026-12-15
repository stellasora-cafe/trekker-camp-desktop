// SPDX-License-Identifier: Apache-2.0
// The full native test uses the app's HTTP and WebSocket clients on loopback.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { icon, layoutPosts, trends, visitors, wordmark } from "./layout-posts.mjs";

const project = resolve(fileURLToPath(new URL("../", import.meta.url)));
const manifest = join(project, "nsh.json");
const port = Number(process.argv[2]);
assert(Number.isInteger(port) && port >= 1024 && port <= 65535);
const origin = "http://127.0.0.1:" + port;
const settings = JSON.parse(readFileSync(manifest, "utf8"));
assert.equal(settings.id, "cafe.stellasora.camp.phoenix.uitest");
const site = join(project, "../site/packages/backend/package.json");
const { WebSocketServer } = createRequire(existsSync(site) ? site : import.meta.url)("ws");
const images = new Map();
const fonts = process.env.PHOENIX_TEST_FONTS;
const emoji = process.env.PHOENIX_TEST_EMOJI ?? join(project, "../site/packages/backend/node_modules/@misskey-dev/emoji-assets/built/twemoji");
if (existsSync(join(emoji, "1f319.svg"))) images.set("/twemoji/1f319.svg", join(emoji, "1f319.svg"));
for (const name of ["app-icon-192-v1.png", "wordmark-light-v1.png"]) {
  images.set("/client-assets/trekker-camp/branding/" + name, join(project, "src/ui/branding", name));
}
for (const weight of ["Regular", "Medium", "Semibold", "Bold"]) {
  const name = "MiSans-" + weight + ".woff2";
  if (fonts) {
    const path = join(fonts, name);
    assert(existsSync(path), "Missing " + name);
    images.set("/client-assets/camp/fonts/misans-v1/" + name, path);
  }
}
const served = new Set();
const fontRevisions = new Set();

const changes = [];
let revision = 1;
let startupFailure = true;
let afterLogout = false;
let published, accepted;
const recovered = [];
const authSockets = new Set();
const recovery = () => writeFileSync(join(project, "recovery.json"), JSON.stringify(recovered));
let refreshSent = false;
let refreshed = false;
const { account, feed, featured, post } = layoutPosts(origin);
const server = createServer(async (req, res) => {
  const path = new URL(req.url, origin).pathname;
  if (req.headers.host !== "127.0.0.1:" + port || req.headers.origin) {
    res.writeHead(403).end();
    return;
  }
  const reply = obj => {
    res.writeHead(obj == null ? 204 : 200, { "Content-Type": "application/json" });
    res.end(obj == null ? undefined : JSON.stringify(obj));
  };
  if (path === "/_desktop/frontend/manifest.json") {
    if (startupFailure) {
      startupFailure = false;
      recovered.push({ startup: 503, creates: 0, reads: 0, sockets: 0, cursors: [] });
      recovery();
      res.writeHead(503, { "Content-Type": "application/json" }).end('{"error":{"code":"MAINTENANCE"}}');
      return;
    }
    afterLogout = refreshSent = refreshed = false;
    published = accepted = undefined;
    return reply({ hostApi: 2 });
  }
  if (req.method === "POST" && path.startsWith("/api/client/")) {
    let data = "";
    for await (const chunk of req) {
      data += chunk;
      if (data.length > 65536) { res.writeHead(413).end(); return; }
    }
    let args;
    try { args = JSON.parse(data || "{}"); } catch { res.writeHead(400).end(); return; }
    switch (path.slice(12)) {
      case "meta": return reply({ name: refreshed ? "旅人营地 · 资源已更新" : "旅人营地",
        maxNoteTextLength: 3000, disableRegistration: true });
      case "stats": return reply({ originalUsersCount: 4, originalNotesCount: 80 });
      case "client-resources": return reply({ revision: String(revision) });
      case "notes/featured": return reply(featured);
      case "hashtags/trend": return reply(trends);
      case "charts/active-users": return reply({ read: visitors });
      case "client-auth/start": return reply({ requestId: "demo", secret: "once",
        expiresAt: new Date(Date.now() + 120000).toISOString(), authorizeUrl: origin + "/client-auth/demo" });
      case "client-auth/check": return reply({ status: "approved", i: "test-device", id: account.id });
      case "i": return reply(account);
      case "i/client-sessions": return reply([{ isCurrent: true, kind: "desktop", id: "demo" }]);
      case "i/notifications-grouped":
      case "i/notifications": return reply([{ id: "alert", type: "reply", note: feed[0], user: account, createdAt: feed[0].createdAt }]);
      case "i/revoke-client-session": afterLogout = true; return reply();
      case "notifications/mark-all-as-read": return reply();
      case "notes/local-timeline": case "notes/timeline":
        if (accepted && args.sinceId && recovered.at(-1).sockets >= 2) {
          recovered.at(-1).cursors.push(args.sinceId);
          recovery();
          // n81 was missed before the first local write. The newest two
          // writes overlap with the client's own delivery receipts.
          const gap = [{ ...post(81), text: "发帖前错过的消息" }, published, accepted,
            { ...post(84), text: "离线时错过的新帖", createdAt: new Date(Date.now() + 1).toISOString() }];
          const edge = gap.findIndex(row => row.id === args.sinceId);
          return reply(gap.slice(edge + 1));
        }
        return reply(args.sinceId || args.untilId ? [] : feed);
      case "users/search": return reply(args.query === "traveller" ? [account] : []);
      case "users/show": return reply(account);
      case "drive/folders": return reply([]);
      case "drive/files": return reply([post(77), post(76)].flatMap(n => n.files));
      case "notes/state": {
        // Trigger the 36-note burst once the user has scrolled down, after
        // the offline catch-up has been acknowledged and scrolled to the top.
        if (args.noteId === "n83" && !recovered.at(-1).burst) {
          const current = recovered.at(-1);
          current.burst = 0;
          for (let n = 85; n <= 120; n++) {
            const body = { ...post(n), createdAt: new Date(Date.now() + n).toISOString() };
            for (const socket of authSockets) {
              if (socket.readyState !== socket.OPEN) continue;
              socket.send(JSON.stringify({ type: "channel", body: { id: "feed", type: "note", body } }));
              current.burst++;
            }
          }
          recovery();
        }
        return reply({ isFavorited: false, isMutedThread: false });
      }
      case "notes/show": return reply(feed[0]);
      case "notes/replies": return reply([{ ...post(81), text: "明天出发！" }]);
      case "notes/create": {
        if (args.renoteId === "n120") return reply({ createdNote: {
          ...post(121), text: null, renote: post(120), ...args, createdAt: new Date().toISOString(),
        } });
        if (args.text !== "校验回执 · 確認") {
          published = { ...post(82), ...args };
          return reply({ createdNote: published });
        }
        // Commit the request first, then cut both connections before returning the HTTP response.
        accepted = { ...post(83), ...args, createdAt: new Date().toISOString() };
        recovered.at(-1).creates++;
        recovery();
        res.destroy();
        for (const socket of authSockets) socket.terminate();
        return;
      }
      case "users/notes":
        if (args.withFiles != null) return reply(feed);
        recovered.at(-1).reads++;
        recovery();
        return reply(accepted && recovered.at(-1).creates === 1 && args.userId === account.id ? [accepted] : []);
    }
  }
  if (path === "/url") return reply({});
  if (path.startsWith("/avatar/@")) {
    res.writeHead(302, { Location: icon }).end();
    return;
  }
  const resource = images.get(path);
  if (!resource || !["GET", "HEAD"].includes(req.method)) {
    res.writeHead(404).end();
    return;
  }
  // Publish the new title only after the native loader has requested the
  // changed icon. This exercises the event, image check and metadata refresh.
  if (path === icon && refreshSent && !refreshed &&
      new URL(req.url, origin).searchParams.get("camp-revision") === String(revision)) {
    refreshed = true;
    changes.push({ revision, path: req.url });
    writeFileSync(join(project, "hot-requests.json"), JSON.stringify(changes));
  }
  // Two distinct, already licensed images make stale pixels measurable.
  const data = readFileSync(path === icon && refreshed ? images.get(wordmark) : resource);
  if (resource.endsWith(".woff2") && req.method === "GET" && refreshSent &&
      new URL(req.url, origin).searchParams.get("camp-revision") === String(revision)) {
    fontRevisions.add(req.url);
    writeFileSync(join(project, "hot-fonts.json"), JSON.stringify([...fontRevisions]));
  }
  res.writeHead(200, { "Content-Type": resource.endsWith(".png") ? "image/png" : resource.endsWith(".svg") ? "image/svg+xml" : "font/woff2",
    "Content-Length": data.length, "Cache-Control": "private, max-age=600" });
  res.end(req.method === "HEAD" ? undefined : data);
  served.add(path);
  writeFileSync(join(project, "assets-served.json"), JSON.stringify([...served]));
});
const ws = new WebSocketServer({ server, path: "/client-streaming" });
ws.on("connection", (client, request) => {
  if (!request.headers.authorization) return;
  authSockets.add(client);
  client.once("close", () => authSockets.delete(client));
  recovered.at(-1).sockets++;
  recovery();
});
ws.on("connection", (client, request) => client.on("message", body => {
  if (body.toString() !== '{"type":"ping"}') return;
  client.send('{"type":"pong"}');
  if (!afterLogout || request.headers.authorization) return;
  afterLogout = false;
  setTimeout(() => {
    if (client.readyState !== client.OPEN) return;
    startupFailure = true;
    refreshSent = true;
    const paths = [icon];
    if (fonts) paths.push("/client-assets/camp/fonts/misans-v1/MiSans-Regular.woff2");
    client.send(JSON.stringify({ type: "clientResourcesUpdated", body: { revision: String(++revision), paths } }));
  }, 950);
}));
server.listen(port, "127.0.0.1", () => {
  // Native test selectors exclude fully clipped rows. Record card sizes
  // from the layout pass, including the bottom of the moving column.
  const welcome = join(project, "src/features/Welcome.tsx");
  const source = readFileSync(welcome, "utf8");
  const anchor = 'testID={prefix() + "featured-" + p.note.id} selectable';
  assert.equal(source.split(anchor).length, 2);
  writeFileSync(welcome, 'import { Storage } from "nsh";\n' + source.replace(anchor, anchor + ` onLayout={e => {
    if (prefix() === "guest-") void Storage.setItem("layout." + p.note.id,
      JSON.stringify({ ...e.bounds.origin, ...e.bounds.size }));
  }}`));
  const path = join(project, "src/app/resources.ts");
  const src = readFileSync(path, "utf8");
  assert(src.includes("http://localhost:3000"));
  settings.capabilities.network.http = [{ host: "127.0.0.1", port, schemes: ["http", "ws"] }];
  writeFileSync(manifest, JSON.stringify(settings));
  // Observe the real registerFont promise after all four weights finish.
  const completed = "job.loaded.add(name);";
  assert.equal(src.split(completed).length, 2);
  const observed = src.replace(completed, completed + `
        if (job.loaded.size === 4) void Storage.setItem("layout.misans", job.version + ":" + loaded.family);`);
  writeFileSync(path, 'import { Storage } from "nsh";\n' + observed.replace("http://localhost:3000", origin));
  writeFileSync(join(project, "fixture.ready"), String(port));
});
