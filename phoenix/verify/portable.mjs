// SPDX-License-Identifier: Apache-2.0
// Run the extracted app as-is. The updater calls its normal localhost feed.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

assert.equal(process.platform, "win32");
const [exe, older, newer, root] = process.argv.slice(2).map(path => resolve(path));
const base = dirname(exe);
const id = "cafe.stellasora.camp.phoenix";
const json = file => JSON.parse(readFileSync(file, "utf8"));
assert.equal(json(join(base, "nsh/app.json")).id, id);
const env = { ...process.env, APPDATA: join(root, "Roaming"), LOCALAPPDATA: join(root, "Local") };
for (const key of Object.keys(env)) if (/^(?:NSH_|CARGO_|PHOENIX_)/i.test(key)) delete env[key];
const appData = join(env.APPDATA, id);
const store = join(appData, "storage.json");
const [next, trying, current] = ["next", "trying", "current"].map(name => join(appData, "updates", name + ".nshpkg"));
mkdirSync(root);
mkdirSync(appData, { recursive: true });
mkdirSync(env.LOCALAPPDATA);
writeFileSync(store, JSON.stringify({ "phoenix.site": "http://localhost:3000" }));
console.log(root);

function localFeed(path) {
  const manifest = json(join(path, "latest.json"));
  assert.equal(manifest.id, id);
  const version = manifest.package.build;
  const filename = "/phoenix-" + version + ".nshpkg";
  assert.equal(manifest.package.url, "http://127.0.0.1:30281" + filename);
  const pkg = readFileSync(join(path, filename));
  assert.equal(pkg.length, manifest.package.size);
  return { path, filename, version, pkg };
}
const valid = localFeed(older);
const interrupted = localFeed(newer);
assert(interrupted.version > valid.version);
const results = [];
let run, child, feed, active;
const server = createServer((request, response) => {
  const path = request.url.split("?")[0];
  if (!["/latest.json", "/latest.json.sig", feed.filename].includes(path)) return response.writeHead(404).end();
  const data = readFileSync(join(feed.path, path));
  if (run.name === "bad-manifest" && path === "/latest.json") {
    // Keep the JSON valid. A different byte in the document must invalidate the signature.
    const at = data.indexOf('"version"');
    const digit = data.indexOf("0.1.0", at);
    assert(digit > at);
    data[digit + 4] = 49;
  }
  if (run.name === "bad-package" && path === feed.filename) data[data.length - 1] ^= 1;
  response.writeHead(200, { "Content-Type": path.endsWith(".json") ? "application/json" : "application/octet-stream",
    "Content-Length": data.length, "Cache-Control": "no-store" });
  response.end(data, () => run.received.push(path));
});

function save() {
  writeFileSync(join(root, "portable-results.json"), JSON.stringify(results, null, 2) + "\n");
}
function native(command) {
  return execFileSync("pwsh.exe", ["-NoProfile", "-NonInteractive", "-Command",
    "$p=Get-Process -Id " + child.pid + " -ErrorAction Stop; " + command],
    { encoding: "utf8", windowsHide: true, timeout: 7000 }).trim();
}
async function until(test, what, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (child.exitCode !== null) throw Error(run.name + " exited early " + child.exitCode);
    if (test()) return;
    await wait(80);
  }
  throw Error("Timeout in " + run.name + " waiting for " + what + ". Received " + run.received.join(", "));
}
async function begin(name, item) {
  run = { name, build: item.version, received: [] };
  results.push(run);
  feed = item;
  child = spawn(exe, [], { cwd: base, env, windowsHide: true, stdio: "ignore" });
  active = once(child, "exit");
  console.log(name, child.pid);
  await until(() => native("[bool]($p.MainWindowHandle -ne [IntPtr]::Zero -and $p.Responding -and $p.MainWindowTitle -eq '旅人营地 Phoenix')") === "True", "native window", 15000);
  run.responsive = true;
}
async function end(interrupt = false) {
  assert(child.exitCode === null);
  if (interrupt) child.kill();
  else assert.equal(native("$p.CloseMainWindow()"), "True");
  const timeout = AbortSignal.timeout(12000);
  const [code] = await Promise.race([active, once(timeout, "abort").then(() => { throw Error("Quit timed out"); })]);
  if (!interrupt) assert.equal(code, 0);
  assert.equal(json(store)["phoenix.site"], "http://localhost:3000");
  run.exit = interrupt ? "interrupted during trial" : "closed";
  save();
  console.log(run);
}
async function checked() {
  await until(() => ["/latest.json", "/latest.json.sig"].every(path => run.received.includes(path)), "signed manifest");
}
const matches = (path, item) => existsSync(path) && readFileSync(path).equals(item.pkg);
server.listen(30281, "127.0.0.1");
await once(server, "listening");
try {
  for (const name of ["bad-manifest", "bad-package", "stage"]) {
    await begin(name, valid);
    await checked();
    if (name !== "bad-manifest") await until(() => run.received.includes(feed.filename), "package request");
    if (name === "stage") await until(() => matches(next, valid), "verified package");
    else {
      await wait(2500);
      assert.equal(run.received.includes(feed.filename), name === "bad-package");
      assert(!existsSync(next));
    }
    assert(!existsSync(trying) && !existsSync(current));
    await end();
  }
  await begin("activate", interrupted);
  await until(() => matches(trying, valid), "start of trial", 8000);
  await until(() => matches(current, valid) && !existsSync(trying), "healthy trial");
  await checked();
  await until(() => matches(next, interrupted), "second verified package");
  await end();
  await begin("interrupt", interrupted);
  await until(() => matches(trying, interrupted), "second trial", 8000);
  assert(matches(current, valid) && !existsSync(next));
  await end(true);
  await begin("rollback", valid);
  await checked();
  await wait(1200);
  assert(!existsSync(next) && !existsSync(trying) && matches(current, valid));
  assert(!run.received.includes(feed.filename));
  await end();
  console.log("Extracted application verified through two local signed updates and rollback.");
} finally {
  save();
  if (child?.exitCode === null && !child.killed) child.kill();
  server.close();
}
