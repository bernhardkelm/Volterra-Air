#!/usr/bin/env bash
set -euo pipefail

CONFIG="$1"
VERSION="$2"
BUNDLE="/out/$CONFIG-$VERSION.raucb"
CONTENT="$(mktemp -d)"

IMAGES=(/work/build/image-"$CONFIG"-*/)
if [[ ${#IMAGES[@]} -ne 1 || ! -f "${IMAGES[0]}$CONFIG.img" ]]; then
  echo "error: the last image build was not '$CONFIG'" >&2
  exit 1
fi

cp "${IMAGES[0]}system.erofs" "$CONTENT/system.img"
cp "${IMAGES[0]}boot.vfat" "$CONTENT/boot.img"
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
