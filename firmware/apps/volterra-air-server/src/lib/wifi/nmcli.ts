import { execFile as execFileCb } from 'node:child_process';
import { promisify } from 'node:util';

const execFile = promisify(execFileCb);

/** nmcli exit status when its own wait timeout expired. */
export const EXIT_TIMEOUT = 3;
/** nmcli exit status when a connection, device or access point does not exist. */
export const EXIT_NOT_FOUND = 10;

const DEFAULT_WAIT_S = 20;
// nmcli ends by itself after --wait, the kill only covers a hung D-Bus call
const KILL_MARGIN_MS = 5000;

/** Failed nmcli call. The message is nmcli's own text, arguments are left out of it. */
export class NmcliError extends Error {
  /** Exit status, null when nmcli did not run or was killed */
  readonly exitCode: number | null;

  /**
   * Creates the error for one failed call.
   *
   * @param {string} message - nmcli's error output
   * @param {number | null} exitCode - Exit status, null when there is none
   */
  constructor(message: string, exitCode: number | null) {
    super(message);
    this.name = 'NmcliError';
    this.exitCode = exitCode;
  }
}

/** Options of one nmcli call. */
interface NmcliOptions {
  /** Seconds NetworkManager gets to finish, nmcli gives up afterwards */
  waitSeconds?: number;
  /** Kills nmcli and rejects with the abort reason */
  signal?: AbortSignal;
}

/**
 * Runs nmcli without a shell. Output is untranslated, so error texts can be compared.
 *
 * @param {string[]} args - Arguments after the global options, must not contain secrets because
 *   the process list shows them
 * @param {NmcliOptions} options - Wait time and abort signal
 * @returns {Promise<string>} - Standard output
 */
export async function nmcli(args: string[], options: NmcliOptions = {}): Promise<string> {
  const { waitSeconds = DEFAULT_WAIT_S, signal } = options;
  signal?.throwIfAborted();
  try {
    const { stdout } = await execFile('nmcli', ['--wait', String(waitSeconds), ...args], {
      env: { ...process.env, LC_ALL: 'C.UTF-8' },
      timeout: waitSeconds * 1000 + KILL_MARGIN_MS,
      ...(signal === undefined ? {} : { signal }),
    });
    return stdout;
  } catch (err: unknown) {
    signal?.throwIfAborted();
    const { stderr, code } = err as { stderr?: unknown; code?: unknown };
    // execFile's own message repeats the command line
    const text = typeof stderr === 'string' ? stderr.trim() : '';
    const fallback = typeof code === 'string' ? `nmcli did not run (${code})` : 'nmcli failed';
    throw new NmcliError(text === '' ? fallback : text, typeof code === 'number' ? code : null);
  }
}
