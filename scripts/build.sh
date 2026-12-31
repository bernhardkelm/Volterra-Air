#!/usr/bin/env bash
# Installs the npm dependencies and builds shared types, server and client
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"

echo "Installing dependencies..."
npm --prefix "$REPO/firmware" ci

echo "Building shared types..."
npm --prefix "$REPO/firmware" run -w @volterra/types build

echo "Building server..."
npm --prefix "$REPO/firmware" run -w volterra-air-server build

echo "Building client..."
npm --prefix "$REPO/firmware" run -w volterra-air-client build
