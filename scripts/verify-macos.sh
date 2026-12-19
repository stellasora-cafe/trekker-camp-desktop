#!/bin/bash
# SPDX-FileCopyrightText: trekker-camp contributors
# SPDX-License-Identifier: Apache-2.0

set -euo pipefail
case "${1:-}" in
  --ci|--release|--adhoc-release) mode=$1 ;;
  *) echo "Usage: bash scripts/verify-macos.sh --ci|--release|--adhoc-release" >&2; exit 2 ;;
esac

version=$(node -p "require('./mygo.json').version")
dir=build/darwin-universal
dmg="$dir/trekker-camp-$version.dmg"
hdiutil verify "$dmg"
mount=$(mktemp -d)
trap 'rmdir "$mount"' EXIT
hdiutil attach -readonly -nobrowse -noautoopen -mountpoint "$mount" "$dmg"
trap 'hdiutil detach "$mount" && rmdir "$mount"' EXIT

# Verify the copy users actually install, not just the staging directory.
app="$mount/TrekkerCamp.app"
codesign --verify --deep --strict "$app"
for arch in arm64 x86_64; do
  lipo "$app/Contents/MacOS/TrekkerCamp" -verify_arch "$arch"
done
test "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" = "$version"
test "$(plutil -extract CFBundleIdentifier raw "$app/Contents/Info.plist")" = "$(node -p "require('./mygo.json').identifier")"

node --input-type=module - "$app/Contents/Resources" "$mode" <<'JS'
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { validateResourceFiles } from './scripts/package-files.mjs';
const [, , root, mode] = process.argv;
const files = new Set();
for (const entry of readdirSync(join(root, 'resources'), { recursive: true, withFileTypes: true })) {
	if (entry.isDirectory()) continue;
	if (!entry.isFile()) throw new Error(`Unexpected resource: ${entry.name}`);
	files.add(relative(root, join(entry.parentPath, entry.name)));
}
validateResourceFiles(files, mode !== '--ci');
const meta = JSON.parse(readFileSync(join(root, 'resources/release.json')));
const { version } = JSON.parse(readFileSync('mygo.json'));
if (meta.version !== version) throw new Error('Resource version mismatch');
if (mode !== '--ci') {
	const prefix = mode === '--adhoc-release' ? 'macos-adhoc-v' : 'macos-v';
	if (meta.sourceTag !== prefix + version || meta.assetsDirty !== false ||
		!/^[0-9a-f]{40}$/.test(meta.assetsRevision) || meta.assetsRevision !== process.env.CAMP_DESKTOP_ASSETS_REVISION ||
		!files.has('resources/about/organization.png')) throw new Error('Missing or mismatched official release assets');
}
JS

if [[ "$mode" == --adhoc-release ]]; then
  codesign -dv --verbose=4 "$app" 2>&1 | grep -Fx 'Signature=adhoc'
elif [[ "$mode" == --release ]]; then
  codesign --verify --strict "$dmg"
  xcrun stapler validate "$app"
  xcrun stapler validate "$dmg"
  spctl --assess --type execute --verbose "$app"
  spctl --assess --type open --context context:primary-signature --verbose "$dmg"
fi
(cd "$dir" && shasum -a 256 "trekker-camp-$version.dmg" > SHA256SUMS)
