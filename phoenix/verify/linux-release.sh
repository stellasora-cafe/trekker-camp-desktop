#!/bin/bash
# SPDX-License-Identifier: Apache-2.0
# Build, extract and launch the uninstrumented client with networking disabled.
. /src/verify/linux-env.sh
stage_phoenix /work/phoenix
package_phoenix /results/build
unset NSH_HOME NSH_CACHE CARGO_HOME CARGO_TARGET_DIR
mkdir -p /tmp/portable
cd /tmp/portable
archive='/results/build/旅人营地 Phoenix.tar.gz'
test -s "$archive"
tar -xzf "$archive"
conf=$(find . -name app.json -path '*/nsh/app.json' -print -quit)
test -n "$conf"
node -e 'const app = JSON.parse(require("fs").readFileSync(process.argv[1])); if(app.id !== "cafe.stellasora.camp.phoenix" || app.version !== "0.1.0") throw Error("Unexpected identity"); console.log(app.id, app.version);' "$conf"
cd "$(dirname "$conf")/.."
test -s nsh/bundle.nshc
exe=$(find . -maxdepth 1 -type f -executable -print -quit)
test -n "$exe"
echo "Launching $exe under X11 from extracted archive"
ldd "$exe" >/results/dependencies.log
if grep 'not found' /results/dependencies.log; then exit 1; fi
mkdir -p "$XDG_DATA_HOME/cafe.stellasora.camp.phoenix"
echo '{"phoenix.site":"http://localhost:3000"}' >"$XDG_DATA_HOME/cafe.stellasora.camp.phoenix/storage.json"
export exe
exec dbus-run-session -- xvfb-run -a -s "-screen 0 1920x1200x24 -dpi 96 -nolisten tcp" bash -eu <<'CHECK'
head -c 32 /dev/urandom | base64 | gnome-keyring-daemon --unlock --components=secrets > /dev/null
gnome-keyring-daemon --start --components=secrets > /dev/null
openbox > /tmp/openbox.log 2>&1 &
sleep .5
launch() {
  "$exe" >>/results/client.log 2>&1 &
  app=$!
  for i in {1..160}; do
    if ! kill -0 "$app"; then tail /results/client.log; exit 1; fi
    win=$(xdotool search --onlyvisible --pid "$app" --name 'Phoenix' 2>/dev/null | head -1)
    test -z "$win" || break
    sleep .1
  done
  test -n "$win"
  test "$(xdotool getwindowpid "$win")" = "$app"
  xdotool windowactivate --sync "$win"
  sleep 3
}
capture() {
  name=$1 width=$2 height=$3
  image="/results/$name.png"
  import -silent -window "$win" "$image"
  actual=$(identify -format '%wx%h' "$image")
  # Reading the window geometry alone misses a stale 390x844 render area.
  bg=$(convert "$image" -crop "1x1+$((width-80))+120" +repage -depth 8 -format '%[hex:p{0,0}]' info:)
  echo "$name $actual background $bg"
  test "$actual" = "${width}x$height"
  case "$bg" in EEF2F8*|181B2B*) ;; *) echo "Content does not fill the window"; exit 1 ;; esac
}
closed() {
  for i in {1..70}; do
    kill -0 "$app" 2>/dev/null || break
    sleep .1
  done
  if kill -0 "$app" 2>/dev/null; then echo "Exit timeout"; exit 1; fi
  wait "$app"
}
launch
capture initial 1440 900
xdotool windowsize --sync "$win" 900 640
sleep 1.5
capture resized 900 640
xdotool mousemove --window "$win" 878 20
sleep .2
xdotool click 1
closed
launch
capture restored 900 640
xdotool keydown Alt_L
sleep .22
xdotool key --delay 90 F4
sleep .22
xdotool keyup Alt_L
closed
echo "Linux standalone resize, restart, window close and Alt+F4 passed"
CHECK
