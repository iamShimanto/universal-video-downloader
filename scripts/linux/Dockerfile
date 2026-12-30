# Everything needed to build the Linux packages. Ubuntu 22.04 is the oldest
# release with WebKitGTK 4.1, and packages run on the system they were built
# on or anything newer.
FROM ubuntu:22.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential ca-certificates curl file git pkg-config rsync unzip wget xdg-utils xz-utils \
      libasound2-dev libayatana-appindicator3-dev libgtk-3-dev librsvg2-dev libssl-dev \
      libwebkit2gtk-4.1-dev libxdo-dev \
    && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL https://nodejs.org/dist/v24.13.0/node-v24.13.0-linux-x64.tar.xz \
      | tar -xJ -C /usr/local --strip-components=1
ENV RUSTUP_HOME=/opt/rustup CARGO_HOME=/opt/cargo PATH=/opt/cargo/bin:$PATH
RUN curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal -c clippy
# linuxdeploy is an AppImage itself, and containers have no FUSE to mount it.
ENV APPIMAGE_EXTRACT_AND_RUN=1
WORKDIR /work
