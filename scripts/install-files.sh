#!/usr/bin/env bash
# Renders the unit, polkit, Avahi and drop-in files and installs them, never calls systemctl
set -euo pipefail
SYSTEMD_SRC="$(cd "$(dirname "$0")/../firmware/systemd" && pwd)"

usage() {
  cat <<'EOF'
Usage: install-files.sh --variant local|image [options]

  --variant local   service listens on SERVER_HOST:SERVER_PORT, all options below except
                    --destdir are required
  --variant image   service gets its port from volterra-core.socket, data dir and FIFO dir
                    are managed by systemd

Options (default for --variant image):
  --destdir DIR     root the files are installed into (default: the running system)
  --app-dir DIR     directory that contains firmware/ (/opt/volterra)
  --data-dir DIR    runtime data, below /var/lib for the image (/var/lib/volterra)
  --fifo-dir DIR    directory of the audio FIFO, below /run for the image (/run/volterra/music)
  --user NAME       service user (volterra)
  --port PORT       port advertised over mDNS, for the image also the socket port (80)

Paths are absolute paths on the target system, without the --destdir prefix.
EOF
}

die() {
  echo "error: $1" >&2
  exit 1
}

VARIANT=""
DESTDIR=""
APP_DIR=""
DATA_DIR=""
FIFO_DIR=""
SERVICE_USER=""
PORT=""

while (($# > 0)); do
  case "$1" in
    -h | --help)
      usage
      exit 0
      ;;
    --variant | --destdir | --app-dir | --data-dir | --fifo-dir | --user | --port)
      if (($# < 2)) || [[ -z "$2" ]]; then
        die "$1 needs a value"
      fi
      case "$1" in
        --variant)
          VARIANT="$2"
          ;;
        --destdir)
          DESTDIR="${2%/}"
          ;;
        --app-dir)
          APP_DIR="$2"
          ;;
        --data-dir)
          DATA_DIR="$2"
          ;;
        --fifo-dir)
          FIFO_DIR="$2"
          ;;
        --user)
          SERVICE_USER="$2"
          ;;
        --port)
          PORT="$2"
          ;;
      esac
      shift 2
      ;;
    *)
      usage >&2
      die "unknown argument '$1'"
      ;;
  esac
done

case "$VARIANT" in
  local)
    ;;
  image)
    APP_DIR="${APP_DIR:-/opt/volterra}"
    DATA_DIR="${DATA_DIR:-/var/lib/volterra}"
    FIFO_DIR="${FIFO_DIR:-/run/volterra/music}"
    SERVICE_USER="${SERVICE_USER:-volterra}"
    PORT="${PORT:-80}"
    ;;
  *)
    usage >&2
    die "--variant must be 'local' or 'image'"
    ;;
esac

# the character set keeps sed replacements and systemd specifiers out of the rendered files
check_path() {
  local option="$1"
  local path="$2"
  if ! [[ "$path" =~ ^(/[A-Za-z0-9_-][A-Za-z0-9._-]*)+$ ]]; then
    die "$option '$path' must be an absolute path of letters, digits, '.', '_' and '-', without trailing slash"
  fi
}

for option in APP_DIR DATA_DIR FIFO_DIR SERVICE_USER PORT; do
  if [[ -z "${!option}" ]]; then
    die "--variant local needs --app-dir, --data-dir, --fifo-dir, --user and --port"
  fi
done
check_path --app-dir "$APP_DIR"
check_path --data-dir "$DATA_DIR"
check_path --fifo-dir "$FIFO_DIR"
if ! [[ "$SERVICE_USER" =~ ^[a-z_][a-z0-9_-]*$ ]]; then
  die "--user '$SERVICE_USER' is not a valid user name"
