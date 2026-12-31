import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import type { AnimationEntry, LedFrame } from '@volterra/types';
import type { MatrixSequence } from './matrix-sequence.js';
import { loadPredefinedSequence, parseFrame } from './matrix-sequence.js';
import {
  MAX_NAME_LENGTH,
  codedError,
  parseStoredEntry,
  validateFps,
  validateName,
  validateRequestedFrames,
} from './animation-validate.js';
import type { StoredCustomAnim } from './animation-validate.js';
import { quarantineCorruptFile, writeFileAtomic } from './atomic-file.js';
import { CUSTOM_ANIMATIONS_PATH as CUSTOM_PATH } from './data-paths.js';
import { PREDEFINED_ANIMATIONS } from './predefined-animations.js';

const MAX_CUSTOM_ANIMATIONS = 100;
const COPY_SUFFIX = ' (copy)';

const BLANK_FRAME: LedFrame = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => ' '));

type AnimationPatch = Partial<Pick<AnimationEntry, 'name' | 'fps' | 'frames'>>;

/**
 * Manages the full animation library: predefined animations loaded from disk
 * and user-created custom animations persisted to custom-animations.json.
 * Predefined animations are read-only; only custom ones can be mutated.
 * Mutations run one at a time and persist before they become visible: the new library is
 * written to disk first, then committed to memory and announced with a 'change' event (no
 * arguments). A failed write leaves memory unchanged and rejects with the uncoded I/O error.
 * Validation failures reject with errors carrying a numeric `.code` (400, 403, 404) so route
 * handlers can map them to the matching HTTP status.
 */
export class AnimationStore extends EventEmitter {
  private predefined: AnimationEntry[];
  private custom: StoredCustomAnim[];
  private mutationTail: Promise<void> = Promise.resolve();

  /**
   * Loads the predefined animations and the persisted custom library synchronously.
   */
  constructor() {
    super();
    this.predefined = PREDEFINED_ANIMATIONS.map(({ id, name }) => {
      const seq = loadPredefinedSequence(`${id}.json`);
      const fps = seq.frameDisplayTime ? Math.round(1 / seq.frameDisplayTime) : 6;
      return { id, name, kind: 'predefined' as const, fps, frames: seq.frames };
    });
    this.custom = this.loadCustom();
  }

  /**
   * Returns all animations (predefined first, then custom) as a flat list.
   *
   * @returns {AnimationEntry[]} - Combined predefined + custom animation entries
   */
  getLibrary(): AnimationEntry[] {
    return [...this.predefined, ...this.custom.map((c) => ({ ...c, kind: 'custom' as const }))];
  }

  /**
   * Looks up a single animation by ID across both predefined and custom libraries.
   *
   * @param {string} id - Animation ID
   * @returns {AnimationEntry | undefined} - The entry, or undefined if not found
   */
  get(id: string): AnimationEntry | undefined {
    const predefined = this.predefined.find((a) => a.id === id);
    if (predefined) {
      return predefined;
    }
    const custom = this.custom.find((c) => c.id === id);
    return custom ? { ...custom, kind: 'custom' } : undefined;
  }

  /**
   * Creates a new custom animation with optional initial data and persists it.
   * Missing fields default to: name='Untitled', fps=6, frames=[blank 8x8].
   *
   * @param {AnimationPatch} data - Initial animation data
   * @returns {Promise<AnimationEntry>} - The newly created animation entry, once persisted
   * @throws {Error} Coded 400 if validation fails or the library is full
   */
  create(data?: AnimationPatch): Promise<AnimationEntry> {
    return this.mutate(() => {
      const name = data?.name !== undefined ? validateName(data.name) : 'Untitled';
      const fps = data?.fps !== undefined ? validateFps(data.fps) : 6;
      const frames =
        data?.frames !== undefined
          ? validateRequestedFrames(data.frames)
          : [BLANK_FRAME.map((row) => [...row])];
      this.assertCapacity();
      const entry: StoredCustomAnim = { id: this.newId(), name, fps, frames };
      return { next: [...this.custom, entry], result: { ...entry, kind: 'custom' } };
    });
  }

