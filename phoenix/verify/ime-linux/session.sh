#!/bin/bash
# SPDX-License-Identifier: Apache-2.0
# Run only through ime-linux.ps1 in its network-isolated Ubuntu container.
set -euo pipefail
test -f /.dockerenv
test "$(ls /sys/class/net)" = lo
test -f /release/phoenix.tar.gz
if [ "$(id -u)" = 0 ]; then
    test -z "${DISPLAY:-}"
    cp /debs/*.deb /var/cache/apt/archives/
    DEBIAN_FRONTEND=noninteractive apt-get -y --no-download --no-install-recommends install "$@" >/tmp/install.log 2>&1 || {
        tail -20 /tmp/install.log
        exit 1
    }
    exec runuser -u ubuntu -- bash /scripts/session.sh
fi
test "$(id -u)" = 1000
if [ -z "${DISPLAY:-}" ]; then
    export LANG=C.UTF-8 GSK_RENDERER=gl GDK_BACKEND=x11 GTK_A11Y=none LIBGL_ALWAYS_SOFTWARE=1
    export LP_NUM_THREADS=1 OMP_NUM_THREADS=1 HOME=/tmp/profile XDG_RUNTIME_DIR=/tmp/ime-runtime
    export XDG_CONFIG_HOME=$HOME/.config XDG_DATA_HOME=$HOME/.local/share XDG_CACHE_HOME=$HOME/.cache
    export GNOME_KEYRING_CONTROL=$XDG_RUNTIME_DIR/keyring
    unset NSH_CACHE NSH_HOME CARGO_HOME CARGO_TARGET_DIR IBUS_ENABLE_SYNC_MODE
    mkdir -m 700 -p "$HOME" "$XDG_CONFIG_HOME" "$XDG_DATA_HOME/applications" "$XDG_CACHE_HOME" \
        "$GNOME_KEYRING_CONTROL" "$HOME/bin" "$HOME/package"
    cd "$HOME/package"
    tar -xzf /release/phoenix.tar.gz
    cd "旅人营地 Phoenix"
    test -x ./Phoenix && test -s nsh/bundle.nshc
    node -e 'const app=require("./nsh/app.json"); if(app.id!=="cafe.stellasora.camp.phoenix") throw Error("Unexpected app"); console.log(app.id,app.version)'
    dpkg-query -W libgtk-4-1 ibus ibus-gtk4 ibus-libpinyin ibus-mozc mozc-server xdotool
    mkdir -p "$XDG_DATA_HOME/cafe.stellasora.camp.phoenix"
    echo '{"phoenix.site":"http://localhost:3000"}' >"$XDG_DATA_HOME/cafe.stellasora.camp.phoenix/storage.json"

    # The disposable URL handler accepts only our synthetic authorization page.
    export PATH="$HOME/bin:$PATH" BROWSER="$HOME/bin/xdg-open"
    cat >"$BROWSER" <<'OPEN'
#!/bin/bash
set -eu
test "$1" = 'http://localhost:3000/client-auth/ime'
exec /usr/bin/curl --noproxy '*' -fsS "$1"
OPEN
    chmod +x "$BROWSER"
    printf '[Desktop Entry]\nType=Application\nName=PhoenixLocalFixture\nExec=%s %%u\nMimeType=x-scheme-handler/http;\nNoDisplay=true\n' "$BROWSER" \
        >"$XDG_DATA_HOME/applications/fixture.desktop"
    printf '[Default Applications]\nx-scheme-handler/http=fixture.desktop\n' >"$XDG_CONFIG_HOME/mimeapps.list"
    node /scripts/fixture.mjs &
    server=$!
    for i in {1..60}; do
        kill -0 "$server"
        test ! -f /tmp/fixture-ready || break
        sleep .1
    done
    test -f /tmp/fixture-ready
    exec dbus-run-session -- xvfb-run -a -s '-screen 0 1600x1000x24 -dpi 96 -nolisten tcp' bash /scripts/session.sh
fi

[[ "$DISPLAY" =~ ^:[0-9]+$ && "$XAUTHORITY" == /tmp/xvfb-run.*/* ]]
head -c 32 /dev/urandom | base64 | gnome-keyring-daemon --unlock --components=secrets >/dev/null
gnome-keyring-daemon --start --components=secrets >/dev/null
openbox >/tmp/openbox.log 2>&1 &
gsettings set org.freedesktop.ibus.general preload-engines "['xkb:us::eng','libpinyin','mozc-jp']"
gsettings set org.freedesktop.ibus.general use-system-keyboard-layout true
# Raw D-Bus traces never leave this container. The driver extracts public IME events.
G_DBUS_DEBUG=message ibus-daemon --xim --emoji-extension=disable >/tmp/ibus.log 2>&1 &
for i in {1..60}; do
    if ibus list-engine >/dev/null 2>&1; then break; fi
    sleep .2
done
ibus list-engine | grep -E 'libpinyin|mozc|xkb:us::eng'
ibus engine xkb:us::eng
export GTK_IM_MODULE=ibus XMODIFIERS=@im=ibus
if [ "$MODE" = async ]; then export IBUS_ENABLE_SYNC_MODE=false; fi
exec python3 /scripts/driver.py
