#!/usr/bin/env bash
# Builds the OwnTone .deb in a debian:trixie arm64 container and prints its path
set -euo pipefail

# checksum of the release tarball, change it together with the version in debian/changelog
SOURCE_SHA256=124f22ede1ab6c5ee256feb4b3a75443e1c15e447829632befe309db2a3bed8c
# image digest and archive snapshot belong together, both fix the versions of the build dependencies
BUILD_IMAGE=debian:trixie@sha256:db311a288aef4e4e0a3c2c1de9a948150774c7a16ac449fc117c899faff8902c
SNAPSHOT=20261218T000000Z

JOBS="${JOBS:-4}"
CONTAINER_NAME="${CONTAINER_NAME:-volterra-owntone-build}"

cd "$(dirname "${BASH_SOURCE[0]}")"
HERE="$PWD"
OUT="$HERE/out"

PACKAGE_VERSION="$(sed -n '1s/^owntone (\(.*\)) .*/\1/p' debian/changelog)"
VERSION="${PACKAGE_VERSION%-*}"
DEB="owntone_${PACKAGE_VERSION}_arm64.deb"
TARBALL="owntone-${VERSION}.tar.xz"
SOURCE_URL="https://github.com/owntone/owntone-server/releases/download/${VERSION}/${TARBALL}"

sha256_of() {
  shasum -a 256 "$1" | cut -d ' ' -f 1
}

# file names are part of the hash, so a renamed file triggers a rebuild too
inputs_hash() {
  find build.sh container-build.sh owntone.conf debian -type f ! -name .DS_Store -print0 \
    | LC_ALL=C sort -z \
    | xargs -0 shasum -a 256 \
    | shasum -a 256 \
    | cut -d ' ' -f 1
}

INPUTS="$(inputs_hash)"
STAMP="$OUT/$DEB.stamp"

if [[ -f "$OUT/$DEB" && -f "$STAMP" ]]; then
  if [[ "$(cat "$STAMP")" == "$INPUTS $(sha256_of "$OUT/$DEB")" ]]; then
    echo "Reusing $DEB, inputs are unchanged" >&2
    echo "$OUT/$DEB"
    exit 0
  fi
fi

mkdir -p "$OUT/source"
if [[ ! -f "$OUT/source/$TARBALL" ]]; then
  echo "Downloading $SOURCE_URL" >&2
  curl --fail --location --silent --show-error --output "$OUT/source/$TARBALL.part" "$SOURCE_URL"
  mv "$OUT/source/$TARBALL.part" "$OUT/source/$TARBALL"
fi

ACTUAL_SHA256="$(sha256_of "$OUT/source/$TARBALL")"
if [[ "$ACTUAL_SHA256" != "$SOURCE_SHA256" ]]; then
  echo "Checksum mismatch for $OUT/source/$TARBALL" >&2
  echo "  expected $SOURCE_SHA256" >&2
  echo "  actual   $ACTUAL_SHA256" >&2
  exit 1
fi

RESULT="$(mktemp -d "$OUT/result.XXXXXX")"
trap 'rm -rf "$RESULT"' EXIT

echo "Building $DEB" >&2
docker run --rm --platform linux/arm64 --name "$CONTAINER_NAME" \
  --env "VERSION=$VERSION" \
  --env "SNAPSHOT=$SNAPSHOT" \
  --env "JOBS=$JOBS" \
  --volume "$HERE:/recipe:ro" \
  --volume "$OUT/source/$TARBALL:/source.tar.xz:ro" \
  --volume "$RESULT:/result" \
  "$BUILD_IMAGE" bash /recipe/container-build.sh >&2

rm -f "$OUT"/owntone_*.deb "$OUT"/owntone_*.stamp
mv "$RESULT/$DEB" "$OUT/$DEB"
echo "$INPUTS $(sha256_of "$OUT/$DEB")" > "$STAMP"

echo "$OUT/$DEB"
