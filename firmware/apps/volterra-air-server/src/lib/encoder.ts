import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import type { EncoderPinDef } from './config.js';

const PUSH_DEBOUNCE_MS = 200;
// Restart backoff: 1 s doubling up to 30 s; reset once gpiomon has run for STABLE_RUN_MS
const RESTART_BACKOFF_MIN_MS = 1000;
const RESTART_BACKOFF_MAX_MS = 30_000;
const STABLE_RUN_MS = 60_000;
const STOP_TIMEOUT_MS = 500;
const DEBUG = process.env.DEBUG_OUTPUT === '1' || process.env.DEBUG_OUTPUT === 'true';

interface PinState {
  value: 0 | 1;
}

interface SwitchState {
  lastPushMs: number;
}

/**
 * Reads all four rotary encoders (main + 3 zones) via a single gpiomon process.
 * Emits 'rotate' { encoderIndex, delta: 1 | -1 } on each detent and
 * 'push' { encoderIndex } on button press (falling edge, debounced).
 * Emits 'switch' { encoderIndex, pressed } on every raw edge of a button, not debounced.
 * Restarts gpiomon on unexpected exit with exponential backoff (1 s → 30 s) and never gives up;
 * 'error' is only emitted for fatal conditions (gpiomon not installed).
 */
export class EncoderHandler extends EventEmitter {
  private readonly encoderDefs: EncoderPinDef[];
  private proc: ChildProcess | null = null;
  private lineBuffer = '';
  private stopping = false;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private stableTimer: ReturnType<typeof setTimeout> | null = null;
  private restartDelayMs = RESTART_BACKOFF_MIN_MS;
  // pin offset → current logical level (1 = high, 0 = low)
  private readonly pinStates = new Map<number, PinState>();
  private readonly switchStates = new Map<number, SwitchState>();

  /**
   * Initialises pin state (idle HIGH, encoders use pull-up) and registers a synchronous
   * process 'exit' handler that kills gpiomon so the GPIO lines are released.
   *
   * @param {EncoderPinDef[]} encoderDefs - Pin assignment of every encoder
   */
  constructor(encoderDefs: EncoderPinDef[]) {
    super();
    this.encoderDefs = encoderDefs;
    for (const enc of this.encoderDefs) {
      this.pinStates.set(enc.clk, { value: 1 });
      this.pinStates.set(enc.dt, { value: 1 });
      this.pinStates.set(enc.sw, { value: 1 });
      this.switchStates.set(enc.encoderIndex, { lastPushMs: -PUSH_DEBOUNCE_MS });
    }
    // Runs on every exit path including process.exit(), only SIGKILL bypasses it
    process.on('exit', () => {
      this.proc?.kill('SIGKILL');
    });
  }

  /**
   * Returns whether the gpiomon child process is currently alive.
   *
   * @returns {boolean} - Whether gpiomon is running
   */
  isRunning(): boolean {
    return this.proc !== null;
  }

  /**
   * Spawns the gpiomon process monitoring all 12 encoder pins with pull-up bias.
   * No-op if gpiomon is already running.
   *
   * @returns {void}
   */
  start(): void {
    this.stopping = false;
    this.clearRestartTimer();
    if (this.proc) {
      return;
    }
    this.restartDelayMs = RESTART_BACKOFF_MIN_MS;
    this.spawnGpiomon();
  }

