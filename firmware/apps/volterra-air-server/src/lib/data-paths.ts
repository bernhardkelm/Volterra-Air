import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// resolved relative to this module (src/lib or dist/lib), independent of cwd
const CONFIG_DIR = new URL('../../../../config/', import.meta.url);
const DEFAULT_DATA_DIR = new URL('../../../../data/', import.meta.url);

/**
 * Reads the data directory override from the `VOLTERRA_DATA_DIR` environment variable.
 * @returns {string | null} - Absolute directory path, or null when the variable is unset or empty
 * @throws {Error} If the path is relative
 */
function readDataDirOverride(): string | null {
  const dir = process.env.VOLTERRA_DATA_DIR?.trim() ?? '';
  if (dir === '') {
    return null;
  }
  if (!isAbsolute(dir)) {
    throw new Error(`VOLTERRA_DATA_DIR must be an absolute path, got "${dir}"`);
  }
  return dir;
}

// evaluated at import time, env.ts must be imported before any module that imports this one
const DATA_DIR = readDataDirOverride() ?? fileURLToPath(DEFAULT_DATA_DIR);

/** Tracked files in `firmware/config/`, edited by hand. */
export const HARDWARE_CONFIG_PATH = fileURLToPath(new URL('hardware.json', CONFIG_DIR));
export const WIFI_COUNTRIES_PATH = fileURLToPath(new URL('wifi-countries.txt', CONFIG_DIR));

/** Runtime data in `VOLTERRA_DATA_DIR` or the gitignored `firmware/data/`, created on demand. */
export const STATE_PATH = join(DATA_DIR, 'state.json');
export const CUSTOM_ANIMATIONS_PATH = join(DATA_DIR, 'custom-animations.json');
/** Read by volterra-wifi-country.service, only written when the Wi-Fi setup is enabled. */
export const WIFI_COUNTRY_PATH = join(DATA_DIR, 'wifi-country');
/** Read and removed by volterra-update-check.service, only written when updates are on. */
export const UPDATE_PENDING_PATH = join(DATA_DIR, 'update-pending');
/** Downloaded update file, only there during an installation. */
export const UPDATE_BUNDLE_PATH = join(DATA_DIR, 'update', 'update.raucb');
