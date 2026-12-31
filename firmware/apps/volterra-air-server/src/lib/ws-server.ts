import type { IncomingMessage, Server } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { RawData } from 'ws';
import type {
  AnimationEntry,
  AppState,
  HardwareStatus,
  OwnToneOutput,
  UpdateStatus,
  WsServerMessage,
} from '@volterra/types';
import type { StateManager } from './state.js';
import { createRateLimiter, rawToString } from './ws-utils.js';
import { validateClientMessage } from './validate.js';
import { isAllowedRequest } from '../middleware/origin-guard.js';

/** Largest accepted client frame. Client messages are tiny; this bounds memory per frame. */
const MAX_PAYLOAD_BYTES = 64 * 1024;
/** Interval between ping rounds; a client that has not ponged since the last round is dropped. */
const HEARTBEAT_INTERVAL_MS = 30_000;
/** Sustained client messages per second per connection; a volume drag sends far fewer. */
const RATE_LIMIT_PER_SECOND = 50;
/** Client messages accepted back to back before the rate limit applies. */
const RATE_LIMIT_BURST = 50;
/** Unsent bytes above which a slow client is skipped by broadcasts instead of buffering more. */
const MAX_BUFFERED_BYTES = 1024 * 1024;

/**
 * Sends a JSON-serialised message to a single WebSocket client if its connection is open.
 * @param {WebSocket} ws - Target client connection
 * @param {WsServerMessage} msg - Typed server message to send
 * @returns {void}
 */
function send(ws: WebSocket, msg: WsServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

/**
 * Parses, validates and dispatches an incoming client WebSocket message to the matching
 * state mutation. Sends an error frame back on invalid JSON or invalid/unknown messages.
 * @param {StateManager} state - Application state manager
 * @param {string} raw - Raw JSON string received from the client
 * @param {WebSocket} ws - Client connection used to send error responses
 * @returns {void}
 */
function handleClientMessage(state: StateManager, raw: string, ws: WebSocket): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    send(ws, { type: 'error', message: 'Invalid JSON' });
    return;
  }

  const zoneExists = (i: number): boolean =>
    state.getState().zones.some((z) => z.encoderIndex === i);
  const result = validateClientMessage(parsed, zoneExists);
  if (!result.ok) {
    send(ws, { type: 'error', message: result.error });
    return;
  }

  const msg = result.value;
  switch (msg.type) {
    case 'setZoneVolume':
      state.setZoneVolume(msg.zoneIndex, msg.volume);
      break;
    case 'setZoneEnabled':
      state.setZoneEnabled(msg.zoneIndex, msg.enabled);
      break;
    case 'setMasterVolume':
      state.setMasterVolume(msg.volume);
      break;
    case 'setMasterEnabled':
      state.setMasterEnabled(msg.enabled);
      break;
  }
}

/**
 * Attaches a WebSocket server to the existing HTTP server and wires all real-time messaging.
 * On each new connection: sends current state, cached outputs, cached hardware status and the
 * update status.
 * On state change: broadcasts the updated AppState to all open clients.
 * Dead connections are detected with a ping/pong heartbeat and terminated.
 * Client messages are rate limited per connection, excess messages are dropped.
 * Returns the output, status, animation and update broadcast functions plus a close function for shutdown.
 * @param {Server} httpServer - The HTTP server to upgrade WebSocket connections on (/ws path)
 * @param {StateManager} state - Application state manager
 * @param {() => UpdateStatus | null} getUpdateStatus - Returns null when updates are off
 * @returns {{ broadcastOutputs: Function, broadcastStatus: Function, broadcastAnimations: Function, broadcastUpdate: Function, close: Function }} - Handles
 */
