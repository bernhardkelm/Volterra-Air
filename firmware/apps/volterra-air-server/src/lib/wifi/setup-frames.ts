import type { ZoneIndex } from '../zone-index.js';

/** One picture across the three matrices: 8 rows of 24 binary cells, left to right. */
export type Canvas = (0 | 1)[][];

const ROWS = 8;
const MATRIX_COLS = 8;
/** Zone encoder index of each matrix, from left to right. */
const MATRIX_ORDER = [1, 2, 3] as const;
const COLS = MATRIX_COLS * MATRIX_ORDER.length;

const DIGIT_COLS = 5;
const DIGIT_GAP = 1;
/** Extra gap after this many digits, groups are easier to read off and to type. */
const GROUP_SIZE = 4;
const GROUP_GAP = 4;
/** Rows of the digits 0 to 9, 5×7 pixels each. */
const DIGITS: readonly (readonly string[])[] = [
  [' OOO ', 'O   O', 'O   O', 'O   O', 'O   O', 'O   O', ' OOO '],
  ['  O  ', ' OO  ', '  O  ', '  O  ', '  O  ', '  O  ', ' OOO '],
  [' OOO ', 'O   O', '    O', '   O ', '  O  ', ' O   ', 'OOOOO'],
  [' OOO ', 'O   O', '    O', '  OO ', '    O', 'O   O', ' OOO '],
  ['   O ', '  OO ', ' O O ', 'O  O ', 'OOOOO', '   O ', '   O '],
  ['OOOOO', 'O    ', 'OOOO ', '    O', '    O', 'O   O', ' OOO '],
  [' OOO ', 'O    ', 'O    ', 'OOOO ', 'O   O', 'O   O', ' OOO '],
  ['OOOOO', '    O', '   O ', '  O  ', '  O  ', '  O  ', '  O  '],
  [' OOO ', 'O   O', 'O   O', ' OOO ', 'O   O', 'O   O', ' OOO '],
  [' OOO ', 'O   O', 'O   O', ' OOOO', '    O', '    O', ' OOO '],
];

const CHECK_MARK: readonly string[] = [
  '        ',
  '       O',
  '      OO',
  'O    OO ',
  'OO  OO  ',
  ' OOOO   ',
  '  OO    ',
  '        ',
];
const CROSS: readonly string[] = [
  'O      O',
  ' O    O ',
  '  O  O  ',
  '   OO   ',
  '   OO   ',
  '  O  O  ',
  ' O    O ',
  'O      O',
];

/**
 * Builds a canvas from a function that decides every cell.
 *
 * @param {(row: number, col: number) => boolean} isLit - Whether a cell is on
 * @returns {Canvas} - Filled canvas
 */
function draw(isLit: (row: number, col: number) => boolean): Canvas {
  return Array.from({ length: ROWS }, (_r, row) =>
    Array.from({ length: COLS }, (_c, col) => (isLit(row, col) ? 1 : 0)),
  );
}

/**
 * Returns the column a digit starts at within the scrolling text.
 *
 * @param {number} index - Position of the digit
 * @returns {number} - Column, 0 for the first digit
 */
function digitStart(index: number): number {
  return index * (DIGIT_COLS + DIGIT_GAP) + Math.floor(index / GROUP_SIZE) * GROUP_GAP;
}

/**
 * Returns the number of steps after which the scrolling code has left the matrices.
 *
 * @param {string} code - Digits to show
 * @returns {number} - Steps of one full pass
 */
export function codeStepCount(code: string): number {
  return COLS + digitStart(code.length - 1) + DIGIT_COLS;
}

/**
 * Draws one step of the code scrolling in from the right.
 *
 * @param {string} code - Digits to show
 * @param {number} step - Step within the pass, 0 is empty
 * @returns {Canvas} - Picture of this step
 */
export function codeCanvas(code: string, step: number): Canvas {
  return draw((row, col) => {
    const textCol = col + step - COLS;
    return [...code].some((digit, i) => {
      const cell = DIGITS[Number(digit)]?.[row]?.[textCol - digitStart(i)];
      return cell === 'O';
    });
  });
}

/**
 * Draws one step of a dot running from left to right.
 *
 * @param {number} step - Any step, the dot wraps around
 * @returns {Canvas} - Picture of this step
 */
export function busyCanvas(step: number): Canvas {
  const start = step % COLS;
  return draw((row, col) => (row === 3 || row === 4) && (col - start + COLS) % COLS < 2);
}

/**
 * Draws a bar that fills from left to right.
 *
 * @param {number} share - Filled share (0 to 1)
 * @returns {Canvas} - Picture of the bar
 */
export function progressCanvas(share: number): Canvas {
  const lit = Math.round(share * COLS);
  return draw((row, col) => row >= 2 && row <= 5 && col < lit);
}

/**
 * Draws a check mark or a cross on every matrix.
 *
 * @param {boolean} ok - True for the check mark
 * @returns {Canvas} - Picture of the result
 */
export function resultCanvas(ok: boolean): Canvas {
  const symbol = ok ? CHECK_MARK : CROSS;
  return draw((row, col) => symbol[row]?.[col % MATRIX_COLS] === 'O');
}

/**
 * Cuts a canvas into the frames of the single matrices.
 *
 * @param {Canvas} canvas - Picture across all matrices
 * @returns {Map<ZoneIndex, (0 | 1)[][]>} - 8×8 frame per zone encoder index
 */
export function splitCanvas(canvas: Canvas): Map<ZoneIndex, (0 | 1)[][]> {
  return new Map(
    MATRIX_ORDER.map((zoneIndex, i) => [
      zoneIndex,
      canvas.map((row) => row.slice(i * MATRIX_COLS, (i + 1) * MATRIX_COLS)),
    ]),
  );
}
