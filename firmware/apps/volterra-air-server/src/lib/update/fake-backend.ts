import { setTimeout as sleep } from 'node:timers/promises';
import type { Release } from './releases.js';
import type { UpdateBackend } from './update-backend.js';

const CHECK_MS = 800;
const STEP_MS = 60;
const FAKE_RELEASE: Release = {
  version: '99.0.0',
  size: 417_000_000,
  notesUrl: 'https://github.com/bernhardkelm/Volterra-Air/releases',
  bundleUrl: '',
};

/**
 * Counts from 0 to 100 percent.
 *
 * @param {(percent: number) => void} onProgress - Called with whole percents
 * @returns {Promise<void>} - Resolves at 100 percent
 */
async function countUp(onProgress: (percent: number) => void): Promise<void> {
  for (let percent = 0; percent <= 100; percent++) {
    onProgress(percent);
    await sleep(STEP_MS);
  }
}

/** Pretends to update, for working on the web UI without a Pi. The restart does nothing. */
export class FakeUpdateBackend implements UpdateBackend {
  /**
   * Finds the same newer release every time.
   *
   * @returns {Promise<Release>} - Made-up release
   */
  async check(): Promise<Release> {
    await sleep(CHECK_MS);
    return FAKE_RELEASE;
  }

  /**
   * Can always install.
   *
   * @returns {Promise<boolean>} - True
   */
  canInstall(): Promise<boolean> {
    return Promise.resolve(true);
  }

  /**
   * Pretends to download.
   *
   * @param {Release} _release - Not used
   * @param {(percent: number) => void} onProgress - Called with whole percents
   * @returns {Promise<void>} - Resolves at 100 percent
   */
  download(_release: Release, onProgress: (percent: number) => void): Promise<void> {
    return countUp(onProgress);
  }

  /**
   * Pretends to install.
   *
   * @param {(percent: number) => void} onProgress - Called with whole percents
   * @returns {Promise<void>} - Resolves at 100 percent
   */
  install(onProgress: (percent: number) => void): Promise<void> {
    return countUp(onProgress);
  }

  /**
   * Has nothing to delete.
   *
   * @returns {Promise<void>} - Resolves right away
   */
  cleanUp(): Promise<void> {
    return Promise.resolve();
  }

  /**
   * Is always connected.
   *
   * @returns {Promise<boolean>} - True
   */
  isNetworkConnected(): Promise<boolean> {
    return Promise.resolve(true);
  }

  /**
   * Does nothing, the web UI then shows its waiting state.
   *
   * @returns {Promise<void>} - Resolves right away
   */
  restart(): Promise<void> {
    return Promise.resolve();
  }
}
