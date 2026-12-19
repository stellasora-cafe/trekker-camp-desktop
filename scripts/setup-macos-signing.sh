#!/bin/bash
# SPDX-FileCopyrightText: trekker-camp contributors
# SPDX-License-Identifier: Apache-2.0

# Only run on the disposable GitHub-hosted release runner.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${GITHUB_REF:-}" == refs/tags/macos-v* ]]
: "${RUNNER_TEMP:?}" "${MACOS_CERTIFICATE_BASE64:?}" "${MACOS_CERTIFICATE_PASSWORD:?}"
: "${APPLE_TEAM_ID:?}" "${APPLE_ID:?}" "${APPLE_APP_SPECIFIC_PASSWORD:?}"
[[ "$APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]]

umask 077
cert=$(mktemp "$RUNNER_TEMP/camp-cert.XXXXXXXX")
trap 'rm -f "$cert"' EXIT
printf '%s' "$MACOS_CERTIFICATE_BASE64" | base64 -D > "$cert"
keychain="$RUNNER_TEMP/camp-signing.keychain-db"
password=$(openssl rand -hex 32)
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 7200 "$keychain"
security unlock-keychain -p "$password" "$keychain"
security import "$cert" -P "$MACOS_CERTIFICATE_PASSWORD" -T /usr/bin/codesign -f pkcs12 -k "$keychain"
security set-key-partition-list -S apple-tool:,apple: -k "$password" "$keychain" >/dev/null
security list-keychains -d user -s "$keychain"
identity=$(security find-identity -v -p codesigning "$keychain" |
  awk -F '"' -v team="$APPLE_TEAM_ID" '$2 ~ /^Developer ID Application: / && index($2, "(" team ")") {print $2}')
if [[ -z "$identity" || "$identity" == *$'\n'* ]]; then
  echo 'Expected exactly one valid Developer ID Application certificate for the configured team.' >&2
  exit 1
fi

xcrun notarytool store-credentials camp-notary --keychain "$keychain" \
  --apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" --password "$APPLE_APP_SPECIFIC_PASSWORD" --validate

# MyGo reads its notary profile from the build checkout. No credentials go in the file.
unset MACOS_CERTIFICATE_BASE64 MACOS_CERTIFICATE_PASSWORD APPLE_APP_SPECIFIC_PASSWORD APPLE_ID APPLE_TEAM_ID
node --input-type=module - "$identity" "$keychain" <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';
const [, , signingIdentity, keychain] = process.argv;
const config = JSON.parse(readFileSync('mygo.json'));
config.macos = { ...config.macos, signingIdentity, notarize: { keychainProfile: 'camp-notary', keychain } };
writeFileSync('mygo.json', JSON.stringify(config, null, 2) + '\n');
JS
