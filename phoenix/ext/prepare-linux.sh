#!/bin/bash
# SPDX-License-Identifier: Apache-2.0
# Stage a private build root. Never edit the user's Cargo config or crate cache.
set -euo pipefail
src=$(cd "$(dirname "$0")/.." && pwd)
test "$(uname -s)" = Linux
nsh --version | grep -q 'nsh 0.9.0 '
mkdir "${1:?pass a fresh staging directory}"
cd "$1"
cp -r "$src"/{App.tsx,App.test.tsx,tsconfig.json,nsh.json,nsh.lock,src,assets,tests,verify} .
mkdir -p ext/phoenix-native .cargo .nsh/linux
cp -r "$src"/ext/phoenix-native/{Cargo.toml,Cargo.lock,src} ext/phoenix-native
registry=${CARGO_HOME:-"$HOME/.cargo"}/registry/src/index.crates.io-1949cf8c6b5b557f
for name in nsh-linux-app nsh-platform-linux; do
  crate="$registry/$name-0.9.0"
  if ! test -f "$crate/Cargo.toml"; then
    cargo info "$name@0.9.0" --registry crates-io >/dev/null
  fi
  cp -r "$crate" .nsh/linux
done
patch -d .nsh/linux -p0 --fuzz=0 --batch --forward <"$src/ext/nsh-linux-0.9.0.patch"
echo 'paths = [".nsh/linux/nsh-linux-app-0.9.0", ".nsh/linux/nsh-platform-linux-0.9.0"]' > .cargo/config.toml
