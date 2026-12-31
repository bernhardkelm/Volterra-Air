#!/usr/bin/env bash
set -euo pipefail

CONFIG="$1"
shift
BUILD_DIR="/work/build"
APT_CACHE="/work/apt-cache"

mkdir -p "$BUILD_DIR" "$APT_CACHE"
# keeps the compiled host tools, the files of the previous result belong to mapped user IDs
podman unshare rm -rf "$BUILD_DIR"/chroot-* "$BUILD_DIR"/deploy-* "$BUILD_DIR"/image-*

./rpi-image-gen build -S /src -c "$CONFIG.yaml" -B "$BUILD_DIR" -- \
  "IGconf_sys_apt_cachedir=$APT_CACHE" \
  "$@"

cp "$BUILD_DIR"/deploy-*/"$CONFIG.img.zst" /out/
# contents of an update, see bundle/build.sh
cp "$BUILD_DIR"/image-*/system.erofs "/out/$CONFIG.system.erofs"
cp "$BUILD_DIR"/image-*/boot.vfat "/out/$CONFIG.boot.vfat"
(cd "$BUILD_DIR"/image-*/ && stat -c %s "$CONFIG.img" && sha256sum "$CONFIG.img" | cut -d ' ' -f 1) >"/out/$CONFIG.raw"
