// SPDX-License-Identifier: Apache-2.0
// Run from the desktop repository with the NSH 0.9.0 Windows toolchain prepared.
// Only the ignored mfm-check copy imports the local comparison media and the meter.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../../", import.meta.url));
const artifacts = resolve(source, "../artifacts/phoenix");
const release = process.argv.includes("--release");
const lab = join(artifacts, release ? "mfm-check/release-frames" : "mfm-check/frames");
const stage = join(lab, "phoenix");
const runDir = "render-" + Date.now();
const out = join(lab, runDir);
console.log("Writing MFM measurements to " + out);
const input = join(artifacts, "bench/input");
const home = join(artifacts, "tool/nsh");
const ui = join(stage, "src/ui");
mkdirSync(out, { recursive: true });
for (const part of ["App.tsx", "App.test.tsx", "assets", "src", "tests", "tsconfig.json",
  "nsh.json", "nsh.lock", "ext/phoenix-native/Cargo.toml", "ext/phoenix-native/Cargo.lock", "ext/phoenix-native/src"]) {
  cpSync(join(source, part), join(stage, part), { recursive: true });
}
for (const path of ["MiSans-Regular.ttf", "MiSans-Bold.ttf", "emoji/camp.png", "media/000.gif"]) {
  cpSync(join(input, path), join(ui, "mfm-fixture", path));
}
const entry = readFileSync(join(ui, "MfmRenderBench.ts"), "utf8").replaceAll("../render/", "../" + runDir + "/");
writeFileSync(join(ui, "MfmRenderBench.test.ts"), entry);

function instrument(path, imports, edits) {
  const file = join(stage, "src", path);
  let code = readFileSync(file, "utf8");
  for (const [from, to] of edits) {
    assert.equal(code.split(from).length, 2, path + " changed at " + from);
    code = code.replace(from, to);
  }
  writeFileSync(file, code.replace(/^import /m, imports + "\nimport "));
}
instrument("features/CampView.tsx", `import regular from "../ui/mfm-fixture/MiSans-Regular.ttf";
import bold from "../ui/mfm-fixture/MiSans-Bold.ttf";
import camp from "../ui/mfm-fixture/emoji/camp.png";
import wide from "../ui/branding/wordmark-light-v1.png";
import gif from "../ui/mfm-fixture/media/000.gif";
import { mapFixture } from "../ui/MfmRenderMeter";`, [
  ["value={app.asset}", "value={src => mapFixture(app.asset(src), gif.url, camp.url, wide.url)}"],
  ["value={app.fontFamily}", 'value={() => regular === bold ? regular : "invalid font fixture"}'],
]);
instrument("features/NoteCard.tsx", 'import { measured, meterId, toggleMeter } from "../ui/MfmRenderMeter";\nimport { PhoenixMfm } from "phoenix-native";', [
  ["<View style={{ maxHeight: folded()", "<View testID={meterId()} onLayout={e => measured(e.bounds.size.width, e.bounds.size.height)} style={{ maxHeight: folded()"],
  ['toggle={() => expanded.set(opened() ? "" : p.note.id)}',
    'toggle={() => { toggleMeter(!opened(), p.note.text ?? "", () => PhoenixMfm.benchUs()); expanded.set(opened() ? "" : p.note.id); }}'],
]);

// The probe records the on-screen draw pass only. Both the main and secondary
// window path submit through SwapChain::present. File I/O follows the timestamp.
const vendor = join(lab, "nsh-platform-windows-0.9.0");
const cargoHome = process.env.CARGO_HOME || join(process.env.USERPROFILE, ".cargo");
const registry = join(cargoHome, "registry/src");
const cached = readdirSync(registry).map(dir => join(registry, dir, "nsh-platform-windows-0.9.0"))
  .find(path => existsSync(join(path, "src/render.rs")));
assert.ok(cached, "The NSH 0.9.0 Windows host must already be in the local Cargo cache");
cpSync(cached, vendor, { recursive: true });
const config = join(stage, ".cargo");
mkdirSync(config, { recursive: true });
writeFileSync(join(config, "config.toml"), `paths = [${JSON.stringify(vendor)}]
[profile.dev.package."*"]
debug = false
[profile.dev.package."phoenix-native"]
debug = false
`);

