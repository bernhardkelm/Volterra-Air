#!/usr/bin/env bash
# Packs the last built image as a signed update file, the key is only mounted read-only
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "usage: $0 <config> <directory with signing.crt and signing.key>" >&2
  exit 1
fi

CONFIG="$1"
KEY_DIR="$(cd "$2" && pwd)"
IMAGE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION_FILE="$IMAGE_DIR/out/$CONFIG.version"

for file in signing.crt signing.key; do
  if [[ ! -s "$KEY_DIR/$file" ]]; then
    echo "error: $KEY_DIR/$file is missing" >&2
    exit 1
  fi
done

if [[ ! -s "$VERSION_FILE" ]]; then
  echo "error: $VERSION_FILE is missing, build the image first" >&2
  exit 1
fi
VERSION="$(<"$VERSION_FILE")"

docker build --platform linux/arm64 --quiet --tag volterra-bundle-builder "$IMAGE_DIR/bundle" >/dev/null
docker run --rm --platform linux/arm64 --network none --name volterra-bundle-build \
  --volume "$KEY_DIR:/keys:ro" \
  --volume "$IMAGE_DIR/bundle:/recipe:ro" \
  --volume "$IMAGE_DIR/out:/out" \
  --volume volterra-image-work:/work:ro \
  volterra-bundle-builder bash /recipe/container-build.sh "$CONFIG" "$VERSION"
