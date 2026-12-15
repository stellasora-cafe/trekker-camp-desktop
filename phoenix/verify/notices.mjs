// SPDX-License-Identifier: Apache-2.0
// Usage: node verify/notices.mjs <staged Windows app> <nsh package log> [NSH Rust workspace]
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";

const project = fileURLToPath(new URL("../", import.meta.url));
const [app, log, rustWorkspace] = process.argv.slice(2);
if (!app || !log) throw Error("Expected the Windows staging directory and its NSH package log.");
const output = resolve(app);
if (output === resolve(project)) throw Error("Stage notices separately from the source project.");
const workspace = resolve(rustWorkspace ?? join(project, ".nsh/rust-describe"));
const target = "x86_64-pc-windows-msvc";
const runner = "nsh-app-phoenix-native-windows-app";
const revision = "607cbe5084f607e73510e41dfc7fd2d605214c71";
const text = file => readFileSync(file, "utf8");
const run = (cmd, args) => execFileSync(cmd, args, {
  cwd: workspace, encoding: "utf8", windowsHide: true, maxBuffer: 32 * 1024 * 1024,
}).trim();

// NSH strips optional modules at package time. Its default Cargo features also
// include code that never went into this release. Use this build's choices.
const bytes = readFileSync(log);
const report = stripVTControlCharacters(bytes.toString(bytes[0] === 0xff && bytes[1] === 0xfe ? "utf16le" : "utf8"));
const features = [...report.matchAll(/keep \x60([\w-]+)\x60:/g)].map(m => m[1]).sort();
if (!features.includes("js") || new Set(features).size !== features.length) {
  throw Error("Expected the log of one NSH package build, including its feature selections.");
}
// NSH 0.9 emits both selections for Sound. The Windows runner builds it
// under media, while sound is the Linux runner's Cargo feature.
const cargoFeatures = features.filter(feature => feature !== "sound" || !features.includes("media"));
const args = ["--manifest-path", join(workspace, "windows-app/Cargo.toml"), "--offline", "--locked",
  "--no-default-features", "--features", cargoFeatures.join(",")];
const tree = run("cargo", ["tree", ...args, "--edges", "normal,no-proc-macro", "--target", target, "--prefix", "none", "--format", "{p}"]);
const names = new Set(tree.split(/\r?\n/).map(line => line.split(" (")[0]));
const graph = JSON.parse(run("cargo", ["metadata", ...args, "--filter-platform", target, "--format-version", "1"]));
const packages = graph.packages.filter(p => names.has(p.name + " v" + p.version));
if (packages.length !== names.size || !packages.some(p => p.name === runner)) {
  throw Error("The runner dependency graph does not match the locked Cargo metadata.");
}
const windows = packages.find(p => p.name === "nsh-platform-windows");
const windowsPath = resolve(workspace, "../win/nsh-platform-windows-0.9.0/Cargo.toml");
if (!windows || windows.source || resolve(windows.manifest_path) !== windowsPath) {
  throw Error("Build with the staged Phoenix Windows text services patch.");
}
const external = packages.filter(p => p.source || p === windows);
if (!external.some(p => p.name === "mfm-rs" && p.source.endsWith("#" + revision)) ||
    !external.some(p => p.name === "nsh-windows-app" && p.version === "0.9.0")) {
  throw Error("Review the NSH and mfm-rs notices for the new dependency versions.");
}

const files = new Map();
function include(source, destination) {
  if (!lstatSync(source).isFile()) throw Error("Expected a regular file for " + destination);
  if (/^(?:[\\/]|[A-Za-z]:)|(?:^|[\\/])\.\.(?:[\\/]|$)/.test(destination)) throw Error("Invalid destination.");
  files.set(destination, source);
}
function entries(directory) {
  return readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "en"));
}

