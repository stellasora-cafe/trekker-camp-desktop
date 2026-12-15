#!/bin/bash
# SPDX-License-Identifier: Apache-2.0
# Shared by the GTK test containers. App sources and SDK are read-only inputs.
set -euo pipefail
test -f /.dockerenv
export NSH_HOME=/opt/nsh NSH_CACHE=/cache/nsh CARGO_HOME=/cache/cargo CARGO_TARGET_DIR=/cache/phoenix-tsx
export PATH=/opt/nsh/bin:$PATH RUSTFLAGS="-C link-arg=-fuse-ld=lld" CARGO_BUILD_JOBS=${CARGO_BUILD_JOBS:-1}
export CARGO_NET_RETRY=3 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0
# Match the local Web reference and the Windows visual fixture.
export TZ=Asia/Shanghai
export GSK_RENDERER=gl LIBGL_ALWAYS_SOFTWARE=1 GTK_A11Y=none XDG_RUNTIME_DIR=/tmp/runtime
export HOME=/tmp/profile XDG_DATA_HOME=/tmp/profile/data XDG_CONFIG_HOME=/tmp/profile/config XDG_CACHE_HOME=/tmp/profile/cache
export GNOME_KEYRING_CONTROL="$XDG_RUNTIME_DIR/keyring"
mkdir -p -m 700 "$HOME" "$XDG_DATA_HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME" "$GNOME_KEYRING_CONTROL"
mkdir -p /opt /results /cache/nsh
(cd /sdk; sha256sum -c nsh-linux-x86_64.tar.gz.sha256; tar xzf nsh-linux-x86_64.tar.gz -C /opt)
nsh --version | grep 'nsh 0.9.0 '
stage_phoenix() {
  bash /src/ext/prepare-linux.sh "$1"
  cd "$1"
}
package_phoenix() {
  nsh check
  nsh package --target linux --out "$1" --verbose >/results/package.log 2>&1 || { tail -20 /results/package.log; exit 1; }
}
