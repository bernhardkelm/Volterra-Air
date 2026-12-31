import type { LedFrame } from '@volterra/types';
import { isRecord } from './is-record.js';

/** Longest accepted animation name, in UTF-16 code units. */
export const MAX_NAME_LENGTH = 32;
// 4 s at the 30 fps cap, each frame is about 1 KB in the pretty-printed library file
const MAX_FRAMES = 120;
const CUSTOM_ID_PATTERN = /^[0-9a-f]{8}$/;

/** Custom animation as stored in custom-animations.json. */
export interface StoredCustomAnim {
  id: string;
  name: string;
  fps: number;
  frames: LedFrame[];
}

/**
 * Creates an error carrying a numeric HTTP-like `code`, which routes map to that status.
 * Errors without a numeric code (filesystem failures) are answered with 500.
 *
 * @param {string} message - Error message for the client
 * @param {400 | 403 | 404} code - Status the error maps to
 * @returns {Error} - The coded error
 */
export function codedError(message: string, code: 400 | 403 | 404): Error {
  return Object.assign(new Error(message), { code });
}

/**
 * Rounds and clamps a frame rate to 1 to 30 fps, defaulting to 6 for non-numbers.
 * Lenient, used for persisted entries.
 *
 * @param {unknown} fps - Stored frame rate
 * @returns {number} - Clamped integer frame rate
 */
function clampFps(fps: unknown): number {
  const n = typeof fps === 'number' && Number.isFinite(fps) ? fps : 6;
  return Math.min(30, Math.max(1, Math.round(n)));
}

/**
 * Validates a requested frame rate and clamps it to 1 to 30 fps.
 *
 * @param {unknown} fps - Requested frame rate
 * @returns {number} - Clamped integer frame rate
 * @throws {Error} Coded 400 if fps is not a finite number
 */
export function validateFps(fps: unknown): number {
  if (typeof fps !== 'number' || !Number.isFinite(fps)) {
    throw codedError('fps must be a finite number', 400);
  }
  return clampFps(fps);
}

/**
 * Validates and trims an animation name.
 *
 * @param {unknown} name - Requested name
 * @returns {string} - The trimmed name
 * @throws {Error} Coded 400 if the name is not a string, empty, or longer than MAX_NAME_LENGTH
 */
export function validateName(name: unknown): string {
  if (typeof name !== 'string') {
    throw codedError('name must be a string', 400);
  }
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    throw codedError('name must not be empty', 400);
  }
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw codedError(`name must be ${MAX_NAME_LENGTH} characters or fewer`, 400);
  }
  return trimmed;
}

/**
 * Validates that frames is a non-empty list of 8x8 grids of ' ' and 'O' cells and returns a
 * deep copy, so later changes to the input cannot reach the library.
 *
 * @param {unknown} frames - Requested frames
 * @returns {LedFrame[]} - Deep copy of the frames, typed
 * @throws {Error} Coded 400 if any frame or cell is malformed
 */
function validateFrames(frames: unknown): LedFrame[] {
  if (!Array.isArray(frames) || frames.length === 0) {
    throw codedError('frames must be a non-empty array', 400);
  }
  for (let fi = 0; fi < frames.length; fi++) {
    const frame = frames[fi] as unknown;
    if (!Array.isArray(frame) || frame.length !== 8) {
      throw codedError(`frame ${fi} must have exactly 8 rows`, 400);
    }
    for (let ri = 0; ri < 8; ri++) {
      const row = frame[ri] as unknown;
      if (!Array.isArray(row) || row.length !== 8) {
        throw codedError(`frame ${fi} row ${ri} must have exactly 8 columns`, 400);
      }
      for (const cell of row as unknown[]) {
        if (cell !== ' ' && cell !== 'O') {
          throw codedError(`frame ${fi}: cells must be ' ' or 'O'`, 400);
        }
      }
    }
  }
  return (frames as LedFrame[]).map((f) => f.map((row) => [...row]));
}

/**
 * Validates requested frames and enforces the per-animation frame cap.
 *
 * @param {unknown} frames - Requested frames
 * @returns {LedFrame[]} - Deep copy of the frames, typed
 * @throws {Error} Coded 400 if the frames are malformed or exceed MAX_FRAMES
 */
export function validateRequestedFrames(frames: unknown): LedFrame[] {
  const valid = validateFrames(frames);
  if (valid.length > MAX_FRAMES) {
    throw codedError(`an animation may have at most ${MAX_FRAMES} frames`, 400);
  }
  return valid;
}

/**
 * Validates one entry read from custom-animations.json. The frame cap is not applied, so
 * an existing animation is never dropped because a limit was introduced later.
 *
 * @param {unknown} item - Raw parsed entry
 * @returns {StoredCustomAnim} - The validated entry
 * @throws {Error} If the entry is malformed
 */
export function parseStoredEntry(item: unknown): StoredCustomAnim {
  if (!isRecord(item)) {
    throw new Error('entry must be an object');
  }
  if (typeof item.id !== 'string' || !CUSTOM_ID_PATTERN.test(item.id)) {
    throw new Error(`id ${JSON.stringify(item.id)} is not an 8-digit lowercase hex ID`);
  }
  return {
    id: item.id,
    name: validateName(item.name),
    fps: clampFps(item.fps),
    frames: validateFrames(item.frames),
  };
}
