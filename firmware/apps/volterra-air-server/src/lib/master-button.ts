/** Single master press is deferred by this window to tell it apart from a double press. */
const MASTER_DOUBLE_PRESS_MS = 300;
/** Hold time after which the matrices show progress, a release from here on does nothing. */
const HOLD_FEEDBACK_MS = 1000;
/** Hold time that counts as a long press. */
const LONG_PRESS_MS = 5000;
/** Time the switch must stay open before the button counts as released, filters bounce. */
const RELEASE_SETTLE_MS = 50;
const HOLD_PROGRESS_INTERVAL_MS = 100;

/** Receivers for the gestures on the main button. */
interface MasterButtonHandlers {
  onSingle: () => void;
  onDouble: () => void;
  /** Leaving it out turns long presses off, every press is then decided after the double window */
  hold?: {
    /** Share of the long press reached so far (0 to 1), null once the hold is over */
    onProgress: (share: number | null) => void;
    onLongPress: () => void;
  };
}

/**
 * Tells single, double and long presses of the main button apart.
 *
 * A press starts a window of MASTER_DOUBLE_PRESS_MS. A second press inside it is a double press.
 * When the window ends with the button released, it was a single press. When the button is still
 * held, the hold is timed: released before HOLD_FEEDBACK_MS it is a single press, held for
 * LONG_PRESS_MS a long press, released in between nothing. A press reported while the button
 * still counts as held is release bounce and is ignored.
 */
export class MasterButton {
  private readonly handlers: MasterButtonHandlers;
  private phase: 'idle' | 'window' | 'held' | 'done' = 'idle';
  // raw level of the switch and the level after RELEASE_SETTLE_MS
  private closed = false;
  private down = false;
  private pressedAt = 0;
  private windowTimer: ReturnType<typeof setTimeout> | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private holdTimer: ReturnType<typeof setInterval> | null = null;

  /**
   * Stores the gesture receivers.
   *
   * @param {MasterButtonHandlers} handlers - Called when a gesture is recognised
   */
  constructor(handlers: MasterButtonHandlers) {
    this.handlers = handlers;
  }

  /**
   * Takes a debounced press.
   *
   * @returns {void}
   */
  press(): void {
    if (this.phase === 'window') {
      this.clearWindow();
      this.finishPress();
      this.handlers.onDouble();
      return;
    }
    if (this.phase !== 'idle') {
      return;
    }
    this.phase = 'window';
    this.pressedAt = performance.now();
    this.windowTimer = setTimeout(() => {
      this.windowTimer = null;
      this.endWindow();
    }, MASTER_DOUBLE_PRESS_MS);
  }

  /**
   * Takes a raw edge of the switch. Only needed for long presses.
   *
   * @param {boolean} closed - True when the contact closed
   * @returns {void}
   */
  edge(closed: boolean): void {
    if (this.handlers.hold === undefined) {
      return;
    }
    this.closed = closed;
    if (this.settleTimer !== null) {
      clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
    if (closed) {
      this.down = true;
      return;
    }
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null;
      this.down = false;
      this.released();
    }, RELEASE_SETTLE_MS);
  }

  /**
   * Cancels all timers, a gesture in progress is dropped.
   *
   * @returns {void}
   */
  dispose(): void {
    this.clearWindow();
    this.clearHold();
    if (this.settleTimer !== null) {
      clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
    this.phase = 'idle';
  }

  /**
   * Decides a press when no second one came: single when released, otherwise the hold starts.
   *
   * @returns {void}
   */
  private endWindow(): void {
    if (this.handlers.hold === undefined || !this.closed) {
      this.finishPress();
      this.handlers.onSingle();
      return;
    }
    this.phase = 'held';
    this.holdTimer = setInterval(() => {
      this.tickHold();
    }, HOLD_PROGRESS_INTERVAL_MS);
  }

  /**
   * Reports the progress of a hold and ends it as a long press when it is long enough.
   *
   * @returns {void}
   */
  private tickHold(): void {
    const heldMs = performance.now() - this.pressedAt;
    if (!this.closed || heldMs < HOLD_FEEDBACK_MS) {
      return;
    }
    if (heldMs < LONG_PRESS_MS) {
      this.handlers.hold?.onProgress(heldMs / LONG_PRESS_MS);
      return;
    }
    this.clearHold();
    this.phase = 'done';
    this.handlers.hold?.onProgress(null);
    this.handlers.hold?.onLongPress();
  }

  /**
   * Handles a settled release: ends a hold and accepts the next press.
   *
   * @returns {void}
   */
  private released(): void {
    if (this.phase === 'done') {
      this.phase = 'idle';
      return;
    }
    if (this.phase !== 'held') {
      return;
    }
    const heldMs = performance.now() - RELEASE_SETTLE_MS - this.pressedAt;
    this.clearHold();
    this.phase = 'idle';
    if (heldMs < HOLD_FEEDBACK_MS) {
      this.handlers.onSingle();
    } else {
      this.handlers.hold?.onProgress(null);
    }
  }

  /**
   * Ends a decided press. While the button is still down, bounce is ignored until the release
   * has settled.
   *
   * @returns {void}
   */
  private finishPress(): void {
    this.phase = this.down ? 'done' : 'idle';
  }

  /**
   * Cancels the double press window.
   *
   * @returns {void}
   */
  private clearWindow(): void {
    if (this.windowTimer !== null) {
      clearTimeout(this.windowTimer);
      this.windowTimer = null;
    }
  }

  /**
   * Stops timing the hold.
   *
   * @returns {void}
   */
  private clearHold(): void {
    if (this.holdTimer !== null) {
      clearInterval(this.holdTimer);
      this.holdTimer = null;
    }
  }
}