export function attachWsServer(
  httpServer: Server,
  state: StateManager,
  getUpdateStatus: () => UpdateStatus | null,
): {
  broadcastOutputs: (outputs: OwnToneOutput[]) => void;
  broadcastStatus: (status: HardwareStatus) => void;
  broadcastAnimations: (library: AnimationEntry[]) => void;
  broadcastUpdate: (status: UpdateStatus) => void;
  close: () => void;
} {
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: MAX_PAYLOAD_BYTES,
    // browsers apply no CORS to WebSockets, so Origin/Host are checked here (cross-site hijacking)
    verifyClient: (info: { req: IncomingMessage }) => isAllowedRequest(info.req),
  });
  const alive = new WeakMap<WebSocket, boolean>();
  let cachedOutputs: OwnToneOutput[] = [];
  let cachedStatus: HardwareStatus | null = null;

  /**
   * Serialises a message once and sends it to every open client. Does nothing (not even
   * serialisation) when no client is connected, so periodic broadcasts are free when idle.
   * Clients with more than MAX_BUFFERED_BYTES unsent are skipped; the next state, outputs or
   * status broadcast carries the full snapshot again.
   * @param {WsServerMessage} msg - Message to broadcast
   * @returns {void}
   */
  function broadcast(msg: WsServerMessage): void {
    if (wss.clients.size === 0) {
      return;
    }
    const json = JSON.stringify(msg);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN && client.bufferedAmount <= MAX_BUFFERED_BYTES) {
        client.send(json);
      }
    }
  }

  /**
   * Caches the latest output list and pushes it to all open clients.
   * @param {OwnToneOutput[]} outputs - Updated list of OwnTone audio outputs
   * @returns {void}
   */
  function broadcastOutputs(outputs: OwnToneOutput[]): void {
    cachedOutputs = outputs;
    broadcast({ type: 'outputs', payload: outputs });
  }

  /**
   * Caches the latest hardware status and pushes it to all open clients.
   * @param {HardwareStatus} status - Current hardware status snapshot
   * @returns {void}
   */
  function broadcastStatus(status: HardwareStatus): void {
    cachedStatus = status;
    broadcast({ type: 'status', payload: status });
  }

  /**
   * Pushes the full animation library to all open clients.
   * @param {AnimationEntry[]} library - Predefined and custom animations
   * @returns {void}
   */
  function broadcastAnimations(library: AnimationEntry[]): void {
    broadcast({ type: 'animations', payload: library });
  }

  /**
   * Pushes the update status to all open clients.
   * @param {UpdateStatus} status - Current update status
   * @returns {void}
   */
  function broadcastUpdate(status: UpdateStatus): void {
    broadcast({ type: 'update', payload: status });
  }

  wss.on('connection', (ws) => {
    alive.set(ws, true);
    ws.on('pong', () => {
      alive.set(ws, true);
    });
    ws.on('error', (err) => {
      console.warn('WebSocket client error:', err.message);
    });

    send(ws, { type: 'state', payload: state.getState() });
    if (cachedOutputs.length > 0) {
      send(ws, { type: 'outputs', payload: cachedOutputs });
    }
    if (cachedStatus !== null) {
      send(ws, { type: 'status', payload: cachedStatus });
    }
    const updateStatus = getUpdateStatus();
    if (updateStatus !== null) {
      send(ws, { type: 'update', payload: updateStatus });
    }

    const takeToken = createRateLimiter(RATE_LIMIT_PER_SECOND, RATE_LIMIT_BURST);
    let dropping = false;
    ws.on('message', (raw: RawData) => {
      if (!takeToken()) {
        if (!dropping) {
          dropping = true;
          console.warn('WebSocket client exceeds rate limit, dropping messages');
        }
        return;
      }
      dropping = false;
      try {
        handleClientMessage(state, rawToString(raw), ws);
      } catch (err) {
        console.error('WebSocket message handling failed:', err);
        try {
          send(ws, { type: 'error', message: 'Internal error' });
        } catch {
          // connection already broken, nothing more to do
        }
      }
    });
  });

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (alive.get(client) === false) {
        client.terminate();
        continue;
      }
      alive.set(client, false);
      client.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeat.unref();

  // ws re-emits HTTP server errors here, unhandled they would throw before the server's own handler runs
  wss.on('error', () => undefined);

  // Emitted synchronously from setters, a throw here would propagate into the setter's caller
  state.on('change', (appState: AppState) => {
    try {
      broadcast({ type: 'state', payload: appState });
    } catch (err) {
      console.error('WebSocket state broadcast failed:', err);
    }
  });

  /**
   * Terminates all client connections and stops the heartbeat (shutdown).
   * @returns {void}
   */
  function close(): void {
    clearInterval(heartbeat);
    for (const client of wss.clients) {
      client.terminate();
    }
    wss.close();
  }

  return { broadcastOutputs, broadcastStatus, broadcastAnimations, broadcastUpdate, close };
}
