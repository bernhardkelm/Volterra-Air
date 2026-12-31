# volterra-air-client

Vue 3 + Vite web UI of Volterra Air: volume and mute per zone, speaker routing, the LED matrix
editor, the settings, and the Wi-Fi and zone setup of a new device. It talks to the server over
REST (`/api`) and WebSocket (`/ws`), always with relative URLs.

Run the commands below in `firmware/`. The setup is in [CONTRIBUTING.md](../../../CONTRIBUTING.md),
environment variables and API are in [docs/configuration.md](../../../docs/configuration.md).

## Development

```sh
npm run start:dev                          # types, server and client together
npm run -w volterra-air-client start:dev   # only the client
```

The Vite server listens on port 5173 and proxies `/api` and `/ws` to the server on `localhost`,
port `SERVER_PORT` (default 3000).

## Checks and build

```sh
npm run -w volterra-air-client typecheck
npm run -w volterra-air-client lint
npm run -w volterra-air-client build
```

The build runs the type check first and writes `dist/`, which the server serves in production.
