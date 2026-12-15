// SPDX-License-Identifier: Apache-2.0
// Instrument only the isolated Windows endurance copy. Neither the app nor
// Cargo registry is changed. Decoded picture counters span the whole process.
import assert from "node:assert/strict";
import { appendFileSync, copyFileSync, cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const [mode, rootArg, arg, trialName, goalArg, switchesArg] = process.argv.slice(2);
const root = resolve(rootArg);
assert.equal(dirname(root), resolve(here, "../../artifacts/phoenix"));
assert.match(basename(root), /^endurance-media-\d+$/);
const read = file => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
const write = (file, text) => writeFileSync(file, text, { flag: "wx" });
const manifest = JSON.parse(read(join(root, "nsh.json")));
assert.match(manifest.id, /^cafe\.stellasora\.camp\.phoenix\.endurance\d+$/);
assert.equal(manifest.nsh, "=0.9.0");

function replaceOnce(source, needle, replacement) {
  assert.equal(source.split(needle).length, 2, "Expected one instrumentation site: " + needle);
  return source.replace(needle, () => replacement);
}
function patch(path, changes) {
  const target = join(root, path);
  let text = read(target);
  for (const [needle, replacement] of changes) text = replaceOnce(text, needle, replacement);
  writeFileSync(target, text);
}

if (mode === "trial") {
  const variant = arg;
  assert.ok(["A", "B"].includes(variant));
  assert.match(trialName, /^endurance-[AB]-\d+$/);
  const trial = join(root, trialName);
  const rows = Number(goalArg);
  const switches = Number(switchesArg);
  assert.ok(Number.isInteger(rows) && rows >= 100 && rows <= 10000);
  assert.ok(Number.isInteger(switches) && switches >= 0 && switches <= 100 && switches % 2 === 0);
  const scenario = JSON.parse(read(join(root, "scenario.json")));
  assert.equal(scenario.driver, "wheel");
  assert.equal(scenario.duration, 0);
  copyFileSync(join(root, "nsh.json"), join(trial, "nsh.json"));
  write(join(trial, "scenario.json"), JSON.stringify({ ...scenario, variant, rows, switches }));
  // The same executable serves both conditions. Change only fixture URL
  // identity for B. Count actual requests in Node, outside the measured PID.
  let server = read(join(root, "verify/endurance.mjs"));
  server = replaceOnce(server, 'const lab = resolve(dir, "..");', 'const lab = resolve(dir, "../..");');
  // The trial directory holds counters, while the frozen build owns the icon.
  assert.ok(existsSync(join(root, "src/ui/branding/app-icon-192-v1.png")));
  server = replaceOnce(server, 'join(dir, "src/ui/branding/app-icon-192-v1.png")',
    'join(dir, "..", "src/ui/branding/app-icon-192-v1.png")');
  if (variant === "B") {
    server = replaceOnce(server, 'const url = origin + "/" + row.media + "?note=" + n;', 'const url = origin + "/" + row.media;');
  }
  server = replaceOnce(server, "const alerts = [];", [
    "const alerts = [];",
    "const mediaUrls = new Set();",
    "const mediaFiles = new Set();",
    "counts.mediaRequests = 0;",
  ].join("\n"));
  server = replaceOnce(server, 'const font = path.match(', [
    'if (path.startsWith("/media/")) {',
    '        mediaUrls.add(url.href); mediaFiles.add(path);',
    '        counts.mediaRequests++; counts.mediaUrls = mediaUrls.size; counts.mediaFiles = mediaFiles.size;',
    '      }',
    '      const font = path.match(',
  ].join("\n"));
  write(join(trial, "serve.mjs"), server);
  process.exit(0);
}

assert.equal(mode, "instrument");
const registry = resolve(arg);
const config = join(root, ".cargo/config.toml");
assert.ok(read(config).includes("nsh-platform-windows-0.9.0"));
for (const name of ["nsh-core", "nsh-engine"]) {
  const crate = name + "-0.9.0";
  const folder = join(root, ".nsh/win", crate);
  assert.ok(!existsSync(folder));
  cpSync(join(registry, crate), folder, { recursive: true });
  appendFileSync(config, name + ' = { path = ".nsh/win/' + crate + '" }\n');
}

// Record the existing QuickJS collection. No extra heap walk or forced GC.
const core = ".nsh/win/nsh-core-0.9.0/src/image/";
patch(core + "loader.rs", [
  ["impl Loader {", [
    "#[doc(hidden)] pub static WHEEL_JS: Mutex<[u64; 7]> = Mutex::new([0; 7]);",
    "#[doc(hidden)] pub static WHEEL_DECODED: AtomicU64 = AtomicU64::new(0);",
    "#[doc(hidden)] pub static WHEEL_EVICTED: AtomicU64 = AtomicU64::new(0);",
    "#[doc(hidden)] pub static WHEEL_SOURCES: AtomicU64 = AtomicU64::new(0);",
    "impl Loader {",
    "    #[doc(hidden)] pub fn wheel_encoded(&self) -> (usize, usize) {",
    "        let encoded = lock(&self.encoded);",
    "        (encoded.entries.len(), encoded.used)",
    "    }",
  ].join("\n")],
]);
patch(core + "decoded.rs", [
  ["entry.1 += 1;", [
    "if entry.1 == 0 { super::loader::WHEEL_SOURCES.fetch_add(1, Ordering::Relaxed); }",
    "                    entry.1 += 1;",
    "                    super::loader::WHEEL_DECODED.fetch_add(1, Ordering::Relaxed);",
  ].join("\n")],
  ["naturals.remove(&key.source);", [
    "naturals.remove(&key.source);",
    "                        super::loader::WHEEL_SOURCES.fetch_sub(1, Ordering::Relaxed);",
  ].join("\n")],
  ["on_evict(&d.value);", "super::loader::WHEEL_EVICTED.fetch_add(1, Ordering::Relaxed);\n            on_evict(&d.value);"],
]);
patch(".nsh/win/nsh-engine-0.9.0/src/lib.rs", [
  ["self.read_memory();\n        self.last_gc", "self.read_memory(true);\n        self.last_gc"],
  ["self.read_memory();", "self.read_memory(false);"],
  ["fn read_memory(&mut self)", "fn read_memory(&mut self, gc: bool)"],
  ["let (js_heap, js_objects) = script.heap_usage();", [
    "let (js_heap, js_objects) = script.heap_usage();",
    "        if let Ok(mut sample) = nsh_core::image::loader::WHEEL_JS.lock() {",
    "            let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis();",
    "            *sample = [stamp as u64, js_heap, js_objects, self.state.core.node_count() as u64,",
    "                self.state.core.node_id_room() as u64, gc as u64, sample[6] + gc as u64];",
    "        }",
  ].join("\n")],
]);

// Reuse the own-process Win32 heap/commit queries. GPU is measured by the
// external Counters.cs sampler, and L3 is read under its lock without LRU hits.
const native = "ext/phoenix-native/src/";
const heap = read(join(here, "media-heap.rs"));
const pdh = heap.indexOf('#[link(name = "pdh")]');
const stats = heap.indexOf("#[derive(Debug, Clone, Default, JsObject)]");
assert.ok(pdh > 0 && stats > pdh);
let probe = heap.slice(0, pdh) + heap.slice(stats);
probe = replaceOnce(probe, "    pub gpu_valid: bool,\n    pub gpu_dedicated: usize,\n    pub gpu_shared: usize,", [
  "    pub js_stamp: usize,",
  "    pub js_heap: usize,",
  "    pub js_objects: usize,",
  "    pub nodes: usize,",
  "    pub node_slots: usize,",
  "    pub after_gc: bool,",
  "    pub gc_count: usize,",
  "    pub decodes: usize,",
  "    pub evictions: usize,",
  "    pub sources: usize,",
].join("\n"));
probe = replaceOnce(probe, [
  "        let (encoded_count, encoded_bytes) = encoded();",
  "        let measured = gpu();",
  "        let (gpu_dedicated, gpu_shared) = measured.unwrap_or_default();",
].join("\n"), [
  "        use std::sync::atomic::Ordering;",
  "        let (encoded_count, encoded_bytes) = loader::loader().wheel_encoded();",
  "        let js = *loader::WHEEL_JS.lock().unwrap();",
].join("\n"));
probe = replaceOnce(probe, "            gpu_valid: measured.is_some(),\n            gpu_dedicated,\n            gpu_shared,", [
  "            js_stamp: js[0] as usize,",
  "            js_heap: js[1] as usize,",
  "            js_objects: js[2] as usize,",
  "            nodes: js[3] as usize,",
  "            node_slots: js[4] as usize,",
  "            after_gc: js[5] != 0,",
  "            gc_count: js[6] as usize,",
  "            decodes: loader::WHEEL_DECODED.load(Ordering::Relaxed) as usize,",
  "            evictions: loader::WHEEL_EVICTED.load(Ordering::Relaxed) as usize,",
  "            sources: loader::WHEEL_SOURCES.load(Ordering::Relaxed) as usize,",
].join("\n"));
appendFileSync(join(root, native + "media.rs"), "\n" + probe);
const registration = "registry.module::<media::PhoenixMedia>();";
patch(native + "lib.rs", [[registration, registration + "\n    registry.module::<media::MemoryProbe>();"]]);

// Some client snapshots already warm images from this exact 25% threshold.
// Keep one List observer and deliver the same tokens to the client and driver.
const timeline = "src/features/Reading.tsx";
const markup = read(join(root, timeline)).split('testID="timeline"')[1]?.split("</List>")[0];
assert.ok(markup?.includes("observeRows(e.viewableItems)"), "Missing timeline observer");
if ((markup.match(/onViewableItemsChange=/g) ?? []).length > 1) {
  const threshold = "viewabilityConfig={{ itemVisibleThreshold: 0.25 }}";
  assert.equal(markup.split(threshold).length, 3, "Timeline and driver must share the same threshold");
  patch(timeline, [
    [" onViewableItemsChange={e => observeRows(e.viewableItems)} " + threshold, ""],
    ["onViewableItemsChange={e => visible(e.viewableItems)}",
      "onViewableItemsChange={e => { visible(e.viewableItems); observeRows(e.viewableItems); }}"],
  ]);
}

patch("src/ui/ManagedImage.tsx", [
  ['import { cleanup,', 'import { signal, cleanup,'],
  ["export function ManagedImage(", "export const wheelImages = signal(true);\nexport function ManagedImage("],
  ["() => !mediaHidden() && active()", "() => wheelImages() && !mediaHidden() && active()"],
]);
patch("verify/endurance.ts", [
  ['import { effect,', [
    'import { MemoryProbe } from "phoenix-native";',
    'import { wheelImages } from "../src/ui/ManagedImage";',
    'import { effect,',
  ].join("\n")],
  ['perf: perfStats(),', 'perf: perfStats(), memory: MemoryProbe.sample(),'],
  ['await send("settled");', [
    'await send("settled");',
    '  phase = "release";',
    '  wheelImages.set(false);',
    '  await sleep(7500);',
    '  await send("unbound");',
    '  MemoryProbe.dropEncoded();',
    '  await sleep(7500);',
    '  await send("no-encoded");',
    '  MemoryProbe.dropDecoded();',
    '  await sleep(7500);',
    '  await send("no-decoded");',
  ].join("\n")],
  ['main?.hide();\n  await sleep(5000);', 'main?.hide();\n  await sleep(7500);'],
  ['main?.show();', 'wheelImages.set(true);\n  main?.show();'],
  ['await send("restored");', 'await send("restored");\n  await sleep(6000);\n  await send("resume-stable");'],
]);
