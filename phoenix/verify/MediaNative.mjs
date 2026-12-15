// SPDX-License-Identifier: Apache-2.0
// Run in a fresh New-PhoenixTestCopy 'av-preview'. See docs/phoenix/agents/media.md.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { basename, join } from "node:path";

const root = process.cwd();
assert.equal(process.platform, "win32");
assert.match(basename(root), /^av-preview-\d+$/);
const source = name => readFileSync(name, "utf8");
const config = JSON.parse(source("nsh.json"));
assert.equal(config.id, "cafe.stellasora.camp.phoenix");
assert.equal(config.capabilities.audio, true);
assert.match(source(".cargo/config.toml"), /nsh-platform-windows-0\.9\.0/);
const cli = process.argv[2] ?? (process.env.NSH_HOME ? join(process.env.NSH_HOME, "bin/nsh.exe") : "nsh");

function sample(...args) {
  const ffmpeg = spawnSync("ffmpeg", ["-nostdin", "-v", "error", "-f", "lavfi", "-i", ...args], {
    windowsHide: true, stdio: "inherit",
  });
  if (ffmpeg.error) throw ffmpeg.error;
  assert.equal(ffmpeg.status, 0);
}
sample("anullsrc=channel_layout=mono:sample_rate=22050", "-t", "2", "-threads", "1", "-c:a", "pcm_s16le", "sample.wav");
sample("color=color=0xff4466:size=320x180:rate=15:duration=2", "-threads", "1", "-vcodec", "libx264",
  "-pix_fmt", "yuv420p", "-profile:v", "baseline", "-movflags", "+faststart", "-an", "sample.mp4");

const served = new Set();
const server = createServer((request, response) => {
  const ext = request.url === "/sample.wav" ? "wav" : request.url === "/sample.mp4" ? "mp4" : null;
  if (!ext || !["GET", "HEAD"].includes(request.method) || request.headers.authorization || request.headers.cookie) {
    response.writeHead(404).end();
    return;
  }
  const data = readFileSync("sample." + ext);
  const range = /^bytes=(\d+)-(\d*)/.exec(request.headers.range || "");
  const start = range ? Number(range[1]) : 0;
  const end = range?.[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
  if (start > end) {
    response.writeHead(416, { "Content-Range": "bytes */" + data.length }).end();
    return;
  }
  const header = {
    "Content-Type": ext === "wav" ? "audio/wav" : "video/mp4",
    "Content-Length": end - start + 1, "Accept-Ranges": "bytes", "Cache-Control": "no-store",
  };
  if (range) header["Content-Range"] = "bytes " + start + "-" + end + "/" + data.length;
  appendFileSync("served.jsonl", JSON.stringify({ ms: Date.now(), ext, method: request.method, start, end }) + "\n");
  if (request.method === "GET") served.add(ext);
  response.writeHead(range ? 206 : 200, header);
  response.end(request.method === "HEAD" ? undefined : data.subarray(start, end + 1));
});

server.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const { port } = server.address();
  config.id += ".avtest";
  config.capabilities.network.http = [
    ...config.capabilities.network.http.filter(item => item.host === "localhost"),
    { host: "127.0.0.1", port, schemes: ["http"] },
  ];
  writeFileSync("nsh.json", JSON.stringify(config, null, 2));
  const window = source("App.tsx");
  assert.match(window, /<Window id="main"/);
  writeFileSync("App.tsx", window.replace('<Window id="main"', '<Window id="main" activate={false}'));
  const entry = "tests/MediaNative.test.ts";
  writeFileSync(entry, source("tests/MediaNative.ts").replaceAll("__PORT__", String(port)));
  const child = spawn(cli, ["test", entry, "--target", "windows", "--junit", join(root, "av.xml")], {
    stdio: "inherit", windowsHide: true,
    env: { ...process.env, CARGO_BUILD_JOBS: "1", RAYON_NUM_THREADS: "1" },
  });
  const [code] = await once(child, "exit");
  assert.equal(code, 0);
  assert.ok(served.has("wav") && served.has("mp4"));
} finally {
  server.close();
  server.closeAllConnections();
}