function patch(file, from, to, count = 1) {
  const src = readFileSync(file, "utf8").replaceAll("\r\n", "\n");
  assert.equal(src.split(from).length, 1 + count, file + " changed at " + from);
  writeFileSync(file, src.replaceAll(from, to));
}
const now = "std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_micros()";
patch(join(stage, "ext/phoenix-native/src/mfm.rs"), "impl PhoenixMfm {", `impl PhoenixMfm {
    /// Windows wall-clock timestamp for the isolated render probe, in microseconds.
    pub fn bench_us() -> f64 { ${now} as f64 }
`);
const render = join(vendor, "src/render.rs");
patch(render, "fn draw_view_inner(", `thread_local! {
    static MFM_TAG: std::cell::Cell<(u64,u8)> = const { std::cell::Cell::new((0,0)) };
    static MFM_DRAWN: std::cell::Cell<(u8,u128)> = const { std::cell::Cell::new((0,0)) };
    static MFM_VISIBLE: std::cell::Cell<(u64,u8)> = const { std::cell::Cell::new((0,0)) };
    static MFM_SENT: std::cell::Cell<u64> = const { std::cell::Cell::new(0) };
}

pub(crate) fn mfm_bitmap(mask: u8) {
    if MFM_TAG.get().1 & mask != 0 {
        MFM_DRAWN.set((MFM_DRAWN.get().0 | mask, ${now}));
    }
}

fn draw_view_inner(`);
patch(join(vendor, "src/image.rs"), "        };\n        return;\n    }\n    let saved = cx.transform;",
  `        };
        if let Some(source) = source {
            if source.uri.ends_with("/mfm-fixture/emoji/camp.png") {
                crate::render::mfm_bitmap(1);
            } else if source.uri.ends_with("/mfm-fixture/media/000.gif") {
                crate::render::mfm_bitmap(2);
            }
        }
        return;
    }
    let saved = cx.transform;`);
patch(render, "view.set_painted(painted);", `view.set_painted(painted);
        if painted.is_some()
            && let Some(raw) = state.props.test_id.as_deref().and_then(|s| s.strip_prefix("MFM/"))
            && let Some((epoch, mask)) = raw.split_once('/')
            && let (Ok(n), Ok(bits)) = (epoch.parse::<u64>(), mask.parse::<u8>()) {
            MFM_TAG.set((n,bits));
        }`);
patch(render, "let started = fps.as_ref().map(|_| std::time::Instant::now());", `MFM_TAG.set((0,0));
    MFM_DRAWN.set((0,0));
    let mfm_start = ${now};
    let started = fps.as_ref().map(|_| std::time::Instant::now());`, 2);
patch(render, "let painted = started.map(|s| s.elapsed());", `let mfm_paint = ${now};
    let painted = started.map(|s| s.elapsed());`, 2);
patch(render, "if let (Some(fps), Some(painted)) = (&fps, painted) {", `let mfm_present = ${now};
            let (epoch, required) = MFM_TAG.get();
            let (drawn_mask, bitmap_at) = MFM_DRAWN.get();
            // Partial redraws retain previously submitted pixels of this activation.
            let (prev, old_mask) = MFM_VISIBLE.get();
            let visible = if prev == epoch { old_mask | drawn_mask } else { drawn_mask };
            if epoch != 0 { MFM_VISIBLE.set((epoch, visible)); }
            let tag = epoch * 2 + u64::from(visible == required);
            if epoch != 0 && MFM_SENT.replace(tag) != tag {
                use std::io::Write;
                if let Some(path) = std::env::var_os("MFM_RENDER_LOG")
                    && let Ok(mut out) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
                    let _ = writeln!(out, "{tag} {mfm_start} {mfm_paint} {mfm_present} {visible} {bitmap_at}");
                }
            }
            if let (Some(fps), Some(painted)) = (&fps, painted) {`, 2);

// Keep each profile in an independent, ignored experiment directory.
const env = {
  ...process.env,
  CARGO_INCREMENTAL: "0", CARGO_BUILD_JOBS: "1", CARGO_NET_OFFLINE: "true", CARGO_PROFILE_DEV_DEBUG: "0",
  CARGO_TARGET_DIR: join(lab, "target"), NSH_HOME: home, NSH_CACHE: join(lab, "cache"),
  APPDATA: join(lab, "r"), LOCALAPPDATA: join(lab, "l"), MFM_RENDER_LOG: join(out, "present.log"),
};
for (const path of [env.APPDATA, env.LOCALAPPDATA]) mkdirSync(path, { recursive: true });

