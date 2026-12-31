import './env.js';
import http from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import compression from 'compression';
import type { AppState, HardwareStatus, UpdateStatus } from '@volterra/types';

import { loadHardwareConfig } from './lib/config.js';
import { StateManager } from './lib/state.js';
import { AnimationStore } from './lib/animation-store.js';
import { OwnToneWsClient } from './lib/owntone-ws.js';
import { EncoderHandler } from './lib/encoder.js';
import { MatrixDriver } from './lib/matrix.js';
import { ZoneDisplays } from './lib/zone-displays.js';
import { attachWsServer } from './lib/ws-server.js';
import { AudioPipeManager } from './lib/audio-pipe.js';
import { takeActivationFd } from './lib/socket-activation.js';
import { MasterButton } from './lib/master-button.js';
import { createWifiSetup } from './lib/wifi/create-setup.js';
import { MatrixSetupDisplay } from './lib/wifi/setup-display.js';
import { startAutoUpdate } from './lib/update/auto-update.js';
import { createUpdater } from './lib/update/create-updater.js';
import { createApiRouter } from './routes/index.js';
import { buildHardwareStatus } from './routes/status.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { createCaptivePortal } from './middleware/captive-portal.js';
import { originGuard } from './middleware/origin-guard.js';
import { OutputSyncRunner, deselectAllOutputs } from './lib/owntone-sync.js';
import { OutputTracker } from './lib/output-tracker.js';
import { bounded, step } from './lib/shutdown-steps.js';

/**
 * Reads a positive duration in milliseconds from the environment.
 *
 * @param {string} name - Environment variable name
 * @param {number} fallback - Value used when the variable is unset, empty or not a positive number
 * @returns {number} - Duration in milliseconds
 */
