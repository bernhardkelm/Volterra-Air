#!/usr/bin/env bash
# Builds the app from the last commit and packs it with Node.js as a root file system overlay
set -euo pipefail

# digest of node:24-trixie, pins Node.js and the toolchain
NODE_IMAGE="node:24-trixie@sha256:d1ad65ef0c4244223de9fb5fb5752cf756231585484fd1de67e1d66e156ca4c5"

cd "$(dirname "${BASH_SOURCE[0]}")"
HERE="$PWD"
REPO="$(git rev-parse --show-toplevel)"
COMMIT="$(git -C "$REPO" rev-parse HEAD)"
OUT="$HERE/out"
mkdir -p "$OUT"

INPUTS="$COMMIT $(cat build.sh container-build.sh | shasum -a 256 | cut -d ' ' -f 1)"
if [[ -f "$OUT/rootfs.tar" && -f "$OUT/inputs" && "$(cat "$OUT/inputs")" == "$INPUTS" ]]; then
  echo "Reusing the app build of $COMMIT" >&2
  exit 0
fi

echo "Building the app from $COMMIT" >&2
rm -f "$OUT/inputs"
git -C "$REPO" archive --format=tar "$COMMIT" firmware scripts LICENSE >"$OUT/source.tar"

docker run --rm --platform linux/arm64 --name volterra-app-build \
  --volume "$HERE:/recipe:ro" \
  --volume "$OUT:/out" \
  --volume volterra-npm-cache:/root/.npm \
  "$NODE_IMAGE" bash /recipe/container-build.sh

echo "$INPUTS" >"$OUT/inputs"
