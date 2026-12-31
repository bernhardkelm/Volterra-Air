#!/usr/bin/env bash
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
SERVICE_USER=volterra
APP_DIR=/home/volterra/Volterra-Air
DATA_DIR="$APP_DIR/firmware/data"
# must match the directory of AUDIO_PIPE_PATH
FIFO_DIR=/home/volterra/music

# Prints the value of the last KEY= line of an env file, without surrounding quotes
read_setting() {
  local key="$1"
  local file="$2"
  if [[ ! -f "$file" ]]; then
    return 0
  fi
  sed -n "s/^[[:space:]]*\(export[[:space:]]\{1,\}\)\{0,1\}$key=//p" "$file" \
    | tail -n 1 \
    | sed -e 's/[[:space:]]*#.*$//' -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e "s/^[\"']//" -e "s/[\"']$//"
}

INSTALL_USER="$(id -un)"
if [[ "$INSTALL_USER" != "$SERVICE_USER" ]]; then
  echo "error: run 'make install' as '$SERVICE_USER', the user the service runs as, not as '$INSTALL_USER'" >&2
  exit 1
fi

if [[ "$REPO" != "$APP_DIR" ]]; then
  echo "error: repo is at '$REPO' but the service is installed for '$APP_DIR'" >&2
  exit 1
fi

# .env.local overrides .env, same precedence as src/env.ts
SERVER_PORT="$(read_setting SERVER_PORT "$REPO/.env.local")"
if [[ -z "$SERVER_PORT" ]]; then
  SERVER_PORT="$(read_setting SERVER_PORT "$REPO/.env")"
fi
SERVER_PORT="${SERVER_PORT:-3000}"
if ! [[ "$SERVER_PORT" =~ ^[0-9]+$ ]] || ((10#$SERVER_PORT < 1 || 10#$SERVER_PORT > 65535)); then
  echo "error: SERVER_PORT '$SERVER_PORT' is not a valid TCP port" >&2
  exit 1
fi
SERVER_PORT="$((10#$SERVER_PORT))"

"$REPO/scripts/build.sh"

# ReadWritePaths= requires the data dir to exist, the read-only repo prevents the service from creating it
mkdir -p "$DATA_DIR"

"$REPO/scripts/install-files.sh" \
  --variant local \
  --app-dir "$APP_DIR" \
  --data-dir "$DATA_DIR" \
  --fifo-dir "$FIFO_DIR" \
  --user "$SERVICE_USER" \
  --port "$SERVER_PORT"

"$REPO/scripts/activate.sh"

echo "Done. Run 'make logs' to follow output."
