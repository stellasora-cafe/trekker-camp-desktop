#!/bin/bash
# SPDX-License-Identifier: Apache-2.0
# Disposable GTK test container. The fixture, private fonts and Twemoji are read-only mounts.
. /src/verify/linux-env.sh
export PHOENIX_TEST_FONTS=/fonts PHOENIX_TEST_EMOJI=/emoji LP_NUM_THREADS=2
test -f /lab/bench/input/notes.json
test -f /emoji/1f319.svg
for face in Regular Medium Semibold Bold; do test -f "/fonts/MiSans-$face.woff2"; done
stage_phoenix /lab/endurance-gtk
params=("$PWD" 30284 "${1:-10000}" "${2:-100}" "$(( ${3:-28800} * 1000 ))" wheel)
node verify/endurance.mjs prepare "${params[@]}"
package_phoenix out
root=$(dirname "$(dirname "$(find out -path '*/nsh/app.json' -print -quit)")")
export exe
exe=$(find "$root" -maxdepth 1 -type f -executable -print -quit)
test -x "$exe"
node verify/endurance.mjs serve "${params[@]}" >/results/server.log 2>&1 &
server=$!
save_trace() {
  kill "$server" 2>/dev/null || true
  for file in result.json trace.jsonl; do
    if test -f "$file"; then cp "$file" /results/; fi
  done
}
trap save_trace EXIT
for i in {1..100}; do
  kill -0 "$server"
  if test -f server-ready; then break; fi
  sleep .1
done
test -f server-ready
cp scenario.json /results/
dbus-run-session -- xvfb-run -a -s "-screen 0 1920x1200x24 -dpi 96 -nolisten tcp" bash -eu <<'RUN'
head -c 32 /dev/urandom | base64 | gnome-keyring-daemon --unlock --components=secrets >/dev/null
gnome-keyring-daemon --start --components=secrets >/dev/null
openbox >/tmp/openbox.log 2>&1 &
sleep .5
node verify/linux-process.mjs "$exe"
RUN
save_trace
trap - EXIT
node verify/report.mjs /results
