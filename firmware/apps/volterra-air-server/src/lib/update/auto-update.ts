import type { Updater } from './updater.js';

const NIGHT_HOUR = 4;
const HOUR_MS = 60 * 60_000;
const TICK_MS = 60_000;
const RETRY_MS = HOUR_MS;
// A Pi has no clock of its own, it starts with the time of its last run until the network answers
const MIN_UPTIME_MS = 10 * 60_000;

/** Collaborators of the automatic update. */
interface AutoUpdateDeps {
  updater: Updater;
  /** Whether the user wants automatic updates */
  isEnabled: () => boolean;
  /** Whether music can play, a restart would interrupt it */
  isPlaying: () => boolean;
}

/**
 * Looks for a new version once a day, at four in the morning or soon after the start when the
 * device was off by then. Installs and starts it only between four and five and only while the
 * main switch or all zones are off, otherwise the web UI just points it out. Never repeats a version that failed.
 *
 * @param {AutoUpdateDeps} deps - Updater and the state it depends on
 * @returns {() => void} - Stops the automatic update
 */
export function startAutoUpdate(deps: AutoUpdateDeps): () => void {
  const { updater, isEnabled, isPlaying } = deps;
  let checkedOn: string | null = null;
  let installedOn: string | null = null;
  let retryAt = 0;

  /**
   * Checks unless that already happened today, again an hour later when GitHub did not answer.
   *
   * @param {string} today - Day that began at four
   * @returns {Promise<void>} - Never rejects
   */
  async function check(today: string): Promise<void> {
    if (today === checkedOn || performance.now() < retryAt || !updater.isIdle()) {
      return;
    }
    retryAt = performance.now() + RETRY_MS;
    if (await updater.checkInBackground()) {
      checkedOn = today;
      retryAt = 0;
    }
  }

  /**
   * Takes the next step of an update: installs it, or restarts once it is installed.
   *
   * @param {string} today - Day that began at four
   * @returns {void}
   */
  function proceed(today: string): void {
    const { phase, available, failedVersion, error } = updater.getStatus();
    if (phase === 'ready' && error === null) {
      updater.restart();
      return;
    }
    if (available === null || available.version === failedVersion || installedOn === today) {
      return;
    }
    if (updater.install()) {
      installedOn = today;
    }
  }

  /**
   * Runs every minute instead of waiting for four, the clock jumps when the network sets it.
   *
   * @returns {Promise<void>} - Never rejects
   */
  async function tick(): Promise<void> {
    if (!isEnabled()) {
      return;
    }
    const now = new Date();
    const today = new Date(now.getTime() - NIGHT_HOUR * HOUR_MS).toDateString();
    await check(today);
    if (now.getHours() === NIGHT_HOUR && performance.now() >= MIN_UPTIME_MS && !isPlaying()) {
      proceed(today);
    }
  }

  const timer = setInterval(() => void tick(), TICK_MS);
  timer.unref();
  return () => {
    clearInterval(timer);
  };
}
