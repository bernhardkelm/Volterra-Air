import { EventEmitter } from 'node:events';
import WebSocket from 'ws';
import type { RawData } from 'ws';
import { rawToString } from './ws-utils.js';

const restUrl = new URL(process.env.OWNTONE_URL ?? 'http://localhost:3689');
// OwnTone serves WebSocket on its own port (default 3688, see /api/config websocket_port)
const wsPort = process.env.OWNTONE_WS_PORT ?? '3688';
const WS_URL = `ws://${restUrl.hostname}:${wsPort}`;
const WS_ORIGIN = restUrl.origin;

/** Abort the opening handshake when OwnTone accepts TCP but never answers the upgrade. */
const HANDSHAKE_TIMEOUT_MS = 10_000;
/** Ping interval; a connection without pong or message for one interval is terminated. */
const HEARTBEAT_INTERVAL_MS = 15_000;

interface OwnToneWsFrame {
  notify: string[];
}

/**
 * Event types we subscribe to. OwnTone only pushes events a client has explicitly requested
 * (its per-client event mask starts empty), so this must be sent after every (re)connect.
 */
const SUBSCRIBED_EVENTS = ['outputs', 'volume'] as const;

/**
 * Subscribes to OwnTone's WebSocket notification stream.
 * Emits 'outputs-changed' when OwnTone notifies about outputs or (speaker) volume, and once
 * after every (re)connect. Keeps a single socket, detects stalled handshakes and half-open
 * connections (ping/pong heartbeat) and reconnects with capped exponential back-off.
 */
export class OwnToneWsClient extends EventEmitter {
  private ws: WebSocket | null = null;
  private attempt = 0;
  private stopped = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private alive = false;
  // sticky, a peer that never answered a ping must not be dropped for being idle
  private pongSeen = false;
  private warnedNoPong = false;

  /**
   * Returns whether the WebSocket connection to OwnTone is currently open.
   * @returns {boolean} - Whether the connection is open
   */
  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  /**
   * Opens the WebSocket connection to OwnTone. Clears the stopped flag so reconnects resume.
   * Does nothing while the current socket is connecting or open.
   * @returns {void}
   */
  connect(): void {
    this.stopped = false;
    const state = this.ws?.readyState;
    if (state === WebSocket.CONNECTING || state === WebSocket.OPEN) {
      return;
    }
    this.clearReconnectTimer();
    this.openSocket();
  }

  /**
   * Permanently closes the connection and suppresses all future reconnect attempts.
   * @returns {void}
   */
  stop(): void {
    this.stopped = true;
    this.clearReconnectTimer();
    this.stopHeartbeat();
    this.ws?.close();
  }

  /**
   * Cancels a pending reconnect attempt, if any.
   * @returns {void}
   */
  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  /**
   * Creates a new WebSocket connection to OwnTone and wires event handlers. Events from a
   * socket that has since been replaced are ignored.
   * Emits a sync event on open so any changes missed during a reconnect gap are recovered.
   * @returns {void}
   */
  private openSocket(): void {
    const ws = new WebSocket(WS_URL, ['notify'], {
      headers: { Origin: WS_ORIGIN },
      handshakeTimeout: HANDSHAKE_TIMEOUT_MS,
    });
    this.ws = ws;

    ws.on('open', () => {
      if (this.ws !== ws) {
        return;
      }
      this.attempt = 0;
      console.log('OwnTone WebSocket connected');
      ws.send(JSON.stringify({ notify: SUBSCRIBED_EVENTS }), (err) => {
        if (err) {
          console.warn('OwnTone WebSocket subscribe failed:', err.message);
        }
      });
      this.startHeartbeat(ws);
      this.emit('outputs-changed');
    });

    ws.on('pong', () => {
      if (this.ws !== ws) {
        return;
      }
      this.alive = true;
      this.pongSeen = true;
    });

    ws.on('message', (raw: RawData) => {
      if (this.ws !== ws) {
        return;
      }
      this.alive = true;
      try {
        const frame = JSON.parse(rawToString(raw)) as OwnToneWsFrame;
        // per-speaker volume changes live on the outputs list
        if (
          Array.isArray(frame.notify) &&
          (frame.notify.includes('outputs') || frame.notify.includes('volume'))
        ) {
          this.emit('outputs-changed');
        }
      } catch {
        // unparseable frames are ignored
      }
    });

    ws.on('close', () => {
      if (this.ws !== ws) {
        return;
      }
      this.stopHeartbeat();
      if (!this.stopped) {
        this.scheduleReconnect();
      }
    });

    ws.on('error', (err) => {
      if (this.ws !== ws) {
        return;
      }
      console.warn('OwnTone WebSocket error:', err.message);
    });
  }

  /**
   * Pings the socket every HEARTBEAT_INTERVAL_MS and terminates it when neither a pong nor
   * a message arrived since the previous ping, which fires 'close' and the reconnect.
   * Termination only applies once OwnTone has answered a ping at least once, so a peer
   * without pong support is never dropped for being idle.
   * @param {WebSocket} ws - The socket that just opened
   * @returns {void}
   */
  private startHeartbeat(ws: WebSocket): void {
    this.stopHeartbeat();
    this.alive = true;
    this.heartbeatTimer = setInterval(() => {
      if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) {
        return;
      }
      if (!this.alive) {
        if (this.pongSeen) {
          console.warn(`OwnTone WebSocket silent for ${HEARTBEAT_INTERVAL_MS} ms, reconnecting`);
          ws.terminate();
          return;
        }
        if (!this.warnedNoPong) {
          this.warnedNoPong = true;
          console.warn('OwnTone WebSocket sent no pong yet, half-open detection waits for one');
        }
      }
      this.alive = false;
      ws.ping();
    }, HEARTBEAT_INTERVAL_MS);
  }

  /**
   * Stops the heartbeat interval, if any.
   * @returns {void}
   */
  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  /**
   * Schedules a reconnect attempt with exponential back-off capped at 30 s.
   * Only reconnects if stop() has not been called.
   * @returns {void}
   */
  private scheduleReconnect(): void {
    const delay = Math.min(1000 * 2 ** this.attempt, 30_000);
    this.attempt++;
    console.log(`OwnTone WebSocket reconnecting in ${delay}ms (attempt ${this.attempt})`);
    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.stopped) {
        this.openSocket();
      }
    }, delay);
  }
}
