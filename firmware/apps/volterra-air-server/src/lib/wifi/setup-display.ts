import type { MatrixDriver } from '../matrix.js';
import {
  busyCanvas,
  codeCanvas,
  codeStepCount,
  progressCanvas,
  resultCanvas,
  splitCanvas,
} from './setup-frames.js';
import type { Canvas } from './setup-frames.js';

/** Time per column of the scrolling code, slow enough to read a digit off. */
const CODE_STEP_MS = 110;
const BUSY_STEP_MS = 60;

/** What the setup shows on the matrices. */
export interface SetupDisplay {
  /** Scrolls the hotspot code, repeating */
  showCode: (code: string) => void;
  showBusy: () => void;
  showResult: (ok: boolean) => void;
  /** Returns the matrices to the zones */
  clear: () => void;
}

/** Shows the setup on the matrices, and the progress of a long press on top of anything. */
export class MatrixSetupDisplay implements SetupDisplay {
  private readonly matrix: Pick<MatrixDriver, 'setOverlay' | 'clearOverlay'>;
  private timer: ReturnType<typeof setInterval> | null = null;
  private current: Canvas | null = null;
  private holding = false;

  /**
   * Stores the matrix driver.
   *
   * @param {Pick<MatrixDriver, 'setOverlay' | 'clearOverlay'>} matrix - Driver to draw on
   */
  constructor(matrix: Pick<MatrixDriver, 'setOverlay' | 'clearOverlay'>) {
    this.matrix = matrix;
  }

  /**
   * Scrolls the hotspot code until something else is shown.
   *
   * @param {string} code - Digits to show
   * @returns {void}
   */
  showCode(code: string): void {
    const steps = codeStepCount(code);
    this.animate(CODE_STEP_MS, (step) => codeCanvas(code, step % steps));
  }

  /**
   * Shows a running dot until something else is shown.
   *
   * @returns {void}
   */
  showBusy(): void {
    this.animate(BUSY_STEP_MS, busyCanvas);
  }

  /**
   * Shows a check mark or a cross until something else is shown.
   *
   * @param {boolean} ok - True for the check mark
   * @returns {void}
   */
  showResult(ok: boolean): void {
    this.stopTimer();
    this.show(resultCanvas(ok));
  }

  /**
   * Returns the matrices to the zones.
   *
   * @returns {void}
   */
  clear(): void {
    this.stopTimer();
    this.current = null;
    if (!this.holding) {
      this.matrix.clearOverlay();
    }
  }

  /**
   * Shows how long the main button is held, and what was shown before once it is over.
   *
   * @param {number | null} share - Share of the long press (0 to 1), null when the hold is over
   * @returns {void}
   */
  showHold(share: number | null): void {
    this.holding = share !== null;
    if (share !== null) {
      this.matrix.setOverlay(splitCanvas(progressCanvas(share)));
    } else if (this.current !== null) {
      this.matrix.setOverlay(splitCanvas(this.current));
    } else {
      this.matrix.clearOverlay();
    }
  }

  /**
   * Draws a repeating animation, starting with its first step.
   *
   * @param {number} stepMs - Time per step
   * @param {(step: number) => Canvas} render - Draws one step
   * @returns {void}
   */
  private animate(stepMs: number, render: (step: number) => Canvas): void {
    this.stopTimer();
    let step = 0;
    this.show(render(step));
    this.timer = setInterval(() => {
      step++;
      this.show(render(step));
    }, stepMs);
  }

  /**
   * Draws a picture, only remembered while a hold is shown.
   *
   * @param {Canvas} canvas - Picture to show
   * @returns {void}
   */
  private show(canvas: Canvas): void {
    this.current = canvas;
    if (!this.holding) {
      this.matrix.setOverlay(splitCanvas(canvas));
    }
  }

  /**
   * Stops a running animation.
   *
   * @returns {void}
   */
  private stopTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
