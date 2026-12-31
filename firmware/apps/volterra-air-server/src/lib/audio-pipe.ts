import { spawn, execFile } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { stat, mkdir } from 'node:fs/promises';
import { promisify } from 'node:util';
import { dirname } from 'node:path';
import { EventEmitter } from 'node:events';

const execFileAsync = promisify(execFile);

const FIFO_PATH = process.env.AUDIO_PIPE_PATH ?? '/home/volterra/music/turntable.pipe';
const ALSA_DEVICE = process.env.ALSA_CAPTURE_DEVICE ?? 'hw:sndrpihifiberry,0';
// Restart backoff: 1 s doubling up to 30 s; reset once arecord has run for STABLE_RUN_MS
const RESTART_BACKOFF_MIN_MS = 1000;
const RESTART_BACKOFF_MAX_MS = 30_000;
const STABLE_RUN_MS = 30_000;
// stop(): SIGTERM, then SIGKILL after KILL_AFTER_MS, then give up waiting after STOP_TIMEOUT_MS
const KILL_AFTER_MS = 500;
const STOP_TIMEOUT_MS = 1500;
// Exit code of the spawn script when FIFO_PATH is not a named pipe right before the redirect
const NOT_A_FIFO_EXIT_CODE = 3;

/**
 * Manages an arecord process that captures from the HiFiBerry ADC and writes to a named
 * FIFO pipe. OwnTone reads from the FIFO via its pipe_autostart mechanism.
 * The FIFO is checked before every spawn: a missing one is recreated, and a path that exists
 * but is not a FIFO blocks the start, so the shell redirect can never fill the SD card with a
 * regular file. Failed FIFO checks and unexpected arecord exits are retried with exponential
 * backoff (1 s → 30 s), never giving up while started. 'error' is emitted for information
 * only (and only when a listener is registered, so it can never crash the process).
 */
export class AudioPipeManager extends EventEmitter {
  private proc: ChildProcess | null = null;
  private stopped = true;
  // Incremented on every start()/stop() so a start() still awaiting the FIFO can detect it is stale
  private generation = 0;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private stableTimer: ReturnType<typeof setTimeout> | null = null;
  private restartDelayMs = RESTART_BACKOFF_MIN_MS;
  // Message of the last FIFO check failure, so a persisting failure is reported only once
  private lastFifoError: string | null = null;

  /**
   * Registers a synchronous process 'exit' handler that kills arecord before Node exits.
   */
  constructor() {
    super();
    process.on('exit', () => {
      this.proc?.kill('SIGKILL');
    });
  }

  /**
   * Ensures the FIFO exists and starts the arecord capture process; a failed FIFO check is
   * retried with backoff until stop(). No-op if already running. Resets the restart backoff
   * on each explicit start.
   *
   * @returns {Promise<void>} - Resolves after the first attempt, never rejects
   */
  async start(): Promise<void> {
    if (!this.stopped) {
      return;
    }
    this.stopped = false;
    this.generation++;
    this.clearRestartTimer();
    this.restartDelayMs = RESTART_BACKOFF_MIN_MS;
    this.lastFifoError = null;
    await this.launch();
  }