fi
if ! [[ "$PORT" =~ ^[0-9]{1,5}$ ]] || ((10#$PORT < 1 || 10#$PORT > 65535)); then
  die "--port '$PORT' is not a valid TCP port"
fi
PORT="$((10#$PORT))"

# StateDirectory= and RuntimeDirectory= only accept paths relative to these roots
if [[ "$VARIANT" == image ]]; then
  if [[ "$DATA_DIR" != /var/lib/* ]]; then
    die "--data-dir '$DATA_DIR' must be below /var/lib for the image"
  fi
  if [[ "$FIFO_DIR" != /run/* ]]; then
    die "--fifo-dir '$FIFO_DIR' must be below /run for the image"
  fi
fi

as_root() {
  if ((EUID == 0)); then
    "$@"
  else
    sudo "$@"
  fi
}

RENDER_DIR="$(mktemp -d)"
trap 'rm -rf "$RENDER_DIR"' EXIT

# Replaces the @NAME@ placeholders of a source file and installs the result below DESTDIR
install_rendered() {
  local source="$SYSTEMD_SRC/$1"
  local target="$DESTDIR$2"
  local mode="${3:-644}"
  local rendered="$RENDER_DIR/rendered"
  local target_dir
  target_dir="$(dirname "$target")"

  sed \
    -e "s|@APP_DIR@|$APP_DIR|g" \
    -e "s|@DATA_DIR@|$DATA_DIR|g" \
    -e "s|@FIFO_DIR@|$FIFO_DIR|g" \
    -e "s|@SETUP_DIR@|$FIFO_DIR-setup|g" \
    -e "s|@STATE_DIRECTORY@|${DATA_DIR#/var/lib/}|g" \
    -e "s|@RUNTIME_DIRECTORY@|${FIFO_DIR#/run/}|g" \
    -e "s|@SERVICE_USER@|$SERVICE_USER|g" \
    -e "s|@PORT@|$PORT|g" \
    "$source" >"$rendered"
  if grep -qE '@[A-Z_]+@' "$rendered"; then
    die "$source contains an unknown placeholder"
  fi

  # install -d would reset the mode of an existing directory, rules.d is 750 on Debian
  if [[ ! -d "$target_dir" ]]; then
    as_root install -d -m 755 "$target_dir"
  fi
  as_root install -m "$mode" -o root -g root "$rendered" "$target"
}

echo "Installing service..."
install_rendered volterra-core.service /etc/systemd/system/volterra-core.service
if [[ "$VARIANT" == image ]]; then
  install_rendered volterra-core-image.conf /etc/systemd/system/volterra-core.service.d/image.conf
  install_rendered volterra-core.socket /etc/systemd/system/volterra-core.socket
  install_rendered volterra-tmpfiles.conf /etc/tmpfiles.d/volterra.conf

  echo "Installing the Wi-Fi and SSH setup..."
  install_rendered volterra-captive-dns.conf /etc/NetworkManager/dnsmasq-shared.d/volterra.conf
  install_rendered volterra-wifi-country.service /etc/systemd/system/volterra-wifi-country.service
  install_rendered volterra-wifi-country /usr/lib/volterra/wifi-country 755
  install_rendered ../config/wifi-countries.txt /usr/lib/volterra/wifi-countries.txt
  install_rendered volterra-access.service /etc/systemd/system/volterra-access.service
  install_rendered volterra-access /usr/lib/volterra/access 755

  echo "Installing the update check..."
  install_rendered volterra-update-check.service /etc/systemd/system/volterra-update-check.service
  install_rendered volterra-update-check /usr/lib/volterra/update-check 755
fi

echo "Installing polkit rule for OwnTone restart, reboot, power-off and network setup..."
install_rendered 50-volterra.rules /etc/polkit-1/rules.d/50-volterra.rules

echo "Installing OwnTone Avahi fix..."
install_rendered avahi-resync.conf /etc/systemd/system/owntone.service.d/avahi-resync.conf

echo "Installing Avahi service advertisement on port $PORT..."
install_rendered volterra-air.service.xml /etc/avahi/services/volterra-air.service