function envMs(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

const DISABLE_HARDWARE = process.env.DISABLE_HARDWARE === 'true';
const OWNTONE_POLL_INTERVAL_MS = envMs('OWNTONE_POLL_INTERVAL_MS', 30_000);
const OWNTONE_STALE_WINDOW_MS = envMs('OWNTONE_STALE_WINDOW_MS', 120_000);
const STATUS_BROADCAST_INTERVAL_MS = 2000;
const ENCODER_VOLUME_STEP = 2;
const SHUTDOWN_HARD_TIMEOUT_MS = 5000;
const SHUTDOWN_DESELECT_TIMEOUT_MS = 2500;
const SHUTDOWN_SYNC_STOP_MS = 1500;
const SHUTDOWN_WIFI_MS = 1000;

// Throws on a missing or malformed file, so startup fails fast
const hw = loadHardwareConfig();
const animStore = new AnimationStore();
const state = new StateManager();

const ownToneWs = new OwnToneWsClient();
const encoder = new EncoderHandler(hw.encoders);
const matrix = new MatrixDriver(
  Object.fromEntries(hw.displays.map((d) => [d.zoneIndex, d.i2cAddress])),
);
const zoneDisplays = new ZoneDisplays(matrix, animStore);
const audioPipe = new AudioPipeManager();
const setupDisplay = new MatrixSetupDisplay(matrix);
const wifi = createWifiSetup(setupDisplay);
const updater = createUpdater(
  () => matrix.isAvailable(),
  () => state.getState().testVersions,
);
const hardware = { matrix, encoder, ownToneWs, audioPipe };

const app = express();
const host = process.env.SERVER_HOST ?? '0.0.0.0';
const rawPort = process.env.SERVER_PORT?.trim() ?? '';
// Empty counts as unset, Number('') is 0 and would bind a random port
const port = rawPort === '' ? 3000 : Number(rawPort);
const activationFd = takeActivationFd();

app.disable('x-powered-by');
app.use(compression());
if (wifi !== null) {
  // before the static files and the origin guard, probes of phones carry foreign host names
  app.use(createCaptivePortal(wifi.setup));
}
// No CORS, the UI is same-origin; reject cross-site and DNS-rebinding requests before body parsing
app.use('/api', originGuard);
app.use(express.json());

const httpServer = http.createServer(app);

const {
  broadcastOutputs,
  broadcastStatus,
  broadcastAnimations,
  broadcastUpdate,
  close: closeWs,
} = attachWsServer(httpServer, state, () => updater?.getStatus() ?? null);

animStore.on('change', () => {
  runSubscriber('animation broadcast', () => {
    broadcastAnimations(animStore.getLibrary());
  });
  runSubscriber('animation assignment', () => {
    state.releaseMissingAnimations((id) => animStore.get(id) !== undefined);
  });
  runSubscriber('matrix update', () => {
    zoneDisplays.render(state.getState());
  });
});

const outputTracker = new OutputTracker(OWNTONE_STALE_WINDOW_MS);
const outputSync = new OutputSyncRunner(state, outputTracker, broadcastOutputs);

/**
 * Builds the current hardware status snapshot.
 *
 * @returns {HardwareStatus} - Status of matrix, encoder, OwnTone connection and audio pipe
 */
function getStatus(): HardwareStatus {
  return buildHardwareStatus(hardware);
}

app.use(
  '/api',
  createApiRouter({
    ...hardware,
    state,
    animStore,
    refreshOutputs: () => outputSync.refreshOutputs(),
    wifi,
    updater,
  }),
);
// Unknown API paths 404 as JSON instead of falling through to the SPA's index.html
app.use('/api', notFound);

const clientDist = fileURLToPath(new URL('../../volterra-air-client/dist', import.meta.url));
app.use(express.static(clientDist));
app.get('/{*path}', (_req, res) => {
  res.sendFile(join(clientDist, 'index.html'), (err?: Error) => {
    if (err === undefined || res.headersSent) {
      return;
    }
    console.error('Web UI unavailable:', err.message);
    res.status(503).type('text/plain').send('Web UI not available');
  });
});

app.use(notFound);
app.use(errorHandler);

ownToneWs.on('outputs-changed', () => {
  outputSync.requestReconcile();
});
ownToneWs.connect();

outputSync.refreshOutputs().catch((err) => {
  console.warn('Initial outputs fetch failed:', err);
});

const pollTimer = setInterval(() => {
  outputSync.requestReconcile();
}, OWNTONE_POLL_INTERVAL_MS);

const statusTimer = setInterval(() => {
  broadcastStatus(getStatus());
}, STATUS_BROADCAST_INTERVAL_MS);

encoder.on('rotate', (evt: { encoderIndex: number; delta: 1 | -1 }) => {
  const { encoderIndex, delta } = evt;
  if (encoderIndex === 0) {
    const cur = state.getState().masterVolume;
    state.setMasterVolume(cur + delta * ENCODER_VOLUME_STEP);
  } else {
    const zone = state.getState().zones.find((z) => z.encoderIndex === encoderIndex);
    if (zone) {
      state.setZoneVolume(encoderIndex, zone.intendedVolume + delta * ENCODER_VOLUME_STEP);
    }
  }
});

// Main encoder: single press toggles master, double press rescans outputs, long press Wi-Fi setup
const masterButton = new MasterButton({
  onSingle: () => {
    state.setMasterEnabled(!state.getState().masterEnabled);
  },
  onDouble: () => {
    outputSync.refreshOutputs().catch((err) => {
      console.warn('OwnTone rescan failed:', err);
    });
  },
  ...(wifi === null
    ? {}
    : {
        hold: {
          onProgress: (share: number | null) => {
            setupDisplay.showHold(share);
          },
          onLongPress: () => {
            wifi.setup.toggle();
          },
        },
      }),
});

encoder.on('switch', (evt: { encoderIndex: number; pressed: boolean }) => {
  if (evt.encoderIndex === 0) {
    masterButton.edge(evt.pressed);
  }
});

encoder.on('push', (evt: { encoderIndex: number }) => {
  const { encoderIndex } = evt;
  if (encoderIndex === 0) {
    masterButton.press();
  } else {
    const zone = state.getState().zones.find((z) => z.encoderIndex === encoderIndex);
    if (zone) {
      state.setZoneEnabled(encoderIndex, !zone.enabled);
    }
  }
});

encoder.on('error', (err: Error) => {
  console.error('EncoderHandler fatal error:', err.message);
});
// An 'error' event without a listener is thrown and crashes the process
audioPipe.on('error', (err: Error) => {
  console.error('AudioPipe error:', err.message);
});
if (!DISABLE_HARDWARE) {
  encoder.start();
}

let prevBrightness = state.getState().ledBrightness ?? 15;

/**
 * Sets the matrix brightness, logging a failed I2C write.
 *
 * @param {number} level - Brightness 0 to 15
 * @returns {void}
 */
function applyBrightness(level: number): void {
  matrix.setBrightness(level).catch((err) => {
    console.error('Matrix brightness error:', err);
  });
}

/**
 * Starts audio capture, logging a failed start.
 *
 * @returns {void}
 */
function startAudioPipe(): void {
  audioPipe.start().catch((err) => {
    console.error('AudioPipe start error:', err);
  });
}

if (!DISABLE_HARDWARE) {
  matrix
    .init()
    .then(() => {
      const appState = state.getState();
      applyBrightness(appState.ledBrightness ?? 15);
      zoneDisplays.render(appState);
    })
    .catch((err) => {
      console.error('Matrix init error:', err);
    });
}

let prevMasterEnabled = state.getState().masterEnabled;

/**
 * Runs a change subscriber, logging a failure instead of letting it propagate into the state
 * setter or animation store that emitted the change.
 *
 * @param {string} name - Subscriber name for the log
 * @param {() => void} fn - Subscriber body
 * @returns {void}
 */
function runSubscriber(name: string, fn: () => void): void {
  try {
    fn();
  } catch (err) {
    console.error(`Change subscriber: ${name} failed:`, err);
  }
}

/**
 * Starts or stops audio and OwnTone output sync for a state change.
 *
 * @param {AppState} appState - New application state
 * @returns {void}
 */
function syncAudioAndOutputs(appState: AppState): void {
  if (appState.masterEnabled !== prevMasterEnabled) {
    prevMasterEnabled = appState.masterEnabled;
    if (appState.masterEnabled) {
      startAudioPipe();
      outputSync.requestStateSync();
    } else {
      // Immediate deselect, cancels any queued sync so a pending select cannot re-enable speakers
      outputSync.syncNow();
      audioPipe.stop().catch((err) => {
        console.error('AudioPipe stop error:', err);
      });
    }
  } else {
    outputSync.requestStateSync();
  }
}

/**
 * Updates brightness and zone displays on the LED matrices for a state change.
 *
 * @param {AppState} appState - New application state
 * @returns {void}
 */
function syncMatrix(appState: AppState): void {
  const brightness = appState.ledBrightness ?? 15;
  if (brightness !== prevBrightness) {
    prevBrightness = brightness;
    applyBrightness(brightness);
  }
  zoneDisplays.render(appState);
}

state.on('change', (appState: AppState) => {
  runSubscriber('audio and output sync', () => {
    syncAudioAndOutputs(appState);
  });
  runSubscriber('matrix update', () => {
    syncMatrix(appState);
  });
});

if (prevMasterEnabled) {
  startAudioPipe();
}

httpServer.on('error', (err: Error) => {
  console.error('HTTP server error:', err);
  // Failed listen (e.g. EADDRINUSE): exit without the shutdown path, which would deselect outputs
  if (!httpServer.listening) {
    process.exit(1);
  }
  process.exitCode = 1;
  void shutdown();
});

if (activationFd === null) {
  httpServer.listen(port, host, () => {
    console.log(`Volterra Air listening on http://${host}:${port}`);
  });
} else {
  httpServer.listen({ fd: activationFd }, () => {
    console.log('Volterra Air listening on the socket passed by systemd');
  });
}

wifi?.setup.start();
updater?.on('change', (status: UpdateStatus) => {
  runSubscriber('update broadcast', () => {
    broadcastUpdate(status);
  });
});
updater?.start();
const stopAutoUpdate =
  updater === null
    ? null
    : startAutoUpdate({
        updater,
        isEnabled: () => state.getState().autoUpdate,
        isPlaying: () => {
          const { masterEnabled, zones } = state.getState();
          return masterEnabled && zones.some((zone) => zone.enabled);
        },
      });

// broken on purpose, the update check has to refuse a server that keeps crashing
setTimeout(() => {
  process.exit(1);
}, 30_000);

let shuttingDown = false;

/**
 * Stops timers, child processes and hardware, deselects all OwnTone outputs, persists state and
 * exits with `process.exitCode` (0 unless a fatal error set it). Runs once; a hard timeout forces
 * exit 1 if a step hangs.
 *
 * @returns {Promise<void>}
 */
async function shutdown(): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  setTimeout(() => {
    process.exit(1);
  }, SHUTDOWN_HARD_TIMEOUT_MS).unref();

  masterButton.dispose();
  clearInterval(pollTimer);
  clearInterval(statusTimer);
  stopAutoUpdate?.();
  // Grace for an in-flight PUT runs during the flush and audio steps, deselect must come after it
  const syncStopped = outputSync.stop(SHUTDOWN_SYNC_STOP_MS);
  // Runs in parallel to the steps below, a leftover hotspot is removed at the next start
  const wifiStopped =
    wifi === null ? undefined : bounded(wifi.setup.stop(), SHUTDOWN_WIFI_MS).catch(() => undefined);
  // Flush before the slow steps so the hard timeout cannot drop a pending write
  await step('state flush', () => {
    state.flush();
  });

  await step('audio pipe stop', () => audioPipe.stop());
  await step('OwnTone sync stop', () => syncStopped);
  await step('OwnTone deselect', () => bounded(deselectAllOutputs(), SHUTDOWN_DESELECT_TIMEOUT_MS));
  await step('Wi-Fi setup stop', () => wifiStopped);
  await step('matrix stop', () => matrix.stop());
  await step('encoder stop', () => encoder.stop());
  await step('OwnTone WebSocket stop', () => {
    ownToneWs.stop();
  });
  await step('WebSocket server close', () => {
    closeWs();
  });
  await step('HTTP server close', () => {
    httpServer.close();
  });
  await step('state flush', () => {
    state.flush();
  });
  process.exit();
}
process.on('SIGTERM', () => {
  void shutdown();
});
process.on('SIGINT', () => {
  void shutdown();
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception, shutting down:', err);
  process.exitCode = 1;
  void shutdown();
});
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});