  /**
   * Applies a partial patch to an existing custom animation and persists it.
   * Predefined animations cannot be modified. Every field is validated before anything is
   * applied, so a rejected patch leaves the entry untouched.
   *
   * @param {string} id - Animation ID to update
   * @param {AnimationPatch} patch - Fields to update, undefined changes nothing
   * @returns {Promise<AnimationEntry>} - The updated animation entry, once persisted
   * @throws {Error} Coded 403 if the animation is predefined (read-only)
   * @throws {Error} Coded 404 if the animation ID does not exist
   * @throws {Error} Coded 400 if name, fps or frames validation fails
   */
  update(id: string, patch?: AnimationPatch): Promise<AnimationEntry> {
    return this.mutate(() => {
      if (this.predefined.some((a) => a.id === id)) {
        throw codedError('Cannot modify a predefined animation', 403);
      }
      const entry = this.custom.find((c) => c.id === id);
      if (!entry) {
        throw codedError(`Animation '${id}' not found`, 404);
      }
      const updated: StoredCustomAnim = {
        id,
        name: patch?.name !== undefined ? validateName(patch.name) : entry.name,
        fps: patch?.fps !== undefined ? validateFps(patch.fps) : entry.fps,
        frames: patch?.frames !== undefined ? validateRequestedFrames(patch.frames) : entry.frames,
      };
      return {
        next: this.custom.map((c) => (c.id === id ? updated : c)),
        result: { ...updated, kind: 'custom' },
      };
    });
  }

  /**
   * Removes a custom animation permanently. Predefined animations cannot be deleted.
   *
   * @param {string} id - Animation ID to delete
   * @returns {Promise<void>} - Resolves once the removal is persisted
   * @throws {Error} Coded 403 if the animation is predefined
   * @throws {Error} Coded 404 if the animation ID does not exist
   */
  delete(id: string): Promise<void> {
    return this.mutate(() => {
      if (this.predefined.some((a) => a.id === id)) {
        throw codedError('Cannot delete a predefined animation', 403);
      }
      if (!this.custom.some((c) => c.id === id)) {
        throw codedError(`Animation '${id}' not found`, 404);
      }
      return { next: this.custom.filter((c) => c.id !== id), result: undefined };
    });
  }

  /**
   * Creates a new custom animation as a deep copy of an existing one (predefined or custom).
   * The source name is truncated so that the name with ' (copy)' appended fits 32 characters.
   *
   * @param {string} id - Source animation ID
   * @returns {Promise<AnimationEntry>} - The newly created duplicate entry, once persisted
   * @throws {Error} Coded 404 if the source animation ID does not exist
   * @throws {Error} Coded 400 if the library is full
   */
  duplicate(id: string): Promise<AnimationEntry> {
    return this.mutate(() => {
      const source = this.get(id);
      if (!source) {
        throw codedError(`Animation '${id}' not found`, 404);
      }
      this.assertCapacity();
      const baseName = source.name.slice(0, MAX_NAME_LENGTH - COPY_SUFFIX.length).trimEnd();
      const entry: StoredCustomAnim = {
        id: this.newId(),
        name: `${baseName}${COPY_SUFFIX}`,
        fps: source.fps,
        frames: source.frames.map((f) => f.map((row) => [...row])),
      };
      return { next: [...this.custom, entry], result: { ...entry, kind: 'custom' } };
    });
  }

  /**
   * Converts an AnimationEntry to the MatrixSequence format expected by MatrixDriver.
   *
   * @param {AnimationEntry} entry - Source animation
   * @returns {MatrixSequence} - Sequence with per-frame display time derived from fps
   */
  toMatrixSequence(entry: AnimationEntry): MatrixSequence {
    return {
      frames: entry.frames,
      frameDisplayTime: entry.fps > 0 ? 1 / entry.fps : undefined,
    };
  }

