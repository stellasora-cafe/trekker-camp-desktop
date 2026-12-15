#!/bin/bash
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail
if [ "$(uname -s)" != Darwin ]; then echo "Requires a macOS graphical session" >&2; exit 2; fi
nsh --version | grep -F 'nsh 0.9.0 '
src=$(cd "$(dirname "$0")/.." && pwd)
if [[ -n "${PHOENIX_TEST_FONTS:-}" ]]; then
  PHOENIX_TEST_FONTS=$(cd "$PHOENIX_TEST_FONTS" && pwd)
fi
if [[ -n "${PHOENIX_TEST_EMOJI:-}" ]]; then
  PHOENIX_TEST_EMOJI=$(cd "$PHOENIX_TEST_EMOJI" && pwd)
fi
run=$(mktemp -d "${TMPDIR:-/tmp}/phoenix-native.XXXXXXXX")
echo "$run"
cd "$run"
cp -R "$src"/{App.tsx,App.test.tsx,tsconfig.json,nsh.json,nsh.lock,src,assets,tests,verify} .
mkdir -p ext/phoenix-native
cp -R "$src"/ext/phoenix-native/{Cargo.toml,Cargo.lock,src} ext/phoenix-native

# Each open() has its own data directory and therefore its own Keychain account.
# Bound every one of them to a service that exists only for this run.
service="cafe.stellasora.camp.phoenix.uitest.$(/usr/bin/uuidgen)"
key_exists() {
  /usr/bin/security find-generic-password -s "$service" >/dev/null 2>&1
}
if key_exists; then
  echo "Test Keychain service already exists" >&2
  exit 1
else
  test "$?" = 44 || { echo "Keychain lookup failed" >&2; exit 1; }  # errSecItemNotFound (-25300)
fi
server=
finish_tests() {
  if [[ -n "$server" ]]; then
    kill "$server" 2>/dev/null || true
    wait "$server" 2>/dev/null || true
    server=
  fi
  while true; do
    if key_exists; then
      /usr/bin/security delete-generic-password -s "$service" >/dev/null || return 1
    else
      test "$?" = 44 || return 1
      break
    fi
  done
}
trap 'finish_tests || echo "Check test Keychain service $service" >&2' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
echo "$service" > test-service.txt
node --input-type=module - "$service" <<'JS' | tee ui.log
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
const read = file => readFileSync(file, "utf8");
function replaceOnce(text, anchor, replacement) {
  assert.equal(text.split(anchor).length, 2, "Expected one " + anchor);
  return text.replace(anchor, replacement);
}
const service = process.argv[2];
assert.match(service, /^cafe\.stellasora\.camp\.phoenix\.uitest\.[a-f\d-]{36}$/i);
const vault = "ext/phoenix-native/src/system_vault.rs";
writeFileSync(vault, replaceOnce(read(vault), '"cafe.stellasora.camp.phoenix.vault.v1"', JSON.stringify(service)));
writeFileSync("nsh.json", replaceOnce(read("nsh.json"), '"cafe.stellasora.camp.phoenix"', '"cafe.stellasora.camp.phoenix.uitest"'));
const probes = "src/platform/tests/";
// Use the existing persistent-storage branch in this isolated macOS host.
writeFileSync(probes + "KeychainProbe.tsx", read(probes + "PlatformProbe.tsx").replaceAll('"windows"', '"macos"'));
let test = replaceOnce(read("verify/native.ts"), "launch({ width, height,", 'launch({ platform: "macos", width, height,');
const logout = 'await app.waitFor("logout");';
test = replaceOnce(test, logout, logout + '\n    expect(app.shows("当前设备仅在本次运行保留登录和草稿")).toBe(false);');
if (process.env.PHOENIX_TEST_FONTS) {
  const preview = 'await app.waitFor("preview-n79-0");';
  test = replaceOnce(test, preview, preview + `
    const bold = () => app.spanStyle("id:note-n80 >> text:旅人");
    await app.waitUntil(() => bold().fontFamily === "MiSans", { timeout: 18000 });
    expect(bold().fontWeight).toBe(630);`);
} else {
  console.log("SKIP MiSans registration and weights (PHOENIX_TEST_FONTS unset)");
}
writeFileSync("verify/native.test.ts", test);
JS
cat >> verify/native.test.ts <<'TS'

test("macOS Keychain session and draft isolation", async () => {
  const app = await open("../src/platform/tests/KeychainProbe.tsx", { platform: "macos" });
  await app.waitFor("有本机目录");
  await app.press("读写");
  await app.waitFor("本机加密可用", { timeout: 60000 });
  expect(app.storage()).toEqual({});
  await app.press("清理");
  await app.waitFor("已清理");
  expect(app.storage()).toEqual({});
}, 120000);

test("macOS marked text, return and Command+Enter", async () => {
  const app = await open("../App.tsx", launch({ platform: "macos" }));
  await app.waitFor("login");
  await app.press("login");
  await app.waitFor("note-n80");
  await app.press("nav-compose");
  await app.waitFor("post-text");
  const posts = () => app.requests().filter(req => req.url.endsWith("/notes/create"));
  await app.type("post-text", "旅人");
  await app.compose("post-text", "yingdi");
  await app.waitUntil(() => app.accessibility("post-send")?.disabled === true);
  await app.keyboard.press("mod+enter");
  expect(posts()).toHaveLength(0);
  await app.compose("post-text", "");
  await app.waitUntil(() => app.accessibility("post-send")?.disabled === false);
  expect(app.value("post-text")).toBe("旅人");
  await app.keyboard.press("Enter");
  await app.type("post-text", "营地・ほし");
  expect(posts()).toHaveLength(0);
  await app.keyboard.press("mod+enter");
  await app.waitFor("note-n82");
  expect(posts()).toHaveLength(1);
  expect(JSON.parse(posts()[0].body!).text).toBe("旅人\n营地・ほし");
}, 120000);
TS
export CARGO_BUILD_JOBS=${CARGO_BUILD_JOBS:-2}
cargo test --manifest-path ext/phoenix-native/Cargo.toml --locked
nsh check
# The loopback server also exercises recovery and updates without private fonts.
npm install --prefix "$run" --no-save --no-package-lock --ignore-scripts --no-audit --no-fund ws@8.23.1
node verify/native-fixture.mjs 30287 &
server=$!
for i in {1..100}; do
  kill -0 "$server"
  if test -f fixture.ready; then break; fi
  sleep .1
done
test -f fixture.ready
nsh test verify/native.test.ts --target macos --junit macos.xml 2>&1 | tee -a ui.log
key_exists || { echo "No item in the isolated Keychain service" >&2; exit 1; }
node verify/native-results.mjs . macos
finish_tests
trap - EXIT HUP INT TERM
cp "$src/ext/phoenix-native/src/system_vault.rs" ext/phoenix-native/src/system_vault.rs
cp "$src/src/app/resources.ts" src/app/resources.ts
cp "$src/src/features/Welcome.tsx" src/features/Welcome.tsx
cp "$src/nsh.json" nsh.json
nsh package --target macos --out "$run/out"
