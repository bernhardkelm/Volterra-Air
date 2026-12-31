# Configuration and API

## Environment variables

The defaults are in `.env` in the root of the repository. It is part of Git and holds nothing secret. To change something, create `.env.local` next to it with only the variables you need. It is ignored by Git, is read last and also wins over the environment of the process.

| Variable | Default | Description |
|---|---|---|
| `SERVER_HOST` | `0.0.0.0` | Address the server listens on |
| `SERVER_PORT` | `3000` | Port of the web UI and the API |
| `ALLOWED_HOSTS` | see `.env` | More host names for the [access rules](#access-rules), separated by commas, for example a DNS name from your router |
| `OWNTONE_URL` | `http://localhost:3689` | OwnTone API |
| `OWNTONE_WS_PORT` | `3688` | OwnTone WebSocket |
| `OWNTONE_POLL_INTERVAL_MS` | `30000` | How often the speakers are checked, changes normally arrive over the WebSocket right away |
| `OWNTONE_STALE_WINDOW_MS` | `120000` | How long a missing speaker stays in the list |
| `AUDIO_PIPE_PATH` | `/home/volterra/music/turntable.pipe` | Pipe for the turntable audio |
| `ALSA_CAPTURE_DEVICE` | `hw:sndrpihifiberry,0` | Input for `arecord` |
| `DISABLE_HARDWARE` | `false` | `true` runs without GPIO and I2C |
| `DEBUG_OUTPUT` | `false` | `true` logs every knob event |
| `VOLTERRA_DATA_DIR` | `firmware/data` | Absolute path for the data files. The service of the manual setup can only write to the default, see `DATA_DIR` in `scripts/install.sh` |
| `VOLTERRA_WIFI_SETUP` | empty | `networkmanager` in the image, `fake` for development, empty turns the Wi-Fi setup off |
| `VOLTERRA_SETUP_CODE` | empty | Fixed 8-digit code for the setup hotspot, only for tests. Empty means a new random code each time |
| `VOLTERRA_SETUP_DIR` | system temp directory | Private directory in memory for passing passwords to `nmcli` and the SSH helper, set in the image |
| `VOLTERRA_UPDATES` | empty | Address of GitHub's release list in the image, `fake` for development, empty turns updates off. The address is set in `firmware/systemd/volterra-core-image.conf`, a fork changes it there |

The web UI only sees variables that start with `VITE_`, as `import.meta.env.VITE_NAME`.

## Files

| File | Contents | In Git |
|---|---|---|
| `firmware/config/hardware.json` | [Pins and matrix addresses](hardware.md#changing-pins-or-addresses) | Yes |
| `firmware/config/wifi-countries.txt` | Countries offered in the Wi-Fi setup | Yes |
| `firmware/data/state.json` | Zones with their names, speakers and animations, volumes and on/off settings | No |
| `firmware/data/custom-animations.json` | Your own animations | No |
| `firmware/data/update-pending` | Installed update until the new version is confirmed. After a failed update it stays until the next installation | No |
| `firmware/data/update/` | Download of an update, only during an installation | No |

With `VOLTERRA_DATA_DIR`, the files from `firmware/data/` are in that directory, in the image `/var/lib/volterra`.

The two JSON files in the data directory are replaced in one step, so a power cut never leaves half a file. A file that cannot be read at startup is renamed to `<file>.corrupt-<timestamp>` and the server starts with defaults. A zone without a valid knob or name is dropped with a warning in the log.

## API

All paths start with `/api`, requests and answers are JSON. Errors have the form `{ "error": "..." }`. There is no login, see [Security](../README.md#security).

| Request | Body | Effect |
|---|---|---|
| `GET /state` | | Zones, volumes and settings |
| `GET /status` | | Health of audio, knobs, matrices and OwnTone, version of the image |
| `PUT /master/volume` | `{ "volume": 0-100 }` | Master volume |
| `PUT /master/enabled` | `{ "enabled": true }` | Everything on or off |
| `PUT /zones` | see below | Replaces all zones and hidden speakers |
| `PUT /zones/:knob/volume` | `{ "volume": 0-100 }` | Volume of a zone |
| `PUT /zones/:knob/enabled` | `{ "enabled": true }` | Zone on or off |
| `PUT /zones/:knob/name` | `{ "name": "Kitchen" }` | Name, 1 to 32 characters |
| `PUT /zones/:knob/outputs` | `{ "outputIds": [1, 2] }` | Speakers of the zone |
| `PUT /zones/:knob/playing-animation` | `{ "animationId": "playing" }` | Animation while it plays, `""` for the default |
| `PUT /zones/:knob/placeholder-animation` | `{ "animationId": "zone-1" }` | Icon while it is off, `""` for the default |
| `POST /outputs/refresh` | | Asks OwnTone for its speakers and returns them |
| `PUT /speakers/:id/ignored` | `{ "ignored": true }` | Hides a speaker everywhere |
| `PUT /settings/led-brightness` | `{ "level": 0-15 }` | Brightness of the matrices |
| `PUT /settings/auto-update` | `{ "enabled": true }` | Looks for updates once a day and installs them at night |
| `PUT /settings/test-versions` | `{ "enabled": true }` | Offers pre-releases as updates too, then checks again |
| `POST /settings/reset` | | Deletes the zones and restores the default settings |
| `GET /animations` | | All animations |
| `POST /animations` | `{ "name", "fps", "frames" }` | Creates an animation |
| `PUT /animations/:id` | the fields to change | Changes one of your own animations |
| `DELETE /animations/:id` | | Deletes one of your own animations |
| `POST /animations/:id/duplicate` | | Copies an animation |
| `POST /animations/:id/test` | `{ "zoneIndex": 1 }` | Shows it on a matrix for a moment |
| `POST /system/reload-speakers` | | Restarts OwnTone and searches for speakers again |
| `POST /system/reboot`, `POST /system/shutdown` | | Restarts or powers off the Pi |
| `GET /wifi`, `GET /wifi/setup`, `POST /wifi/setup/connect` | | Wi-Fi setup, only in the image |
| `GET /update` | | Status of the updates: version, current step, progress, last error |
| `POST /update/check` | | Asks GitHub for a newer version |
| `POST /update/install` | | Downloads and installs the version that was found |
| `POST /update/restart` | | Restarts into the installed version |

`:knob` is 1 to 3. The speaker IDs come from OwnTone:

```bash
curl -s -X POST http://localhost:3000/api/outputs/refresh | jq '.[] | {id, name}'

curl -X PUT http://localhost:3000/api/zones -H 'Content-Type: application/json' -d '{
  "ignoredOutputIds": [],
  "zones": [
    { "encoderIndex": 1, "name": "Living Room", "iconId": "zone-1", "outputIds": [12345678] }
  ]
}'
```

A knob that already has a zone keeps its volume, on/off setting and playing animation. A speaker belongs to one zone at most and cannot be hidden at the same time. A request holds at most 64 speakers, and at most 64 can be hidden.

The three update requests answer right away with the status, or with 409 when the step is not possible, for example when nothing was found or updates are off. The progress is in `GET /update` and in the WebSocket messages, the fields are in `firmware/packages/types/src/update.ts`.

The WebSocket at `/ws` sends the state, speakers, status, update status and animations whenever they change. It also accepts volume and on/off messages. The message types are in `firmware/packages/types/src/zone.ts`.

### Access rules

The server sends no CORS headers and answers `/api` and `/ws` with 403 unless these rules are met. They keep other websites from controlling the device through your browser.

- `Host` must name this device: `localhost`, its host name with or without `.local`, one of its IP addresses, or a name from `ALLOWED_HOSTS`.
- Requests without `Origin`, such as those of `curl`, are allowed.
- An `Origin` must name this device and use the port of the request.
- A different port or a `localhost` origin is only accepted from the device itself, for the Vite dev server.