const result = spawnSync(join(home, "bin/nsh.exe"), [
  "test", ...(release ? ["--release"] : []), "-j", "1", "src/ui/MfmRenderBench.test.ts",
  "--target", "windows", "--junit", "../" + runDir + "/verify.xml",
], { cwd: stage, env, encoding: "utf8", windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
if (result.error) throw result.error;
const log = result.stdout + "\n" + result.stderr;
writeFileSync(join(out, "windows.log"), log);
if (result.status !== 0) throw new Error(log.slice(-4000));

const frames = new Map();
for (const line of readFileSync(join(out, "present.log"), "utf8").trim().split(/\r?\n/)) {
  const [tag, start, paint, submitted, visible, bitmapAt] = line.split(" ").map(Number);
  assert.ok(tag && start <= paint && paint <= submitted, "Invalid native frame: " + line);
  assert.ok(!frames.has(tag), "Duplicate render marker " + tag);
  frames.set(tag, { start, paint, submitted, visible, bitmapAt });
}

const rows = [];
for (const [, payload] of log.matchAll(/MFM_RENDER (\{[^\r\n]+\})/g)) {
  const m = JSON.parse(payload);
  const { epochUs, name, run, ...sample } = m;
  const ready = frames.get(epochUs * 2 + 1);
  assert.ok(ready, "No Windows Present for " + name + "/" + run);
  const first = frames.get(epochUs * 2) ?? ready;
  assert.ok(first.submitted >= epochUs && ready.submitted >= first.submitted);
  assert.equal(ready.visible, m.mediaMask);
  if (m.mediaMask) assert.ok(ready.start <= ready.bitmapAt && ready.bitmapAt <= ready.paint);
  const png = readFileSync(join(out, name + "-" + run + ".png"));
  assert.equal(png.length, m.pngBytes);
  assert.equal(png.readUInt32BE(0), 0x89504e47);
  const row = {
    name, run, ...sample, pixelWidth: png.readUInt32BE(16), pixelHeight: png.readUInt32BE(20),
    firstMask: first.visible, readyMask: ready.visible,
    bitmapMs: ready.bitmapAt ? (ready.bitmapAt - epochUs) / 1000 : -1,
    firstSubmitMs: (first.submitted - epochUs) / 1000,
    readyDrawMs: (ready.start - epochUs) / 1000, paintMs: (ready.paint - ready.start) / 1000,
    presentMs: (ready.submitted - ready.paint) / 1000, readySubmitMs: (ready.submitted - epochUs) / 1000,
  };
  rows.push(row);
}
assert.equal(rows.length, 66);
assert.equal(new Set(rows.map(r => r.name)).size, 6);
const fields = Object.keys(rows[0]);
const csv = [fields.join(","), ...rows.map(row => fields.map(field =>
  typeof row[field] === "number" ? +row[field].toFixed(4) : row[field]).join(","))];
const csvName = release ? "mfm-windows-release.csv" : "mfm-windows.csv";
writeFileSync(join(out, csvName), csv.join("\n") + "\n");
const report = [];
for (const name of new Set(rows.map(r => r.name))) {
  const current = rows.filter(r => r.name === name);
  assert.deepEqual(current.map(r => r.run), Array.from({ length: 11 }, (_, n) => n + 1));
  const warm = current.slice(1);
  const stats = { name, firstMs: current[0].readySubmitMs };
  for (const field of ["parseUs", "transferUs", "callUs", "layoutMs", "bitmapMs", "firstSubmitMs",
    "paintMs", "presentMs", "readySubmitMs", "driverMs", "pngMs"]) {
    const values = warm.map(r => r[field]).sort((a, b) => a - b);
    const n = values.length;
    stats[field] = +((values[(n - 1) >> 1] + values[n >> 1]) / 2).toFixed(4);
    if (field === "readySubmitMs") stats.p95Ms = values[Math.ceil(n * 0.95) - 1];
  }
  report.push(stats);
}
writeFileSync(join(out, "summary.json"), JSON.stringify(report, null, 2) + "\n");
console.table(report);
