// SPDX-License-Identifier: Apache-2.0
// Synthetic localhost:3000 for a single process in the disposable Xvfb container.
import assert from "node:assert/strict";
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { icon, layoutPosts } from "/fixtures/layout-posts.mjs";

assert(existsSync("/.dockerenv") && readdirSync("/sys/class/net").join() === "lo");
const { WebSocketServer } = createRequire(import.meta.url)("ws");
const origin = "http://localhost:3000";
const { account, feed, post } = layoutPosts(origin);
if (process.env.TIMELINE === "static") feed[0].text = "旅人营地 · 你好";
const created = [];
let approved = false;
const log = (event, text) => appendFileSync("/results/requests.jsonl",
  JSON.stringify({ time: Date.now(), event, text }) + "\n");

async function handle(req, res) {
  if (!["127.0.0.1", "::1"].includes(req.socket.remoteAddress) ||
      req.headers.host !== "localhost:3000" || req.headers.origin) {
    res.writeHead(403).end();
    return;
  }
  const path = new URL(req.url, origin).pathname;
  const reply = obj => {
    res.writeHead(obj == null ? 204 : 200, { "Content-Type": "application/json" });
    res.end(obj == null ? undefined : JSON.stringify(obj));
  };
  if (path === "/client-auth/ime") {
    approved = true;
    log("authorization-page");
    return reply();
  }
  if (path === "/_desktop/frontend/manifest.json") return reply({ hostApi: 2 });
  if (req.method === "POST" && path.startsWith("/api/client/")) {
    const endpoint = path.slice(12);
    log(endpoint);
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 65536) { res.writeHead(413).end(); return; }
    }
    const data = JSON.parse(raw || "{}");
    switch (endpoint) {
      case "meta": return reply({ name: "旅人营地 · 输入验收", maxNoteTextLength: 3000, disableRegistration: false });
      case "stats": return reply({ originalUsersCount: 4, originalNotesCount: 80 });
      case "client-resources": return reply({ revision: "1" });
      case "charts/active-users": return reply({ read: Array(30).fill(0) });
      case "notes/featured": case "hashtags/trend": case "i/notifications-grouped": case "i/notifications": return reply([]);
      case "client-auth/start":
        return reply({ requestId: "ime", secret: "fixture-only", expiresAt: new Date(Date.now() + 120000).toISOString(),
          authorizeUrl: origin + "/client-auth/ime" });
      case "client-auth/check":
        return reply(approved ? { status: "approved", i: "local-test-only", id: account.id } : { status: "pending" });
      case "i": return reply(account);
      case "i/client-sessions": return reply([{ isCurrent: true, kind: "desktop", id: "ime" }]);
      case "i/revoke-client-session": case "notifications/mark-all-as-read": return reply();
      case "notes/timeline": case "notes/local-timeline":
        return reply(data.sinceId || data.untilId ? [] : [...created].reverse().concat(feed));
      case "notes/create": {
        assert.equal(req.headers.authorization, "Bearer local-test-only");
        const createdNote = { ...post(81 + created.length), text: data.text, createdAt: new Date().toISOString() };
        created.push(createdNote);
        log("accepted", data.text);
        return reply({ createdNote });
      }
    }
  }
  if (path === icon || path.startsWith("/avatar/@") || path === "/client-assets/trekker-camp/branding/wordmark-light-v1.png") {
    const name = path.startsWith("/avatar/@") ? "app-icon-192-v1.png" : path.split("/").pop();
    res.writeHead(200, { "Content-Type": "image/png" });
    res.end(readFileSync("/branding/" + name));
    return;
  }
  if (path === "/url") return reply({});
  res.writeHead(404).end();
}

for (const host of ["127.0.0.1", "::1"]) {
  const server = createServer((req, res) => handle(req, res).catch(() => {
    log("fixture-error");
    res.writeHead(500).end();
  }));
  const ws = new WebSocketServer({ server, path: "/client-streaming" });
  ws.on("connection", peer => peer.on("message", payload => {
    if (payload.toString() === '{"type":"ping"}') peer.send('{"type":"pong"}');
  }));
  await new Promise((resolve, reject) => server.on("error", reject).listen(3000, host, resolve));
}
writeFileSync("/tmp/fixture-ready", origin);
