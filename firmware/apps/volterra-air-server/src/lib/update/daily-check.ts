import type { Updater } from './updater.js';

const TICK_MS = 60_000;
const RETRY_MS = 60 * 60_000;

/**
 * Looks for a new version once per calendar day of the device: at midnight, or soon after the
 * start when the device was off by then. Asks again an hour later when GitHub did not answer.
 *
 * @param {Updater} updater - Updater that keeps the result
 * @param {() => boolean} isEnabled - Returns whether the user wants the check
 * @returns {() => void} - Stops the check
 */
export function startDailyCheck(updater: Updater, isEnabled: () => boolean): () => void {
  let checkedOn: string | null = null;
  let retryAt = 0;

  /**
   * Checks when the day has changed. Compares dates every minute instead of waiting for midnight,
   * the clock of a Pi jumps when it gets the time from the network.
   *
   * @returns {Promise<void>} - Never rejects
   */
  async function tick(): Promise<void> {
    if (!isEnabled()) {
      return;
    }
    const today = new Date().toDateString();
    if (today === checkedOn || performance.now() < retryAt || !updater.isIdle()) {
      return;
    }
    retryAt = performance.now() + RETRY_MS;
    if (await updater.checkInBackground()) {
      checkedOn = today;
      retryAt = 0;
    }
  }

  const timer = setInterval(() => void tick(), TICK_MS);
  timer.unref();
  return () => {
    clearInterval(timer);
  };
}
