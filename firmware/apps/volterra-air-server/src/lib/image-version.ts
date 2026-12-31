import { readFileSync } from 'node:fs';

const VERSION_PATH = '/usr/share/volterra/version';

/**
 * Reads the version of the system image the server runs from.
 *
 * @returns {string | null} - Version, null outside the image
 */
function readImageVersion(): string | null {
  try {
    const version = readFileSync(VERSION_PATH, 'utf-8').trim();
    return version === '' ? null : version;
  } catch {
    return null;
  }
}

/** Version of the system image, it only changes with a restart into another slot. */
export const IMAGE_VERSION = readImageVersion();
