/** A single LED cell value: space = off, 'O' = on. */
export type LedCell = ' ' | 'O';

/** One 8×8 animation frame as a row-major grid of LedCell values. */
export type LedFrame = LedCell[][];

/** A single animation entry as returned by GET /api/animations. */
export interface AnimationEntry {
  /** Stable unique identifier (hex string for custom, semantic slug for predefined). */
  id: string;
  /** Display name, max 32 characters. */
  name: string;
  /** Predefined animations are bundled and read-only; custom ones are user-created. */
  kind: 'predefined' | 'custom';
  /** Frames per second, clamped to the range 1 to 30. */
  fps: number;
  /** Ordered animation frames. Each frame is an 8×8 grid of LedCell values. */
  frames: LedFrame[];
}
