import { setTimeout as sleep } from 'node:timers/promises';
import type { WifiConnection, WifiFailureReason, WifiNetwork } from '@volterra/types';
import type { NetworkLinks, WifiBackend, WifiTarget } from './backend.js';

const SCAN_MS = 1500;
const HOTSPOT_MS = 1000;
const CONNECT_MS = 4000;

/** Passwords that make the fake fail, anything else connects. */
const FAILURES: ReadonlyMap<string, WifiFailureReason> = new Map([
  ['wrongpassword', 'wrong-password'],
  ['notfound', 'not-found'],
  ['noaddress', 'no-address'],
  ['timeout1', 'timeout'],
  ['failed12', 'failed'],
]);

/**
 * Builds a fake scan entry.
 *
 * @param {string} name - Network name
 * @param {number} signal - Strength in percent
 * @param {WifiNetwork['security']} security - Kind of protection
 * @returns {WifiNetwork} - Scan entry
 */
function network(name: string, signal: number, security: WifiNetwork['security']): WifiNetwork {
  return { id: Buffer.from(name, 'utf-8').toString('hex'), name, signal, security };
}

const NETWORKS: readonly WifiNetwork[] = [
  network('Living Room', 88, 'wpa'),
  network('Living Room WPA3', 71, 'wpa3'),
  network('Café <b>Guest</b>', 64, 'open'),
  network('Office Enterprise', 52, 'unsupported'),
  network('A neighbour with a very long name', 31, 'wpa'),
  network('--help:me\\now', 12, 'wpa'),
];

/** Simulates the network for development without a Raspberry Pi. Nothing leaves the process. */
export class FakeWifiBackend implements WifiBackend {
  readonly hotspotAddress = null;
  private connection: WifiConnection | null = null;

  /**
   * Does nothing, the fake leaves nothing behind.
   *
   * @returns {Promise<void>} - Resolves at once
   */
  cleanUp(): Promise<void> {
    return Promise.resolve();
  }

  /**
   * Reports no cable, and a saved network once connect() has succeeded.
   *
   * @returns {Promise<NetworkLinks>} - Simulated links
   */
  getLinks(): Promise<NetworkLinks> {
    return Promise.resolve({
      ethernet: false,
      savedNetwork: this.connection !== null,
      wifiReady: true,
      startupComplete: true,
    });
  }

  /**
   * Returns a fixed list after a short delay.
   *
   * @param {AbortSignal} signal - Ends the scan early
   * @returns {Promise<WifiNetwork[]>} - Simulated networks
   */
  async scan(signal: AbortSignal): Promise<WifiNetwork[]> {
    await sleep(SCAN_MS, undefined, { signal });
    return [...NETWORKS];
  }

  /**
   * Waits like a real hotspot start.
   *
   * @param {string} _code - Hotspot password (unused)
   * @param {AbortSignal} signal - Ends the attempt early
   * @returns {Promise<void>} - Resolves after a short delay
   */
  async openHotspot(_code: string, signal: AbortSignal): Promise<void> {
    await sleep(HOTSPOT_MS, undefined, { signal });
  }

  /**
   * Does nothing, there is no hotspot.
   *
   * @returns {Promise<void>} - Resolves at once
   */
  closeHotspot(): Promise<void> {
    return Promise.resolve();
  }

  /**
   * Succeeds, unless the password is one of FAILURES.
   *
   * @param {WifiTarget} target - Network to join
   * @param {AbortSignal} signal - Ends the attempt early
   * @returns {Promise<WifiFailureReason | null>} - Null on success, otherwise the reason
   */
  async connect(target: WifiTarget, signal: AbortSignal): Promise<WifiFailureReason | null> {
    await sleep(CONNECT_MS, undefined, { signal });
    const failure = FAILURES.get(target.password ?? '');
    if (failure !== undefined) {
      return failure;
    }
    this.connection = { name: target.ssid, signal: 88, address: '192.0.2.10' };
    return null;
  }

  /**
   * Returns the network of the last successful connect().
   *
   * @returns {Promise<WifiConnection | null>} - Simulated connection
   */
  getConnection(): Promise<WifiConnection | null> {
    return Promise.resolve(this.connection);
  }
}
