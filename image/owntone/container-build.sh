#!/usr/bin/env bash
# Runs inside the build container started by build.sh
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive
export DEB_BUILD_OPTIONS="parallel=$JOBS noautodbgsym"

mkdir /build
cd /build

cat > snapshot.sources <<EOF
Types: deb
URIs: http://snapshot.debian.org/archive/debian/$SNAPSHOT
Suites: trixie trixie-updates
Components: main
Check-Valid-Until: no
Signed-By: /usr/share/keyrings/debian-archive-keyring.pgp

Types: deb
URIs: http://snapshot.debian.org/archive/debian-security/$SNAPSHOT
Suites: trixie-security
Components: main
Check-Valid-Until: no
Signed-By: /usr/share/keyrings/debian-archive-keyring.pgp
EOF

APT_OPTIONS=(
  -o Dir::Etc::sourcelist=/build/snapshot.sources
  -o Dir::Etc::sourceparts=/dev/null
  -o Acquire::Retries=5
  -o APT::Install-Recommends=false
  -o Dpkg::Use-Pty=0
)

mkdir "owntone-$VERSION"
cp -R /recipe/debian "owntone-$VERSION/debian"
cp /recipe/owntone.conf "owntone-$VERSION/debian/owntone.conf"

apt-get "${APT_OPTIONS[@]}" -qq update
apt-get "${APT_OPTIONS[@]}" -qq --yes build-dep "./owntone-$VERSION" > /dev/null

# xz arrives with the build dependencies
tar -xJf /source.tar.xz
cd "owntone-$VERSION"
dpkg-buildpackage --build=binary --no-sign

cp /build/owntone_*.deb /result/