// Only the application source and published branding are copied. No caches,
// generated hosts, test accounts, credentials, logs or local configuration.
const branding = [
  "assets/app-icon-512-v1.png",
  "src/ui/branding/app-icon-192-v1.png",
  "src/ui/branding/wordmark-light-v1.png",
];
const phoenix = JSON.parse(text(join(project, "nsh.json")));
const inventory = {
  id: phoenix.id, version: phoenix.version, build: phoenix.build,
  filesByLicense: {}, supportingFiles: [], branding, generatedIcon: "nsh/icon.ico",
  brandingNotice: "Branding.md", icons: "Tabler Icons 3.35.0 (outline)",
  bundledFonts: features.includes("math") ? [{
    name: "KaTeX", license: "OFL-1.1", embeddedIn: "nsh-base",
    notice: "rust/nsh-base-0.9.0/fonts/katex.LICENSE.txt",
  }] : [],
};
function source(path) {
  const file = join(project, path);
  include(file, "source/phoenix/" + path);
  if (/\.(?:tsx?|rs|mjs|ps1|sh|cs|cpp|toml|patch|py)$/.test(path)) {
    const license = text(file).slice(0, 500).match(/SPDX-License-Identifier:\s*([^\r\n]+)/)?.[1].trim();
    const catalog = path === "src/features/EmojiCatalog.ts" && license === "MIT AND Unicode-3.0";
    if (catalog) {
      const notices = ["emoji-misskey.txt", "LICENSE-CLDR.txt", "LICENSE-EMOJILIB.txt"];
      for (const notice of notices) {
        if (!existsSync(join(project, "LICENSES", notice))) throw Error("Missing " + notice);
      }
      inventory.emojiCatalog = { source: "@misskey-dev/emoji-data 17.0.3", path, license, notices };
    } else if (!["Apache-2.0", "AGPL-3.0-only", "MIT"].includes(license)) throw Error("Verify the SPDX notice in " + path);
    (inventory.filesByLicense[license] ??= []).push(path);
  } else if (!branding.includes(path) && !path.startsWith("LICENSES/")) inventory.supportingFiles.push(path);
}
function sources(dir, extensions) {
  for (const entry of entries(join(project, dir))) {
    const file = dir + "/" + entry.name;
    if (entry.isDirectory()) sources(file, extensions);
    else if (entry.isFile() && extensions.test(entry.name)) source(file);
  }
}
for (const path of [".gitattributes", "App.tsx", "App.test.tsx", "nsh.json", "nsh.lock", "tsconfig.json",
  "ext/prepare-windows.ps1", "ext/stage-windows.ps1", "ext/nsh-windows-0.9.0.patch",
  "ext/prepare-linux.sh", "ext/nsh-linux-0.9.0.patch", "ext/phoenix-native/Cargo.toml", "ext/phoenix-native/Cargo.lock",
  "src/ui/branding/RIGHTS.md", "src/ui/LICENSE-Tabler.txt", ...branding]) source(path);
source("BUILD.md");
source("verify/Dockerfile");
sources("src", /\.(?:tsx?|mjs)$/);
sources("tests", /\.tsx?$/);
sources("verify", /\.(?:tsx?|mjs|ps1|sh|cs|rs|cpp|py)$/);
sources("ext/phoenix-native/src", /\.rs$/);
for (const path of ["benchmarks/windows/Counters.cs", "benchmarks/linux/Dockerfile", "benchmarks/prepare.mjs"]) {
  const helper = join(project, "..", path);
  if (existsSync(helper)) include(helper, "source/" + path);
}
for (const item of entries(join(project, "LICENSES"))) {
  if (!item.isFile() || !/^(?:NOTICE|[\w.-]+\.(?:txt|md))$/.test(item.name)) continue;
  const path = "LICENSES/" + item.name;
  source(path);
  include(join(project, path), item.name === "NOTICE" ? "NOTICE" : path);
}
// Keep the generated runner's lock alongside the selected runtime inventory.
// This lock contains all targets, unlike the Windows-only list below.
const lock = join(workspace, "Cargo.lock");
for (const [, origin] of text(lock).matchAll(/^source = "([^"]+)"/gm)) {
  if (origin !== "registry+https://github.com/rust-lang/crates.io-index" &&
      origin !== "git+https://github.com/HePudding/mfm-rs.git?rev=" + revision + "#" + revision) {
    throw Error("Review the new runner dependency source before including the lock.");
  }
}
include(lock, "LICENSES/windows-runner-Cargo.lock");

// The standard library ships its own list of bundled components.
const rustDocs = join(run("rustc", ["--print", "sysroot"]), "share/doc/rust");
for (const path of ["COPYRIGHT-library.html", "licenses/Apache-2.0.txt", "licenses/MIT.txt"]) {
  include(join(rustDocs, path), "LICENSES/rust-std/" + path);
}

