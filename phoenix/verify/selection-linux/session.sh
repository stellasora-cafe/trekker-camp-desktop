#!/bin/bash
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail
test -f /.dockerenv
test "$(ls /sys/class/net)" = lo
test -s /release/phoenix.tar.gz
if [ "$(id -u)" = 0 ]; then
    test -z "${DISPLAY:-}"
    useradd --create-home --shell /bin/bash selection
    exec runuser -u selection -- bash /scripts/session.sh
fi
test "$(id -un)" = selection
if [ -z "${DISPLAY:-}" ]; then
    export LANG=C.UTF-8 TZ=CST-8 GDK_BACKEND=x11 GSK_RENDERER=gl GTK_A11Y=atspi
    export LIBGL_ALWAYS_SOFTWARE=1 LP_NUM_THREADS=1 OMP_NUM_THREADS=1
    unset NSH_HOME NSH_CACHE CARGO_HOME CARGO_TARGET_DIR
    export XDG_RUNTIME_DIR=/tmp/selection-runtime XDG_CONFIG_HOME=$HOME/.config
    export XDG_DATA_HOME=$HOME/.local/share XDG_CACHE_HOME=$HOME/.cache
    export GNOME_KEYRING_CONTROL=$XDG_RUNTIME_DIR/keyring
    mkdir -p -m 700 "$XDG_RUNTIME_DIR" "$GNOME_KEYRING_CONTROL" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME" \
        "$XDG_DATA_HOME/cafe.stellasora.camp.phoenix" "$HOME/package"
    cd "$HOME/package"
    tar -xzf /release/phoenix.tar.gz
    cd '旅人营地 Phoenix'
    test -x ./Phoenix && test -s nsh/bundle.nshc
    node -e 'const app=require("./nsh/app.json"); if(app.id!=="cafe.stellasora.camp.phoenix") throw Error("Unexpected app"); console.log(app.id,app.version)'
    dpkg-query -W libgtk-4-1 xdotool xvfb
    echo '{"phoenix.site":"http://localhost:3000"}' >"$XDG_DATA_HOME/cafe.stellasora.camp.phoenix/storage.json"
    cc -Wall -Wextra -o /tmp/read-clipboard /scripts/clipboard.c -lX11
    cc -Wall -Wextra -o /tmp/selection-atspi /scripts/atspi.c $(pkg-config --cflags --libs gio-2.0)
    node /fixtures/server.mjs &
    server=$!
    for i in {1..60}; do
        kill -0 "$server"
        test ! -f /tmp/fixture-ready || break
        sleep .1
    done
    test -f /tmp/fixture-ready
    exec dbus-run-session -- xvfb-run -a -s '-screen 0 1600x1400x24 -dpi 96 -nolisten tcp' bash /scripts/session.sh
fi
[[ "$DISPLAY" =~ ^:[0-9]+$ && "$XAUTHORITY" == /tmp/xvfb-run.*/* ]]
export AT_SPI_BUS_ADDRESS="$DBUS_SESSION_BUS_ADDRESS"
/tmp/selection-atspi &
for i in {1..30}; do
    test ! -f /tmp/selection-atspi-ready || break
    sleep .1
done
test -f /tmp/selection-atspi-ready
head -c 32 /dev/urandom | base64 | gnome-keyring-daemon --unlock --components=secrets >/dev/null
gnome-keyring-daemon --start --components=secrets >/dev/null
openbox >/tmp/openbox.log 2>&1 &
sleep .4
exec python3 /scripts/driver.py
