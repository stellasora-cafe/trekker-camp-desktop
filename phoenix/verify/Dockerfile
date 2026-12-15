# SPDX-License-Identifier: Apache-2.0
FROM camp-phoenix-eval:rust-1.100
LABEL purpose="Phoenix GTK native client regression"
RUN apt-get -o Acquire::Retries=2 update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    gnome-keyring nodejs node-ws libwebkitgtk-6.0-dev
ENV CARGO_BUILD_JOBS=1