  /**
   * Extracts the first frame of an animation as a binary (0|1) grid for use as
   * a static placeholder display on the LED matrix.
   *
   * @param {AnimationEntry} entry - Source animation
   * @returns {(0 | 1)[][]} - 8x8 binary grid; all zeros if the animation has no frames
   */
  toPlaceholderFrame(entry: AnimationEntry): (0 | 1)[][] {
    const first = entry.frames[0];
    if (!first) {
      return Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => 0));
    }
    return parseFrame(first);
  }

  /**
   * Loads custom animations from CUSTOM_PATH. A missing file yields an empty library.
   * An unparseable file (or one that is not an array) is quarantined so the next save
   * cannot destroy it. Invalid entries (including IDs not in the newId() format) are dropped
   * with a warning so they can never make getLibrary()/get() throw.
   *
   * @returns {StoredCustomAnim[]} - Validated custom animations
   * @throws {Error} If the file exists but cannot be read, so a later save cannot overwrite it
   */
  private loadCustom(): StoredCustomAnim[] {
    let raw: string;
    try {
      raw = readFileSync(CUSTOM_PATH, 'utf-8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return [];
      }
      console.error(`AnimationStore: cannot read ${CUSTOM_PATH}:`, (err as Error).message);
      throw err;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      this.quarantine(`invalid JSON (${(err as Error).message})`);
      return [];
    }
    if (!Array.isArray(parsed)) {
      this.quarantine('top-level value is not an array');
      return [];
    }

    const result: StoredCustomAnim[] = [];
    const seenIds = new Set<string>(this.predefined.map((a) => a.id));
    parsed.forEach((item: unknown, index) => {
      try {
        const entry = parseStoredEntry(item);
        if (seenIds.has(entry.id)) {
          throw new Error(`duplicate id '${entry.id}'`);
        }
        seenIds.add(entry.id);
        result.push(entry);
      } catch (err) {
        console.warn(
          `AnimationStore: dropping invalid custom animation #${index}:`,
          (err as Error).message,
        );
      }
    });
    return result;
  }

  /**
   * Throws when the custom library already holds the maximum number of animations.
   *
   * @returns {void}
   * @throws {Error} Coded 400 if MAX_CUSTOM_ANIMATIONS is reached
   */
  private assertCapacity(): void {
    if (this.custom.length >= MAX_CUSTOM_ANIMATIONS) {
      throw codedError(`at most ${MAX_CUSTOM_ANIMATIONS} custom animations can be stored`, 400);
    }
  }

  /**
   * Returns a random 8-character hex ID not used by any predefined or custom animation.
   *
   * @returns {string} - A fresh animation ID
   */
  private newId(): string {
    let id: string;
    do {
      id = randomBytes(4).toString('hex');
    } while (this.predefined.some((a) => a.id === id) || this.custom.some((c) => c.id === id));
    return id;
  }

  /**
   * Moves the unreadable custom animations file aside and logs where it went.
   *
   * @param {string} reason - Why the file could not be used
   * @returns {void}
   */
  private quarantine(reason: string): void {
    const moved = quarantineCorruptFile(CUSTOM_PATH);
    console.error(
      `AnimationStore: ${CUSTOM_PATH} is corrupt (${reason}); starting with no custom animations.`,
      moved ? `Original kept at ${moved}` : 'Could not move the file aside.',
    );
  }

  /**
   * Runs one library mutation after all earlier ones have settled. The step validates against
   * the committed library and returns the next library; it is persisted atomically without
   * blocking the event loop, then committed to memory and announced with 'change'.
   *
   * @param {() => { next: StoredCustomAnim[]; result: T }} step - Validates and builds the next library
   * @returns {Promise<T>} - The step's result, once the next library is persisted and committed
   */
  private mutate<T>(step: () => { next: StoredCustomAnim[]; result: T }): Promise<T> {
    const run = this.mutationTail.then(async () => {
      const { next, result } = step();
      await writeFileAtomic(CUSTOM_PATH, JSON.stringify(next, null, 2));
      this.custom = next;
      this.emit('change');
      return result;
    });
    this.mutationTail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}
