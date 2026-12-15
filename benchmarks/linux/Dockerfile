# SPDX-License-Identifier: Apache-2.0
FROM rust:1.100-bookworm AS toolchain
FROM ubuntu:24.04
LABEL purpose="Phoenix isolated native Rust benchmark window capture"
COPY --from=toolchain /usr/local/cargo /usr/local/cargo
COPY --from=toolchain /usr/local/rustup /usr/local/rustup
ENV CARGO_HOME=/usr/local/cargo RUSTUP_HOME=/usr/local/rustup PATH=/usr/local/cargo/bin:$PATH \
    LANG=C.UTF-8 GDK_BACKEND=x11 GDK_SCALE=1 GDK_DPI_SCALE=1 XDG_RUNTIME_DIR=/tmp/runtime \
    CARGO_INCREMENTAL=0 CARGO_BUILD_JOBS=3 CARGO_PROFILE_RELEASE_DEBUG=0
RUN apt-get -o Acquire::Retries=2 update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    ca-certificates build-essential curl git pkg-config cmake clang libclang-dev lld libgtk-4-dev libgtk-3-dev \
    libayatana-appindicator3-dev libfontconfig-dev libfreetype-dev libwayland-dev libx11-xcb-dev libxcb1-dev \
    libxcb-xkb-dev libxkbcommon-dev libxkbcommon-x11-dev libasound2-dev libssl-dev libzstd-dev \
    libvulkan1 mesa-vulkan-drivers vulkan-tools libgl1-mesa-dri libegl1 libxdo-dev libudev-dev \
    dbus-x11 xauth xvfb x11-utils xdotool openbox fonts-noto-cjk fonts-noto-color-emoji imagemagick \
    && mkdir -p -m 0700 /tmp/runtime && rustc --version && cargo --version
WORKDIR /work