// A few upstream workspaces publish crates without their shared license file.
const shared = new Map([
  ["base64-simd@0.8.0", "Nugine-simd-MIT.txt"], ["hex-simd@0.8.0", "Nugine-simd-MIT.txt"],
  ["vsimd@0.8.0", "Nugine-simd-MIT.txt"], ["taffy@0.16.1", "Taffy-MIT.txt"],
  ["wuff@0.2.10", "Wuff-MIT.txt"], ["mac@0.1.1", "rust-std/licenses/Apache-2.0.txt"],
  ["gpu-descriptor@0.3.2", "rust-std/licenses/Apache-2.0.txt"],
  ["gpu-descriptor-types@0.2.0", "rust-std/licenses/Apache-2.0.txt"],
  ["profiling@1.0.18", "rust-std/licenses/Apache-2.0.txt"],
  ["spirv@0.4.0+sdk-1.4.341.0", "rust-std/licenses/Apache-2.0.txt"],
  ["hexf-parse@0.2.1", "CC0-1.0.txt"],
  ["qrcodegen@1.8.0", "qrcodegen-MIT.txt"],
  ["webview2-com@0.39.1", "webview2-rs-MIT.txt"],
  ["webview2-com-sys@0.39.1", "webview2-rs-MIT.txt"],
  ["webview2-com-macros@0.8.1", "webview2-rs-MIT.txt"],
]);
const nested = {
  "nsh-base": [
    ...(features.includes("math") ? ["fonts/katex.LICENSE.txt"] : []),
    ...(features.includes("emoji-picker") ? ["src/emoji_picker/emoji.LICENSE.txt"] : []),
  ],
  "nsh-js": ["third_party/llrt-types/LICENSE"],
  onig_sys: ["oniguruma/AUTHORS", "oniguruma/COPYING"],
  "quickjs-jit-sys": ["quickjs/LICENSE"],
  "regex-syntax": ["src/unicode_tables/LICENSE-UNICODE"],
  ring: ["third_party/fiat/LICENSE", "src/polyfill/once_cell/LICENSE-MIT", "src/polyfill/once_cell/LICENSE-APACHE"],
  "tracing-core": ["src/spin/LICENSE"],
  "zstd-sys": ["zstd/LICENSE", "zstd/COPYING"],
};
const notice = /^(?:licen[sc]e|copying|copyright|notice|unlicense|authors|patents|third.party.notices?)(?:[._-].*)?$/i;
const crates = external.map(p => {
  const folder = dirname(p.manifest_path);
  const id = p.name + "@" + p.version;
  const notices = [];
  const add = path => {
    const destination = "rust/" + p.name + "-" + p.version + "/" + path;
    include(join(folder, path), "LICENSES/" + destination);
    notices.push(destination);
  };
  if (p.name === "mfm-rs") {
    notices.push("mfm-rs-MIT.txt", "emoji-misskey.txt", "emoji-twemoji-parser.txt", "mfm-js-MIT.txt");
  } else if (p.repository === "https://github.com/longbridge/nsh" && p.version === "0.9.0") {
    notices.push("NSH-Apache-2.0.txt");
  } else if (p.repository === "https://github.com/erweixin/RaTeX" && p.version === "0.1.16") {
    notices.push("RaTeX-MIT.txt", "KaTeX-MIT.txt");
  } else if (shared.has(id)) {
    notices.push(shared.get(id));
  } else if (["quickjs-jit-core", "quickjs-jit-sys", "rust-i18n-support"].includes(p.name)) {
    const parent = external.find(q => q.repository === p.repository && q.version === p.version &&
      q.name === (p.name === "rust-i18n-support" ? "rust-i18n" : "quickjs-jit"));
    if (!parent) throw Error("Missing parent license for " + id);
    notices.push("rust/" + parent.name + "-" + parent.version + "/LICENSE");
  } else {
    for (const entry of entries(folder)) if (entry.isFile() && notice.test(entry.name)) add(entry.name);
  }
  for (const path of nested[p.name] ?? []) add(path);
  if (!p.license || !notices.length) throw Error("Review missing license text for " + id);
  const origin = p.name === "mfm-rs" ? p.repository + "/tree/" + revision :
    "https://crates.io/crates/" + p.name + "/" + p.version;
  const patch = p === windows ? "source/phoenix/ext/nsh-windows-0.9.0.patch" : undefined;
  return { name: p.name, version: p.version, license: p.license, origin, patch, notices };
});
for (const crate of crates) for (const notice of crate.notices) {
  if (!files.has("LICENSES/" + notice)) throw Error("Missing packaged notice for " + crate.name + ": " + notice);
}

for (const [name, file] of files) {
  const destination = join(output, name);
  mkdirSync(dirname(destination), { recursive: true });
  copyFileSync(file, destination);
}
const write = (name, value) => writeFileSync(join(output, "LICENSES", name), JSON.stringify(value, null, 2) + "\n");
write("phoenix.json", inventory);
write("rust-dependencies.json", { target, features, cargoFeatures, rustc: run("rustc", ["--version"]), crates });
console.log("Phoenix source and notices copied. " + crates.length + " runtime crates, " + files.size + " files plus 2 inventories.");
