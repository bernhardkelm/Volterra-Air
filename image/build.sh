#!/usr/bin/env bash
set -euo pipefail

IMAGE_DIR="$(cd "$(dirname "$0")" && pwd)"
RIG_COMMIT="42aff1e6fc044f80e07d2666e162bbf9170bf5b2"
BUILDER="volterra-image-builder"
WORK_VOLUME="volterra-image-work"

usage() {
  echo "usage: $0 <config> [-- key=value ...]" >&2
  echo "  <config>   name of a file in image/config without .yaml, e.g. volterra" >&2
  exit 1
}

if [[ $# -lt 1 ]]; then
  usage
fi

CONFIG="$1"
shift
VERSION="$(<"$IMAGE_DIR/VERSION")"
OVERRIDES=()

if [[ $# -gt 0 ]]; then
  if [[ "$1" != -- ]]; then
    usage
  fi
  shift
  OVERRIDES+=("$@")
fi
OVERRIDES+=("IGconf_volterraupdate_version=$VERSION")

if [[ ! -f "$IMAGE_DIR/config/$CONFIG.yaml" ]]; then
  echo "error: image/config/$CONFIG.yaml does not exist" >&2
  exit 1
fi

mkdir -p "$IMAGE_DIR/out/pkgs"
# unique per run, so only the container of this run is stopped below
OWNTONE_CONTAINER="volterra-owntone-build-$$"
CONTAINER_NAME="$OWNTONE_CONTAINER" "$IMAGE_DIR/owntone/build.sh" >"$IMAGE_DIR/out/pkgs/owntone.path" &
OWNTONE_PID=$!
if ! "$IMAGE_DIR/app/build.sh"; then
  kill "$OWNTONE_PID" 2>/dev/null || true
  docker stop "$OWNTONE_CONTAINER" >/dev/null 2>&1 || true
  exit 1
fi
wait "$OWNTONE_PID"
cp "$(<"$IMAGE_DIR/out/pkgs/owntone.path")" "$IMAGE_DIR/out/pkgs/owntone.deb"

BUILDER_UID=1000
if [[ "$(uname -s)" == Linux ]] && ((EUID != 0)); then
  # a bind mount keeps the user IDs of a Linux host, the builder has to be able to write image/out
  BUILDER_UID="$EUID"
fi
docker build --platform linux/arm64 --quiet \
  --build-arg "BUILDER_UID=$BUILDER_UID" \
  --build-arg "RIG_COMMIT=$RIG_COMMIT" \
  --tag "$BUILDER" \
  "$IMAGE_DIR" >/dev/null

# read by bundle/build.sh, a failed build must not keep the version of the last one
rm -f "$IMAGE_DIR/out/$CONFIG.version"

# the build needs Linux file ownership, a macOS bind mount does not keep it
docker run --rm --privileged --platform linux/arm64 \
  --name "volterra-image-build" \
  --volume "$IMAGE_DIR:/src:ro" \
  --volume "$IMAGE_DIR/out:/out" \
  --volume "$WORK_VOLUME:/work" \
  "$BUILDER" \
  /src/container-build.sh "$CONFIG" "${OVERRIDES[@]}"
echo "$VERSION" >"$IMAGE_DIR/out/$CONFIG.version"

MANIFEST_ARGS=("$IMAGE_DIR/imager/$CONFIG.json" "$IMAGE_DIR/out/$CONFIG")
# set for a release, the manifest then downloads the image from there
if [[ -n "${DOWNLOAD_URL:-}" ]]; then
  MANIFEST_ARGS+=("$DOWNLOAD_URL/$CONFIG-$VERSION.img.zst")
fi
python3 "$IMAGE_DIR/imager/manifest.py" "${MANIFEST_ARGS[@]}"

ls -lh "$IMAGE_DIR/out"
