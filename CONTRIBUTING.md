# Contributing

Volterra Air is in early testing and changes a lot. Please open an issue before you start on something larger, above all if it changes the architecture, the pins, the configuration format or the way OwnTone is used.

## Structure

| Path | Contents |
|---|---|
| `firmware/packages/types/` | `@volterra/types`, TypeScript types shared by server and web UI |
| `firmware/apps/volterra-air-server/` | Server: Node.js 24, Express, controls OwnTone, knobs and matrices |
| `firmware/apps/volterra-air-client/` | Web UI: Vue 3 and Vite |
| `firmware/config/` | Pins, matrix addresses, Wi-Fi countries |
| `firmware/systemd/` | Service files and helpers for the Pi, `scripts/install-files.sh` fills in paths, user and port |
| `firmware/hardware-tests/` | Scripts for checking the wiring |
| `image/` | System image and update files |
| `scripts/` | Behind `make install` and `make dev` |
| `.github/workflows/` | Checks and releases on GitHub |
| `hardware/` | Main board and case |

`firmware/` is an npm workspace, run all npm commands there.

## Development on your computer

You need Node.js 24. No Raspberry Pi is necessary, but without OwnTone the speaker list stays empty.

```bash
cd firmware
npm install
DISABLE_HARDWARE=true npm run start:dev
```

This starts types, server and web UI with hot reload, plus lint and type check in watch mode. `npm run run` leaves the last two out. Open `http://localhost:5173`, the Vite server passes `/api` and `/ws` on to the server on port 3000.

To click through the Wi-Fi setup with a simulated network, open `http://localhost:3000/setup` after:

```bash
npm run -w volterra-air-client build
VOLTERRA_WIFI_SETUP=fake DISABLE_HARDWARE=true npm run -w volterra-air-server start:dev
```

The passwords `wrongpassword`, `notfound`, `noaddress`, `timeout1` and `failed12` fail with that reason, all others connect.

To click through an update without a Pi, open **Settings → Software** on `http://localhost:5173` after:

```bash
VOLTERRA_UPDATES=fake DISABLE_HARDWARE=true npm run start:dev
```

It always finds version 99.0.0, and "Restart Now" does nothing. Restart the server afterwards to see the message for a failed update.

## Development on the Pi

Prepare the Pi with the [manual setup](docs/manual-setup.md). Edit on your computer and copy the files over SSH, which needs a key on the Pi (`ssh-copy-id volterra@volterra.local`):

```bash
make sync                                # to volterra.local, directory Volterra-Air
make sync PI_HOST=volterra@192.168.1.50  # another address, PI_DIR sets the directory
```

> [!CAUTION]
> `make sync` makes the directory on the Pi equal to yours. Changes and extra files there are lost, except for the paths in `.rsync-exclude`, such as `firmware/data/`.

`make dev` on the Pi stops the service, runs the server with hot reload and starts the service again on exit. The web UI comes from the last build then. To work on it, run `npm run -w volterra-air-client start:dev` in a second terminal. Restart `make dev` after changing a `package.json`.

## Checks

```bash
npm run -w @volterra/types build          # first, the others use its result
npm run -w volterra-air-server typecheck
npm run -w volterra-air-server lint
npm run -w volterra-air-server build
npm run -w volterra-air-client lint
npm run -w volterra-air-client build      # includes the type check
```

`npm run -w <package> format` formats the code of server and web UI. GitHub runs these checks on every push and pull request, plus the formatting and `shellcheck` for the shell scripts. There are no automated tests yet, so say in the pull request what you tried and on which hardware.

## Releases

Raise `image/VERSION` in the pull request. After the merge into `main`, GitHub builds and publishes that version. A suffix such as `0.3.0-rc.1` publishes a pre-release from any branch. Details are in [image/README.md](image/README.md#releases).

## Rules

- TypeScript strict, no `any` and no disabled lint rules.
- Small files with one purpose. Every function has a JSDoc comment, other comments only state what the code cannot show.
- Handle errors of all asynchronous code, never leave a promise without a handler.
- GPIO and I2C must not block the event loop. Knobs are read through events, never by polling, and drawing on the matrices must not delay them.
- OwnTone is only controlled through its API and never modified.
- The web UI uses the design tokens and works with keyboard, screen reader and reduced motion.
- A part of the house is called "zone" everywhere, in the web UI and in the code.

Details about pins, matrices and GPIO are in [docs/hardware.md](docs/hardware.md#notes-for-driver-code).

## License

Code contributions are licensed under [MIT](LICENSE), hardware and design contributions under [CC BY-NC 4.0](LICENSE-CC-BY-NC-4.0.txt).
