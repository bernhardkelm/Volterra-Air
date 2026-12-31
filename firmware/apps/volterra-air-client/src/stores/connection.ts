import { ref } from 'vue';
import { defineStore } from 'pinia';
import type { AppState, WsClientMessage, WsServerMessage } from '@volterra/types';
import { apiJson, errorMessage } from '@/lib/api.js';
import type { ApiOptions } from '@/lib/api.js';

/** Callbacks the connection hands everything it does not handle itself. */
interface ConnectionHandlers {
  /** Runs after every (re)connect, before the server's initial pushes arrive */
  onOpen: () => void;
  /** Receives every server message except `state` and `error`, which the store applies */
  onMessage: (msg: WsServerMessage) => void;
}

/** Outcome of a REST call answered with the full AppState. */
export interface ApiStateResult {
  state: AppState;
  /** False when a WebSocket push arrived meanwhile and the response was discarded */
  applied: boolean;
}

const RECONNECT_MIN_MS = 1_000;
const RECONNECT_MAX_MS = 10_000;
const ERROR_CLEAR_MS = 8_000;

/**
 * Builds the WebSocket URL from the page origin so it works behind the Vite dev proxy,
 * when served by the server itself, and over https.
 *
 * @returns {string} - WebSocket URL of the server's /ws endpoint
 */
function wsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export const useConnectionStore = defineStore('connection', () => {
  /** Mirror of the server's AppState, null until the first push or response */
  const appState = ref<AppState | null>(null);
  /** True while the WebSocket is open */
  const connected = ref(false);
  /** Message of the most recent failure, cleared after ERROR_CLEAR_MS */
  const lastError = ref<string | null>(null);

  let ws: WebSocket | null = null;
  let handlers: ConnectionHandlers | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectDelay = RECONNECT_MIN_MS;
  let errorTimer: ReturnType<typeof setTimeout> | null = null;
  // bumped on every WS state push, REST responses older than a push are discarded
  let stateVersion = 0;

  /**
   * Records a failure so the footer can show it. Clears itself after a few seconds.
   * Safe to pass directly as a `.catch()` handler.
   *
   * @param {unknown} err - Caught error
   * @returns {void}
   */
  function reportError(err: unknown): void {
    lastError.value = errorMessage(err);
    if (errorTimer !== null) {
      clearTimeout(errorTimer);
    }
    errorTimer = setTimeout(() => {
      errorTimer = null;
      lastError.value = null;
    }, ERROR_CLEAR_MS);
  }

  /**
   * Dismisses the currently shown error.
   *
   * @returns {void}
   */
  function clearError(): void {
    if (errorTimer !== null) {
      clearTimeout(errorTimer);
      errorTimer = null;
    }
    lastError.value = null;
  }

  /**
   * Schedules a reconnect attempt with exponential backoff (1 s doubling up to 10 s).
   *
   * @returns {void}
   */
  function scheduleReconnect(): void {
    if (reconnectTimer !== null) {
      return;
    }
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      openSocket();
    }, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, RECONNECT_MAX_MS);
  }

  /**
   * Applies or forwards one raw server frame. Unparsable frames are ignored.
   *
   * @param {string} data - Raw message text
   * @returns {void}
   */
  function handleFrame(data: string): void {
    let msg: WsServerMessage;
    try {
      msg = JSON.parse(data) as WsServerMessage;
    } catch {
      return;
    }
    if (msg.type === 'state') {
      stateVersion++;
      appState.value = msg.payload;
    } else if (msg.type === 'error') {
      reportError(msg.message);
    } else {
      handlers?.onMessage(msg);
    }
  }

  /**
   * Opens the socket unless one is open or connecting, and reconnects with backoff on close.
   *
   * @returns {void}
   */
  function openSocket(): void {
    if (
      ws !== null &&
      (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    const socket = new WebSocket(wsUrl());
    ws = socket;

    socket.onopen = () => {
      if (ws !== socket) {
        return;
      }
      reconnectDelay = RECONNECT_MIN_MS;
      connected.value = true;
      handlers?.onOpen();
    };

    socket.onclose = () => {
      if (ws !== socket) {
        return;
      }
      ws = null;
      connected.value = false;
      scheduleReconnect();
    };

    socket.onerror = () => {
      socket.close();
    };

    socket.onmessage = (event: MessageEvent<string>) => {
      handleFrame(event.data);
    };
  }

  /**
   * Opens the WebSocket connection to the server and keeps it open, reconnecting with backoff.
   * The handlers replace any passed earlier.
   *
   * @param {ConnectionHandlers} next - Receivers for (re)connects and domain messages
   * @returns {void}
   */
  function connect(next: ConnectionHandlers): void {
    handlers = next;
    openSocket();
  }

  /**
   * Sends a typed message to the server over the WebSocket connection.
   * Records an error instead of sending when the socket is not open.
   *
   * @param {WsClientMessage} msg - Message to send
   * @returns {void}
   */
  function send(msg: WsClientMessage): void {
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    } else {
      reportError('Not connected to server');
    }
  }

  /**
   * Performs a REST call that returns the full AppState. The response is applied only if no
   * WebSocket state push arrived while the request was in flight. The server broadcasts every
   * change over WS, so a push received meanwhile is usually at least as new as the response.
   *
   * @param {string} path - Path below /api
   * @param {ApiOptions} opts - Method and JSON body
   * @returns {Promise<ApiStateResult>} - The response state and whether it was applied
   */
  async function apiState(path: string, opts: ApiOptions): Promise<ApiStateResult> {
    const versionAtSend = stateVersion;
    const state = await apiJson<AppState>(path, opts);
    const applied = stateVersion === versionAtSend;
    if (applied) {
      appState.value = state;
    }
    return { state, applied };
  }

  return {
    appState,
    connected,
    lastError,
    reportError,
    clearError,
    connect,
    send,
    apiState,
  };
});
