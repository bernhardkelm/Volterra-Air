#!/usr/bin/env bash
# Runs inside the build container started by build.sh
set -euo pipefail

mkdir /src
tar -xf /out/source.tar -C /src
/src/scripts/build.sh

ROOT=/rootfs
APP="$ROOT/opt/volterra/firmware"
mkdir -p "$APP" "$ROOT/usr/bin"

cd /src/firmware
tar -c \
  package.json \
  package-lock.json \
  config \
  packages/types/package.json \
  packages/types/dist \
  apps/volterra-air-server/package.json \
  apps/volterra-air-server/dist \
  apps/volterra-air-client/package.json \
  apps/volterra-air-client/dist \
  | tar -x -C "$APP"

# installed from scratch, npm prune would keep the runtime packages of the client
cd "$APP"
npm ci --omit=dev --workspace volterra-air-server --no-audit --no-fund
rm -rf node_modules/i2c-bus/build/Release/obj.target node_modules/i2c-bus/build/Release/.deps

cp /src/LICENSE "$ROOT/opt/volterra/"
install -m 755 "$(command -v node)" "$ROOT/usr/bin/node"
/src/scripts/install-files.sh --variant image --destdir "$ROOT"

chown -R root:root "$ROOT"
chmod -R u=rwX,go=rX "$ROOT"
tar -C "$ROOT" -cf /out/rootfs.tar.part .
mv /out/rootfs.tar.part /out/rootfs.tar
du -sh "$APP/node_modules" "$ROOT/usr/bin/node" "$ROOT"
