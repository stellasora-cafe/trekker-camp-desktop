#!/bin/bash
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail
if ! printenv DISPLAY >/dev/null; then
  exec dbus-run-session -- xvfb-run -a -s "-screen 0 1920x1200x24 -dpi 96 -nolisten tcp" bash "$0" "$@"
fi
export PHOENIX_INPUT=/input GSK_RENDERER=cairo GTK_A11Y=none
export PHOENIX_IDLE_MS=6900 PHOENIX_SCROLL_MS=3000 PHOENIX_SETTLE_MS=2100
export PHOENIX_CLEAR=1 PHOENIX_SPEED=1200
openbox >/tmp/wm.log 2>&1 &
vulkaninfo --summary > /results/vulkan.txt 2>&1 || true
for app in "$@"; do
  cp /results/phoenix-"$app" /tmp/phoenix-"$app"
  chmod +x /tmp/phoenix-"$app"
  for width in 1440 900; do
    height=900
    if [[ "$width" == 900 ]]; then height=640; fi
    export PHOENIX_WIDTH="$width" PHOENIX_HEIGHT="$height" PHOENIX_RUN=/results/"$app"-"$width"
    mkdir -p "$PHOENIX_RUN"
    cd "$PHOENIX_RUN"
    /tmp/phoenix-"$app" > out.txt 2> error.txt &
    pid=$!
    id=''
    for attempt in {1..100}; do
      if ! kill -0 "$pid" 2>/dev/null; then tail -n 24 error.txt; exit 1; fi
      id=$(xdotool search --onlyvisible --name 'Phoenix' 2>/dev/null | head -n 1 || true)
      if [[ -f ready.json && -n "$id" ]]; then break; fi
      sleep 0.1
    done
    if [[ ! -f ready.json || -z "$id" ]]; then
      xwininfo -root -tree | head -n 25
      tail -n 20 error.txt
      exit 1
    fi
    xwininfo -id "$id" > geometry.txt
    sleep 0.9
    import -silent -window "$id" scene.png
    sleep 0.35
    import -silent -window "$id" motion.png
    wait "$pid"
    echo "$app $width"
    cat ready.json done.json
    echo
  done
done
