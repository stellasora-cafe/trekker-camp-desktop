#!/bin/bash
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail
export CARGO_TARGET_DIR=/cache/target
export CARGO_HOME=/cache/cargo
export CARGO_NET_RETRY=4
export CARGO_TERM_COLOR=never
export RUSTFLAGS="-C link-arg=-fuse-ld=lld"
mkdir -p /cache/target /cache/cargo
cp -r /source/nsh-rust /work/nsh-rust
cp -r /source/gpui /work/gpui
for app in nsh-rust gpui; do
  cd /work/"$app"
  cargo tree -e normal --locked > /results/"$app"-tree.txt
  cargo build --locked --release --bin "phoenix-$app" > /results/"$app"-build.txt 2>&1 || {
    tail -n 40 /results/"$app"-build.txt
    exit 1
  }
  cp "/cache/target/release/phoenix-$app" /results/
  ldd "/results/phoenix-$app" > /results/"$app"-ldd.txt
  tail -n 3 /results/"$app"-build.txt
done
