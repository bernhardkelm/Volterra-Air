.PHONY: install dev start stop restart logs resync-speakers sync

PI_HOST ?= volterra.local
PI_DIR ?= Volterra-Air

install:   ## Build, install, and enable the production service
	./scripts/install.sh

dev:       ## Stop service and start hot-reload dev mode (restores service on exit)
	./scripts/dev.sh

start:     ## Start the production service
	sudo systemctl start volterra-core

stop:      ## Stop the production service
	sudo systemctl stop volterra-core

restart:   ## Restart the production service
	sudo systemctl restart volterra-core

logs:      ## Follow service logs
	journalctl -u volterra-core -f

resync-speakers:   ## Force Avahi to re-probe; use if speakers are missing after boot or owntone restart
	sudo systemctl restart avahi-daemon

sync:      ## Mirror the working tree to the Pi over SSH (run on the dev machine, see .rsync-exclude)
	rsync -rlptzi --delete --exclude-from=.rsync-exclude ./ $(PI_HOST):$(PI_DIR)/
