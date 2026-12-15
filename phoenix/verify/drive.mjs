// SPDX-License-Identifier: Apache-2.0
// See drive.ps1. Only instrument a fresh verification copy, never the working tree.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { basename, join, resolve } from "node:path";
import { crc32, deflateSync } from "node:zlib";

const root = process.cwd();
assert.match(basename(root), /^drive-\d+$/);
const read = file => readFileSync(file, "utf8");
const write = (file, data) => writeFileSync(file, data);
const json = (file, value) => write(file, JSON.stringify(value, null, 2) + "\n");
const manifest = JSON.parse(read("nsh.json"));
assert.equal(manifest.id, "cafe.stellasora.camp.phoenix");
assert.match(read(".cargo/config.toml"), /nsh-platform-windows-0\.9\.0/);

// Small, deterministic indexed PNGs. The distinct palettes and independent
// paths exercise native decoding without importing any real drive contents.
function chunk(type, bytes) {
  const entry = Buffer.alloc(bytes.length + 12);
  entry.writeUInt32BE(bytes.length);
  entry.write(type, 4, "ascii");
  bytes.copy(entry, 8);
  entry.writeUInt32BE(crc32(entry.subarray(4, -4)), entry.length - 4);
  return entry;
}
function template(width) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(512, 4);
  header[8] = 8;
  header[9] = 3;
  const pixels = Buffer.alloc((width + 1) * 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < width; x++) pixels[y * (width + 1) + x + 1] = ((x >> 5) + (y >> 6)) % 4;
  }
  const prefix = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header)]);
  const suffix = Buffer.concat([chunk("IDAT", deflateSync(pixels)), chunk("IEND", Buffer.alloc(0))]);
  return n => Buffer.concat([prefix, chunk("PLTE", Buffer.from([n & 255, n >> 8, 122, 235, 193, 170, 23, 87, 115, 234, 247, 239])), suffix]);
}
const portrait = template(288), square = template(512);
const pictures = new Map(Array.from({ length: 307 }, (_, i) => {
  const id = i + 1;
  return ["/thumbnail/" + id + ".png", (id % 4 ? portrait : square)(id)];
}));

let run;
const server = createServer(async (request, response) => {
  if (!run || request.headers.host !== server.address().address + ":" + server.address().port ||
    request.headers.authorization || request.headers.cookie || request.headers.origin) {
    response.writeHead(403).end();
    return;
  }
  if (request.method === "GET" && pictures.has(request.url)) {
    const picture = pictures.get(request.url);
    run.paths.add(request.url);
    run.gets++;
    response.writeHead(200, { "Content-Type": "image/png", "Content-Length": picture.length, "Cache-Control": "public, max-age=3600" });
    response.end(picture);
    return;
  }
  if (request.method === "POST" && request.url === "/result") {
    let body = "";
    for await (const chunk of request) {
      body += chunk;
      if (body.length > 256 * 1024) return response.writeHead(413).end();
    }
    try { run.result = JSON.parse(body); } catch { return response.writeHead(400).end(); }
    response.writeHead(200).end("ok");
    return;
  }
  response.writeHead(404).end();
});

function patch(file, from, to) {
  const original = read(file).replaceAll("\r\n", "\n");
  assert.equal(original.split(from).length, 2, "Check the instrumentation point in " + file + " at " + from);
  write(file, original.replace(from, () => to));
}
function prepare(port) {
  manifest.id = "cafe.stellasora.camp.phoenix.drive" + port;
  manifest.name = "Phoenix Drive";
  manifest.capabilities = { application: true, windows: { kinds: ["normal", "dialog"], max: 2 },
    network: { http: [{ host: "127.0.0.1", port, schemes: ["http"] }] } };
  manifest.window.restoreBounds = false;
  delete manifest.updater;
  json("nsh.json", manifest);
  write("App.tsx", 'import "./src/features/DrivePickerProbe";\n');
  patch("verify/drive.ts", "http://127.0.0.1:0", "http://127.0.0.1:" + port);
  const probe = "src/features/DrivePickerProbe.tsx";
  patch(probe, 'import icon from "../ui/branding/app-icon-192-v1.png";', 'import { run, thumbnail } from "../../verify/drive";');
  patch(probe, "url: icon.url, thumbnailUrl: icon.url, isSensitive: n === 2", "url: thumbnail(n), thumbnailUrl: thumbnail(n), isSensitive: false");
  patch(probe, 'return (\n    <Window id="main"', 'run(() => start(307), close);\n  return (\n    <Window id="main" activate={false}');
  const dialog = "src/features/ComposerDialogs.tsx";
  patch(dialog, "import { batch,", 'import { bind, viewed } from "../../verify/drive";\nimport { batch,');
  patch(dialog, 'testID="post-drive-list"', 'testID="post-drive-list" ref={ref => bind(ref, files)}');
  patch(dialog, "e => visibleRows(e.viewableItems)", "e => { visibleRows(e.viewableItems); viewed(e.viewableItems); }");
  const managed = "src/ui/ManagedImage.tsx";
  patch(managed, "import { cleanup,", 'import { thumbnailReady, thumbnailSource } from "../../verify/drive";\nimport { cleanup,');
  patch(managed, "if (src()) return imageActive();", "const url = src(); if (url) { thumbnailSource(src, url); const end = imageActive(); return () => { end(); thumbnailSource(src); }; }");
  patch(managed, "imageLoaded();", "thumbnailReady(src, src()); imageLoaded();");
}

