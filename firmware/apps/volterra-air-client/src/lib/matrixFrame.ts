import type { LedCell, LedFrame } from '@volterra/types';

/** Rows and columns of the square LED matrix */
export const MATRIX_SIZE = 8;

/**
 * Builds a frame with every LED off.
 * @returns {LedFrame} - New MATRIX_SIZE x MATRIX_SIZE frame of off cells
 */
export function blankFrame(): LedFrame {
  return Array.from({ length: MATRIX_SIZE }, () =>
    Array.from({ length: MATRIX_SIZE }, (): LedCell => ' '),
  );
}

/**
 * Deep-copies a single frame.
 * @param {LedFrame} frame - Source frame
 * @returns {LedFrame} - Independent copy
 */
export function copyFrame(frame: LedFrame): LedFrame {
  return frame.map((row) => [...row]);
}

/**
 * Deep-copies a frame array.
 * @param {LedFrame[]} frames - Source frames
 * @returns {LedFrame[]} - Independent copy
 */
export function copyFrames(frames: LedFrame[]): LedFrame[] {
  return frames.map(copyFrame);
}

/**
 * Builds a new frame by applying a mapping to every cell.
 * @param {LedFrame} frame - Source frame, left unchanged
 * @param {(cell: LedCell) => LedCell} fn - Transform applied to each cell
 * @returns {LedFrame} - Mapped frame
 */
export function mapFrame(frame: LedFrame, fn: (cell: LedCell) => LedCell): LedFrame {
  return frame.map((row) => row.map(fn));
}

/**
 * Returns whether two frame arrays hold the same cells in the same order.
 * @param {LedFrame[]} a - First frame array
 * @param {LedFrame[]} b - Second frame array
 * @returns {boolean} - True when every frame, row and cell matches
 */
export function framesEqual(a: LedFrame[], b: LedFrame[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (frame, f) =>
        frame.length === b[f]?.length &&
        frame.every((row, r) => row.join('') === b[f]?.[r]?.join('')),
    )
  );
}