  /**
   * Stops the arecord process and suppresses automatic restarts. Sends SIGTERM, escalates to
   * SIGKILL after 500 ms, and resolves once the process has exited (or after a final safety
   * timeout).
   *
   * @returns {Promise<void>}
   */
  stop(): Promise<void> {
    this.stopped = true;
    this.generation++;
    this.clearRestartTimer();
    this.clearStableTimer();
    const proc = this.proc;
    this.proc = null;
    if (!proc) {
      return Promise.resolve();
    }
    if (proc.exitCode !== null || proc.signalCode !== null) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      // SIGTERM may be ignored or arecord blocked on the FIFO, so escalate before process.exit()
      const killTimer = setTimeout(() => {
        proc.kill('SIGKILL');
      }, KILL_AFTER_MS);
      const safetyTimer = setTimeout(() => {
        console.warn('AudioPipeManager: arecord did not exit after SIGKILL');
        finish();
      }, STOP_TIMEOUT_MS);
      const finish = (): void => {
        clearTimeout(killTimer);
        clearTimeout(safetyTimer);
        resolve();
      };
      proc.once('exit', finish);
      proc.kill('SIGTERM');
    });
  }

  /**
   * Returns whether the arecord process is currently active.
   *
   * @returns {boolean} - Whether audio capture is running
   */
  isRunning(): boolean {
    return this.proc !== null && !this.stopped;
  }

  /**
   * Checks the FIFO, then spawns arecord. On a failed check, reports it (once per distinct
   * error) and schedules a retry with backoff. Never rejects.
   *
   * @returns {Promise<void>}
   */
  private async launch(): Promise<void> {
    const generation = this.generation;
    try {
      await this.ensureFifo();
    } catch (err) {
      // stop() (or stop() + start()) may have run while the FIFO was being checked
      if (this.stopped || generation !== this.generation) {
        return;
      }
      const message = (err as Error).message;
      if (message !== this.lastFifoError) {
        this.lastFifoError = message;
        console.error('AudioPipeManager: FIFO setup failed:', message);
        this.emitError(err as Error);
      }
      this.scheduleRestart();
      return;
    }
    if (this.stopped || generation !== this.generation) {
      return;
    }
    this.lastFifoError = null;
    this.spawnProcess();
  }

  /**
   * Creates the named FIFO at FIFO_PATH if it does not already exist.
   * Throws if the path exists but is not a FIFO.
   *
   * @returns {Promise<void>}
   */
  private async ensureFifo(): Promise<void> {
    try {
      const s = await stat(FIFO_PATH);
      if (!s.isFIFO()) {
        throw new Error(`${FIFO_PATH} exists but is not a named pipe, remove it to start capture`);
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
      await mkdir(dirname(FIFO_PATH), { recursive: true });
      await execFileAsync('mkfifo', [FIFO_PATH]);
      console.log(`AudioPipeManager: created FIFO at ${FIFO_PATH}`);
    }
  }

  /**
   * Spawns arecord to capture from ALSA_DEVICE in raw S16_LE format and redirect to FIFO_PATH.
   * The shell is used so '>' redirection works; 'exec' replaces sh so SIGTERM hits
   * arecord directly rather than the shell wrapper. The redirect blocks until OwnTone opens
   * the read end (pipe_autostart). The script exits with NOT_A_FIFO_EXIT_CODE instead of
   * redirecting if FIFO_PATH vanished since ensureFifo(). No-op if stopped or already running.
   * Only called via launch(), which checks the FIFO first.
   *
   * @returns {void}
   */
  private spawnProcess(): void {
    if (this.stopped || this.proc) {
      return;
    }
    let proc: ChildProcess;
    try {
      // Device and path go in as positional parameters, never interpolated into the script
      proc = spawn('sh', [
        '-c',
        `[ -p "$2" ] || exit ${NOT_A_FIFO_EXIT_CODE}; exec arecord -D "$1" -f S16_LE -r 44100 -c 2 -t raw > "$2"`,
        'sh',
        ALSA_DEVICE,
        FIFO_PATH,
      ]);
    } catch (err) {
      console.warn('AudioPipeManager: failed to spawn arecord:', (err as Error).message);
      this.scheduleRestart();
      return;
    }

    this.proc = proc;
    this.clearStableTimer();
    this.stableTimer = setTimeout(() => {
      this.stableTimer = null;
      this.restartDelayMs = RESTART_BACKOFF_MIN_MS;
    }, STABLE_RUN_MS);

    proc.stderr?.on('data', (chunk: Buffer) => {
      console.warn('arecord:', chunk.toString().trim());
    });

    // 'error' and 'exit' can both fire for one process, handle its end only once; true = restart
    let ended = false;
    const onEnded = (): boolean => {
      if (ended) {
        return false;
      }
      ended = true;
      if (this.proc !== proc) {
        return false;
      }
      this.proc = null;
      this.clearStableTimer();
      return !this.stopped;
    };

    proc.on('error', (err) => {
      if (!onEnded()) {
        return;
      }
      console.warn('AudioPipeManager error:', err.message);
      this.emitError(err);
      this.scheduleRestart();
    });

    proc.on('exit', (code, signal) => {
      if (!onEnded()) {
        return;
      }
      const reason =
        code === 127
          ? ' (arecord not found?)'
          : code === NOT_A_FIFO_EXIT_CODE
            ? ` (${FIFO_PATH} is not a named pipe)`
            : '';
      console.warn(
        `AudioPipeManager: arecord exited unexpectedly (code ${code}, signal ${signal})${reason}`,
      );
      this.scheduleRestart();
    });
  }

  /**
   * Schedules a FIFO check and arecord restart with exponential backoff (doubling up to
   * RESTART_BACKOFF_MAX_MS). Only one restart is ever pending; never gives up.
   *
   * @returns {void}
   */
  private scheduleRestart(): void {
    if (this.stopped || this.restartTimer !== null) {
      return;
    }
    const delay = this.restartDelayMs;
    this.restartDelayMs = Math.min(this.restartDelayMs * 2, RESTART_BACKOFF_MAX_MS);
    console.warn(`AudioPipeManager: restarting arecord in ${delay / 1000} s`);
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      void this.launch();
    }, delay);
  }

  /**
   * Cancels a pending arecord restart, if any.
   *
   * @returns {void}
   */
  private clearRestartTimer(): void {
    if (this.restartTimer !== null) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  /**
   * Cancels the stable-run timer that resets the restart backoff, if any.
   *
   * @returns {void}
   */
  private clearStableTimer(): void {
    if (this.stableTimer !== null) {
      clearTimeout(this.stableTimer);
      this.stableTimer = null;
    }
  }

  /**
   * Emits 'error' for information, only when a listener exists (an unhandled 'error' would crash).
   *
   * @param {Error} err - The error to forward
   * @returns {void}
   */
  private emitError(err: Error): void {
    if (this.listenerCount('error') > 0) {
      this.emit('error', err);
    }
  }
}
