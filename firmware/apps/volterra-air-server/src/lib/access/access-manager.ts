import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AccessRequest } from '@volterra/types';
import { setupDir } from '../setup-dir.js';

/** File name the root helper reads, see firmware/systemd/volterra-access.service. */
const REQUEST_FILE = 'access-request';

/**
 * Creates the function that sets up an SSH account. It hands user name and password to a root
 * oneshot unit in a file with mode 0600, the unit deletes the file.
 *
 * @param {() => Promise<void>} runHelper - Starts the unit and waits for its result
 * @returns {(request: AccessRequest) => Promise<void>} - Rejects when the account was not set up
 */
export function createAccessManager(
  runHelper: () => Promise<void>,
): (request: AccessRequest) => Promise<void> {
  return async ({ userName, password }) => {
    const path = join(setupDir(), REQUEST_FILE);
    try {
      await rm(path, { force: true });
      await writeFile(path, `${userName}\n${password}\n`, { mode: 0o600, flag: 'wx' });
      await runHelper();
    } finally {
      // the helper deletes it too, this covers a unit that could not be started
      await rm(path, { force: true });
    }
  };
}
