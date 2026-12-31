#!/usr/bin/env bash
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
SERVICE=volterra-core

if systemctl is-active --quiet "$SERVICE"; then
  echo "Stopping $SERVICE..."
  sudo systemctl stop "$SERVICE"
  RESTART_ON_EXIT=1
else
  RESTART_ON_EXIT=0
fi

cleanup() {
  if [ "$RESTART_ON_EXIT" = "1" ]; then
    echo "Restarting $SERVICE..."
    sudo systemctl start "$SERVICE"
  fi
}
trap cleanup EXIT

echo "Ensuring dependencies are installed..."
npm --prefix "$REPO/firmware" install

echo "Starting dev server (Ctrl+C to stop and restart service)..."
npm --prefix "$REPO/firmware" run -w volterra-air-server start:dev
