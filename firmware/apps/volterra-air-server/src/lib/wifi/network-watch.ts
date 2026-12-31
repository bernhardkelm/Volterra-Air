import { setTimeout as sleep } from 'node:timers/promises';
import type { NetworkLinks, WifiBackend } from './backend.js';

/** Time NetworkManager gets after boot until the Wi-Fi device can be used. */
const BOOT_WAIT_MS = 90_000;
const BOOT_POLL_MS = 2000;
const WATCH_INTERVAL_MS = 5000;

/**
 * Waits until the Wi-Fi device is ready and decides whether the device needs setup: there is
 * neither a cable nor a saved network.
 *
 * @param {WifiBackend} backend - Network
 * @param {() => boolean} isTaken - Whether waiting became pointless, setup was started by hand
 * @param {AbortSignal} signal - Stops waiting, the promise then rejects
 * @returns {Promise<boolean>} - True when setup should start
 */
export async function needsSetup(
  backend: WifiBackend,
  isTaken: () => boolean,
  signal: AbortSignal,
): Promise<boolean> {
  const deadline = performance.now() + BOOT_WAIT_MS;
  let cleaned = false;
  while (!isTaken()) {
    const expired = performance.now() >= deadline;
    try {
      if (!cleaned) {
        await backend.cleanUp();
        cleaned = true;
      }
      const links = await backend.getLinks();
      if (links.ethernet || links.savedNetwork) {
        return false;
      }
      if (links.wifiReady && (links.startupComplete || expired)) {
        return !isTaken();
      }
    } catch (err: unknown) {
      if (expired) {
        throw err;
      }
    }
    if (expired) {
      console.warn('Wi-Fi setup: no usable Wi-Fi device');
      return false;
    }
    await sleep(BOOT_POLL_MS, undefined, { signal });
  }
  return false;
}

/**
 * Reports the network links in a fixed interval, starting at once.
 *
 * @param {WifiBackend} backend - Network
 * @param {(links: NetworkLinks) => void} onLinks - Called with each reading
 * @param {AbortSignal} signal - Stops watching
 * @returns {Promise<void>} - Resolves once watching has stopped
 */
export async function watchLinks(
  backend: WifiBackend,
  onLinks: (links: NetworkLinks) => void,
  signal: AbortSignal,
): Promise<void> {
  while (!signal.aborted) {
    try {
      const links = await backend.getLinks();
      if (!signal.aborted) {
        onLinks(links);
      }
    } catch (err: unknown) {
      console.warn('Wi-Fi setup: link check failed:', err);
    }
    await sleep(WATCH_INTERVAL_MS, undefined, { signal }).catch(() => undefined);
  }
}
