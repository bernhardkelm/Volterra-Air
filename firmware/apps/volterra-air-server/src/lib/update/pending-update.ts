import { existsSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { writeFileAtomic } from '../atomic-file.js';
import { UPDATE_PENDING_PATH } from '../data-paths.js';

/** Things that worked before the restart, the health check expects them in the new version. */
export interface UpdateRequirements {
  matrix: boolean;
  network: boolean;
}

/** Installed update that is not confirmed yet. */
export interface PendingUpdate {
  version: string;
  /** Set once the device restarts into the new version, null while that is still to come */
  requirements: UpdateRequirements | null;
}

/**
 * Reads the installed but unconfirmed update.
 *
 * @returns {PendingUpdate | null} - Null when there is none
 */
export function readPendingUpdate(): PendingUpdate | null {
  let lines: string[];
  try {
    lines = readFileSync(UPDATE_PENDING_PATH, 'utf-8').split('\n');
  } catch {
    return null;
  }
  const version = lines.find((line) => line.startsWith('version='))?.slice('version='.length);
  if (version === undefined || version === '') {
    return null;
  }
  return {
    version,
    requirements: lines.includes('restarted=yes')
      ? { matrix: lines.includes('matrix=yes'), network: lines.includes('network=yes') }
      : null,
  };
}

/**
 * Stores the update as `key=value` lines, firmware/systemd/volterra-update-check reads them too.
 *
 * @param {PendingUpdate} update - Update to store
 * @returns {Promise<void>} - Resolves once the file is on disk
 */
export async function writePendingUpdate(update: PendingUpdate): Promise<void> {
  const { version, requirements } = update;
  const lines = [`version=${version}`];
  if (requirements !== null) {
    lines.push(
      'restarted=yes',
      `matrix=${requirements.matrix ? 'yes' : 'no'}`,
      `network=${requirements.network ? 'yes' : 'no'}`,
    );
  }
  await writeFileAtomic(UPDATE_PENDING_PATH, `${lines.join('\n')}\n`);
}

/**
 * Returns whether an update still waits for its confirmation, the health check removes the file.
 *
 * @returns {boolean} - True while the file exists
 */
export function hasPendingUpdate(): boolean {
  return existsSync(UPDATE_PENDING_PATH);
}

/**
 * Forgets the pending update.
 *
 * @returns {Promise<void>} - Resolves once the file is gone
 */
export async function removePendingUpdate(): Promise<void> {
  await rm(UPDATE_PENDING_PATH, { force: true });
}
