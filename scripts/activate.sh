#!/usr/bin/env bash
# Reloads systemd, enables the service and restarts it so the current build is live
set -euo pipefail

# unit files must be reloaded before anything is (re)started
sudo systemctl daemon-reload
sudo systemctl enable volterra-core
# enable --now would not restart a running server, so the new build would not load
sudo systemctl restart volterra-core

# the OwnTone drop-in only applies on the next OwnTone start, not restarted here to keep playback running
