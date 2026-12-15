#!/bin/bash
# SPDX-License-Identifier: Apache-2.0
# Run in the isolated Ubuntu Rust/GTK test image; mount /src and /sdk read-only.
. /src/verify/linux-env.sh
stage_phoenix /work/phoenix
sed 's/launch({ width, height,/launch({ platform: "linux", width, height,/' verify/native.ts > verify/native.test.ts
sed -i 's/"cafe.stellasora.camp.phoenix"/"cafe.stellasora.camp.phoenix.uitest"/' nsh.json
cargo test --manifest-path ext/phoenix-native/Cargo.toml --locked
nsh check
exec dbus-run-session -- xvfb-run -a -s "-screen 0 1920x1200x24 -dpi 96 -nolisten tcp" bash -c '
  set -eu
  head -c 32 /dev/urandom | base64 | gnome-keyring-daemon --unlock --components=secrets > /dev/null
  gnome-keyring-daemon --start --components=secrets > /dev/null
  dbus-send --print-reply --dest=org.freedesktop.DBus /org/freedesktop/DBus org.freedesktop.DBus.NameHasOwner string:org.freedesktop.secrets | grep -F "boolean true"
  node verify/native-fixture.mjs 30287 &
  server=$!
  for i in {1..100}; do
    kill -0 "$server"
    if test -f fixture.ready; then break; fi
    sleep .1
  done
  test -f fixture.ready
  openbox > /tmp/openbox.log 2>&1 &
  set +e
  nsh test "$@" --target linux --junit /results/linux.xml 2>&1 | tee /results/ui.log
  result=${PIPESTATUS[0]}
  set -e
  kill "$server"
  cp assets-served.json hot-requests.json recovery.json /results/
  if test -f hot-fonts.json; then cp hot-fonts.json /results/; fi
  find . -maxdepth 1 -name "*.png" -exec cp {} /results/ \;
  if ! grep -q "<testcase " /results/linux.xml; then echo "No Linux UI tests ran" >&2; exit 1; fi
  exit "$result"
' shell "$@"
