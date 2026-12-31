#!/usr/bin/env bash
set -euo pipefail

CONFIG="$1"
VERSION="$2"
BUNDLE="/out/$CONFIG-$VERSION.raucb"
CONTENT="$(mktemp -d)"

cp "/out/$CONFIG.system.erofs" "$CONTENT/system.img"
cp "/out/$CONFIG.boot.vfat" "$CONTENT/boot.img"
cat >"$CONTENT/manifest.raucm" <<MANIFEST
[update]
compatible=volterra-air-rpi4
version=$VERSION

[bundle]
format=verity

[image.system]
filename=system.img

[image.boot]
filename=boot.img
MANIFEST

rm -f "$BUNDLE"
rauc bundle --cert=/keys/signing.crt --key=/keys/signing.key "$CONTENT" "$BUNDLE"
rauc info --keyring=/keys/signing.crt "$BUNDLE"