  /**
   * Prevents further restarts and kills the gpiomon process. Resolves when the process
   * exits or after a 500 ms safety timeout (then SIGKILL), whichever comes first.
   *
   * @returns {Promise<void>}
   */
  stop(): Promise<void> {
    this.stopping = true;
    this.clearRestartTimer();
    this.clearStableTimer();
    const proc = this.proc;
    this.proc = null;
    this.lineBuffer = '';
    if (!proc) {
      return Promise.resolve();
    }
    if (proc.exitCode !== null || proc.signalCode !== null) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        proc.kill('SIGKILL');
        resolve();
      }, STOP_TIMEOUT_MS);
      proc.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      proc.kill();
    });
  }

  /**
   * Spawns one gpiomon process and wires up its output and lifecycle handlers.
   * Handlers ignore events from a process that has since been replaced or stopped.
   *
   * @returns {void}
   */
  private spawnGpiomon(): void {
    const allPins = this.encoderDefs.flatMap((e) => [String(e.clk), String(e.dt), String(e.sw)]);

    let proc: ChildProcess;
    try {
      proc = spawn('gpiomon', [
        '--chip',
        'gpiochip0',
        '--bias',
        'pull-up',
        '--format',
        '%o %e',
        ...allPins,
      ]);
    } catch (err) {
      console.warn('EncoderHandler: failed to spawn gpiomon:', (err as Error).message);
      this.scheduleRestart();
      return;
    }

    this.proc = proc;
    this.lineBuffer = '';
    this.clearStableTimer();
    this.stableTimer = setTimeout(() => {
      this.stableTimer = null;
      this.restartDelayMs = RESTART_BACKOFF_MIN_MS;
    }, STABLE_RUN_MS);

    proc.stdout?.setEncoding('utf-8');
    proc.stdout?.on('data', (chunk: string) => {
      if (this.proc !== proc) {
        return;
      }
      this.lineBuffer += chunk;
      const lines = this.lineBuffer.split('\n');
      this.lineBuffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) {
          if (DEBUG) {
            console.log('[encoder] raw:', trimmed);
          }
          this.handleLine(trimmed);
        }
      }
    });

    proc.stderr?.on('data', (chunk: string | Buffer) => {
      console.warn('gpiomon stderr:', chunk.toString().trim());
    });

    // 'error' and 'exit' can both fire for one process, handle its end only once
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
      this.lineBuffer = '';
      this.clearStableTimer();
      this.releaseSwitches();
      return !this.stopping;
    };

    proc.on('error', (err) => {
      if (!onEnded()) {
        return;
      }
      const errno = (err as NodeJS.ErrnoException).code;
      if (errno === 'ENOENT') {
        // No restart, gpiomon is not installed on this machine
        console.warn('EncoderHandler: gpiomon not found, running without GPIO (dev mode)');
        this.emit('error', new Error('gpiomon not found (is gpiod installed?)'));
        return;
      }
      console.warn('EncoderHandler: gpiomon error:', err.message);
      this.scheduleRestart();
    });

    proc.on('exit', (code, signal) => {
      if (!onEnded()) {
        return;
      }
      console.warn(`EncoderHandler: gpiomon exited unexpectedly (code ${code}, signal ${signal})`);
      this.scheduleRestart();
    });
  }

  /**
   * Parses one '%o %e' line from gpiomon stdout, updates pin state,
   * and dispatches to the CLK or SW handler.
   *
   * @param {string} line - Trimmed output line from gpiomon, e.g. "23 2"
   * @returns {void}
   */
  private handleLine(line: string): void {
    const parts = line.split(/\s+/);
    if (parts.length < 2) {
      return;
    }
    const offset = parseInt(parts[0] ?? '', 10);
    const event = parseInt(parts[1] ?? '', 10) as 1 | 2;
    if (isNaN(offset) || (event !== 1 && event !== 2)) {
      return;
    }

    const newLevel: 0 | 1 = event === 1 ? 1 : 0;
    const pinState = this.pinStates.get(offset);
    if (pinState) {
      pinState.value = newLevel;
    }

    const enc = this.encoderDefs.find(
      (e) => e.clk === offset || e.dt === offset || e.sw === offset,
    );
    if (!enc) {
      if (DEBUG) {
        console.log(`[encoder] unknown pin offset=${offset}`);
      }
      return;
    }

    if (DEBUG) {
      const pinRole = offset === enc.clk ? 'CLK' : offset === enc.dt ? 'DT' : 'SW';
      console.log(
        `[encoder] enc=${enc.encoderIndex} pin=${offset}(${pinRole}) edge=${event === 1 ? 'rising' : 'falling'} level=${newLevel}`,
      );
    }

    if (offset === enc.clk) {
      this.handleClkEdge(enc, event);
    } else if (offset === enc.sw) {
      this.handleSwEdge(enc, event);
    }
    // DT edges only update pinState, read by the next CLK edge
  }

  /**
   * Determines rotation direction from the CLK/DT phase relationship and emits 'rotate'.
   * Uses both rising and falling CLK edges for double-resolution quadrature decoding.
   *
   * @param {EncoderPinDef} enc - Encoder definition for the CLK pin that changed
   * @param {1 | 2} event - Edge type: 1 = rising, 2 = falling
   * @returns {void}
   */
  // @TODO: replace CLK-edge decoding with a full quadrature state machine, CLK bounce can produce spurious steps
  private handleClkEdge(enc: EncoderPinDef, event: 1 | 2): void {
    const dtState = this.pinStates.get(enc.dt)?.value ?? 1;
    let delta: 1 | -1;

    if (event === 1) {
      // CLK rising: DT low → CW (+1), DT high → CCW (-1)
      delta = dtState === 0 ? 1 : -1;
    } else {
      // CLK falling: DT high → CW (+1), DT low → CCW (-1)
      delta = dtState === 1 ? 1 : -1;
    }

    if (DEBUG) {
      console.log(
        `[encoder] rotate enc=${enc.encoderIndex} delta=${delta > 0 ? '+1' : '-1'} (clk=${event === 1 ? 'rising' : 'falling'} dt=${dtState})`,
      );
    }
    this.emit('rotate', { encoderIndex: enc.encoderIndex, delta });
  }

  /**
   * Emits 'push' on the falling edge of the switch pin. Ignores events within
   * PUSH_DEBOUNCE_MS of the last push to suppress contact bounce.
   *
   * @param {EncoderPinDef} enc - Encoder definition for the SW pin that changed
   * @param {1 | 2} event - Edge type: 1 = rising, 2 = falling
   * @returns {void}
   */
  // @TODO: verify release bounce on hardware, long presses can emit a second push after PUSH_DEBOUNCE_MS
  private handleSwEdge(enc: EncoderPinDef, event: 1 | 2): void {
    this.emit('switch', { encoderIndex: enc.encoderIndex, pressed: event === 2 });
    if (event !== 2) {
      return;
    }
    const sw = this.switchStates.get(enc.encoderIndex);
    if (!sw) {
      return;
    }
    // monotonic, a clock set back by NTP must not block presses
    const now = performance.now();
    if (now - sw.lastPushMs < PUSH_DEBOUNCE_MS) {
      return;
    }
    sw.lastPushMs = now;
    if (DEBUG) {
      console.log(`[encoder] push enc=${enc.encoderIndex}`);
    }
    this.emit('push', { encoderIndex: enc.encoderIndex });
  }

  /**
   * Reports every held button as released, its release edge is lost once gpiomon is gone.
   *
   * @returns {void}
   */
  private releaseSwitches(): void {
    for (const { encoderIndex, sw } of this.encoderDefs) {
      const pin = this.pinStates.get(sw);
      if (pin?.value === 0) {
        pin.value = 1;
        this.emit('switch', { encoderIndex, pressed: false });
      }
    }
  }

  /**
   * Schedules a gpiomon restart with exponential backoff (doubling up to
   * RESTART_BACKOFF_MAX_MS). Only one restart is ever pending; never gives up.
   *
   * @returns {void}
   */
  private scheduleRestart(): void {
    if (this.stopping || this.restartTimer !== null) {
      return;
    }
    const delay = this.restartDelayMs;
    this.restartDelayMs = Math.min(this.restartDelayMs * 2, RESTART_BACKOFF_MAX_MS);
    console.warn(`EncoderHandler: restarting gpiomon in ${delay / 1000} s`);
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (this.stopping || this.proc) {
        return;
      }
      this.spawnGpiomon();
    }, delay);
  }

  /**
   * Cancels a pending gpiomon restart, if any.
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
}
