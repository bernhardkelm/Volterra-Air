import type { UpdateStatus } from '@volterra/types';
import { IMAGE_VERSION } from '../image-version.js';
import { FakeUpdateBackend } from './fake-backend.js';
import { ImageUpdateBackend } from './update-backend.js';
import { Updater } from './updater.js';
import { isVersion } from './version.js';

const FAKE_VERSION = '0.0.1';

/** Status of a server that can not update itself. */
export const UPDATES_OFF: UpdateStatus = {
  supported: false,
  currentVersion: null,
  phase: 'idle',
  progress: null,
  available: null,
  upToDate: false,
  targetVersion: null,
  failedVersion: null,
  error: null,
};

/**
 * Creates the updater for the `VOLTERRA_UPDATES` environment variable: the address of GitHub's
 * release list on the system image, `fake` for development, off when it is empty.
 *
 * @param {() => boolean} hasMatrix - Returns whether at least one matrix answers
 * @param {() => boolean} wantsTestVersions - Returns whether test versions are offered too
 * @returns {Updater | null} - Null when updates are off
 */
export function createUpdater(
  hasMatrix: () => boolean,
  wantsTestVersions: () => boolean,
): Updater | null {
  const source = process.env.VOLTERRA_UPDATES?.trim() ?? '';
  if (source === '') {
    return null;
  }
  if (source === 'fake') {
    return new Updater({
      backend: new FakeUpdateBackend(),
      currentVersion: FAKE_VERSION,
      hasMatrix,
      wantsTestVersions,
    });
  }
  if (IMAGE_VERSION === null || !isVersion(IMAGE_VERSION)) {
    console.warn('VOLTERRA_UPDATES is set, but the server does not run from a system image');
    return null;
  }
  return new Updater({
    backend: new ImageUpdateBackend(source),
    currentVersion: IMAGE_VERSION,
    hasMatrix,
    wantsTestVersions,
  });
}