async function measure(size) {
  const dir = resolve(size);
  mkdirSync(dir);
  // The NSH Windows host uses the bundle's default size before --window-size.
  const [width, height] = size.split("x").map(Number);
  const config = JSON.parse(read("bundle/app.json"));
  assert.equal(config.id, manifest.id);
  config.window.defaultSize = { width, height };
  json("bundle/app.json", config);
  const env = { ...process.env, APPDATA: join(dir, "roaming"), LOCALAPPDATA: join(dir, "local"), NSH_FPS: "hidden" };
  mkdirSync(env.APPDATA);
  mkdirSync(env.LOCALAPPDATA);
  run = { paths: new Set(), gets: 0 };
  const child = spawn(resolve("drive.exe"), ["--bundle", resolve("bundle/bundle.nshc"), "--app-id", manifest.id,
    "--data-dir", join(dir, "data"), "--background", "--window-size", size], { cwd: dir, env, windowsHide: true, timeout: 65000 });
  let log = "";
  child.stdout.on("data", chunk => { log += chunk; });
  child.stderr.on("data", chunk => { log += chunk; });
  const [code] = await once(child, "close");
  write(join(dir, "host.log"), log);
  const { gets, paths, result } = run;
  run = undefined;
  json(join(dir, "measurements.json"), { gets, unique: paths.size, ...result });
  assert.equal(code, 0, "Host exited unexpectedly, see " + dir);
  assert(result, "No native measurements in " + dir);
  assert(!result.error, result.error);
  const { samples, scale, entries, pendingOnEntry, coverage } = result;
  const stages = samples.filter(s => !["up", "down"].includes(s.event));
  const peak = Math.max(...samples.map(s => s.decodedBytes));
  const summary = { size, content: result.size, scale, gets, unique: paths.size, coverage, entries, pendingOnEntry, peak,
    waitingSteps: samples.filter(s => ["up", "down"].includes(s.event) && s.waiting.length).length,
    unboundSteps: samples.filter(s => s.unbound.length).length,
    overBudget: samples.filter(s => s.decodedBytes > s.decodedLimit).length, count: samples.length,
    stages: stages.map(({ event, ms, visible, active, loads, waiting, mounted, decodedBytes }) =>
      ({ event, ms, visible, active, mounted, loads, waiting: waiting.length, decodedBytes })) };
  json(join(dir, "summary.json"), summary);
  console.log(JSON.stringify(summary));
  assert(result.visible);
  assert.deepEqual(result.size, { width, height });
  assert.deepEqual(coverage, [307, 307]);
  assert.equal(paths.size, 307);
  assert(samples.every(s => !s.errors && s.rows <= 100 && s.decodedLimit === 24 * 1048576 && s.encodedLimit === 4 * 1048576));
  assert(stages.filter(s => s.visible).every(s => !s.waiting.length));
  assert(stages.find(s => s.event === "middle-leased").decodedBytes > 0);
  assert(stages.filter(s => s.event.startsWith("closed")).every(s => !s.active && !s.mounted));
  assert.equal(stages.at(-1).decodedBytes, 0);
}

server.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  prepare(server.address().port);
  const built = spawnSync(process.argv[2], ["build", "--out", resolve("bundle"), "-v"], { encoding: "utf8", windowsHide: true });
  write("bundle.log", String(built.stdout) + String(built.stderr));
  assert.equal(built.status, 0, "Unable to build TSX, see bundle.log");
  await measure("900x640");
  await measure("1440x900");
} finally { server.close(); }
