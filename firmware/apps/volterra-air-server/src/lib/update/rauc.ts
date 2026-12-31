import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const PROGRESS_LINE = /^\s*(\d{1,3})% /;
const ERROR_LINE = /^(?:LastError|Error|error): (.+)$/;
const FAILURE_TEXT = 'The update could not be installed';

/**
 * Installs an update file into the slot that is not running. RAUC checks signature, device type
 * and version itself, its D-Bus service does the work and keeps going without this process.
 *
 * @param {string} path - Absolute path of the update file
 * @param {(percent: number) => void} onProgress - Called with the progress RAUC reports
 * @returns {Promise<void>} - Rejects with RAUC's reason when the file was refused or not written
 */
export async function installBundle(
  path: string,
  onProgress: (percent: number) => void,
): Promise<void> {
  const child = spawn('rauc', ['install', path], {
    env: { ...process.env, LC_ALL: 'C.UTF-8' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let reason: string | null = null;
  const readLine = (line: string): void => {
    const progress = PROGRESS_LINE.exec(line)?.[1];
    if (progress !== undefined) {
      onProgress(Number(progress));
      return;
    }
    reason = ERROR_LINE.exec(line)?.[1] ?? reason;
  };
  createInterface({ input: child.stdout }).on('line', readLine);
  createInterface({ input: child.stderr }).on('line', readLine);

  const code = await new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  if (code !== 0) {
    throw new Error(reason === null ? FAILURE_TEXT : `${FAILURE_TEXT}: ${String(reason)}`);
  }
}
