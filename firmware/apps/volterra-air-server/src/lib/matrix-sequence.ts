import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { LedFrame } from '@volterra/types';

export interface MatrixSequence {
  frames: LedFrame[];
  frameDisplayTime?: number; // seconds per frame; required when frames.length > 1
}

/**
 * Converts a human-readable LedFrame (' '/'O') to the binary (0/1) format
 * consumed by the HT16K33 byte-packing logic.
 *
 * @param {LedFrame} frame - Source frame with ' ' and 'O' cells
 * @returns {(0 | 1)[][]} - Binary frame ready for frameToBuffer
 */
export function parseFrame(frame: LedFrame): (0 | 1)[][] {
  return frame.map((row) => row.map((cell) => (cell === 'O' ? 1 : 0)));
}

/**
 * Reads a bundled animation from src/animations/predefined/ synchronously.
 * Only meant for startup, the file read blocks the event loop.
 *
 * @param {string} filename - File name inside the predefined animations directory
 * @returns {MatrixSequence} - The parsed sequence, unvalidated
 */
export function loadPredefinedSequence(filename: string): MatrixSequence {
  const path = fileURLToPath(new URL(`../animations/predefined/${filename}`, import.meta.url));
  return JSON.parse(readFileSync(path, 'utf-8')) as MatrixSequence;
}
