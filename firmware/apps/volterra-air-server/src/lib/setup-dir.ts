import { tmpdir } from 'node:os';
import { isAbsolute } from 'node:path';

/**
 * Returns the directory for files that carry a secret from the setup form to another process.
 * The image sets `VOLTERRA_SETUP_DIR` to a tmpfs directory only the service user can enter.
 *
 * @returns {string} - Absolute directory path
 * @throws {Error} If `VOLTERRA_SETUP_DIR` is relative
 */
export function setupDir(): string {
  const dir = process.env.VOLTERRA_SETUP_DIR?.trim() ?? '';
  if (dir === '') {
    return tmpdir();
  }
  if (!isAbsolute(dir)) {
    throw new Error(`VOLTERRA_SETUP_DIR must be an absolute path, got "${dir}"`);
  }
  return dir;
}
