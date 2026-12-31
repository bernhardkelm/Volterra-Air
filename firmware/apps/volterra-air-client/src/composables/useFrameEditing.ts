import type { AnimationEntry, LedCell, LedFrame } from '@volterra/types';
import type { MaybeRefOrGetter } from 'vue';
import { ref, toValue, watch } from 'vue';
import { blankFrame, copyFrame, copyFrames, framesEqual, mapFrame } from '@/lib/matrixFrame.js';
import { useAnimationsStore } from '@/stores/animations.js';

/**
 * Holds the editor's working copy of an animation's frames and the operations on it. Every
 * operation publishes a deep copy through `commit`. The copy resyncs from the animation when
 * another animation is opened, and when the library changes the same animation while no
 * local save of it is queued or in flight (another client, or a resync after a failed save).
 *
 * @param {MaybeRefOrGetter<AnimationEntry | null>} animation - Animation open in the editor
 * @param {(frames: LedFrame[]) => void} commit - Receives the frames after every change
 * @returns {object} - Working frames, active index and operations, see the members
 */
export function useFrameEditing(
  animation: MaybeRefOrGetter<AnimationEntry | null>,
  commit: (frames: LedFrame[]) => void,
) {
  const animationsStore = useAnimationsStore();

  /** Mutable frames rendered by the editor */
  const frames = ref<LedFrame[]>([]);
  /** Index of the frame being edited */
  const activeIndex = ref(0);

  /**
   * Publishes a deep copy of the working frames.
   * @returns {void}
   */
  function publish(): void {
    commit(copyFrames(frames.value));
  }

  watch(
    () => toValue(animation)?.id,
    () => {
      activeIndex.value = 0;
      frames.value = copyFrames(toValue(animation)?.frames ?? []);
    },
    { immediate: true },
  );

  watch(
    () => toValue(animation)?.frames,
    (next) => {
      const entry = toValue(animation);
      if (
        !next ||
        !entry ||
        animationsStore.saveBusy(entry.id) ||
        framesEqual(next, frames.value)
      ) {
        return;
      }
      frames.value = copyFrames(next);
      activeIndex.value = Math.min(activeIndex.value, Math.max(0, next.length - 1));
    },
  );

  /**
   * Flips one cell of the active frame in place, for instant paint feedback.
   * @param {number} r - Row index
   * @param {number} c - Column index
   * @returns {void}
   */
  function toggleCell(r: number, c: number): void {
    const row = frames.value[activeIndex.value]?.[r];
    if (!row) {
      return;
    }
    row[c] = row[c] === 'O' ? ' ' : 'O';
    publish();
  }

  /**
   * Replaces the active frame with a per-cell mapping of itself.
   * @param {(cell: LedCell) => LedCell} fn - Transform applied to each cell
   * @returns {void}
   */
  function mapActive(fn: (cell: LedCell) => LedCell): void {
    const frame = frames.value[activeIndex.value];
    if (!frame) {
      return;
    }
    frames.value[activeIndex.value] = mapFrame(frame, fn);
    publish();
  }

  /**
   * Turns every cell of the active frame off.
   * @returns {void}
   */
  function clearFrame(): void {
    mapActive(() => ' ');
  }

  /**
   * Turns every cell of the active frame on.
   * @returns {void}
   */
  function fillFrame(): void {
    mapActive(() => 'O');
  }

  /**
   * Flips every cell of the active frame.
   * @returns {void}
   */
  function invertFrame(): void {
    mapActive((cell) => (cell === 'O' ? ' ' : 'O'));
  }

  /**
   * Inserts a frame after the active one and selects it.
   * @param {LedFrame} frame - Frame to insert
   * @returns {void}
   */
  function insertAfterActive(frame: LedFrame): void {
    frames.value.splice(activeIndex.value + 1, 0, frame);
    activeIndex.value += 1;
    publish();
  }

  /**
   * Inserts a blank frame after the active one and selects it.
   * @returns {void}
   */
  function addFrame(): void {
    insertAfterActive(blankFrame());
  }

  /**
   * Duplicates the active frame behind itself and selects the copy.
   * @returns {void}
   */
  function duplicateFrame(): void {
    const src = frames.value[activeIndex.value];
    if (src) {
      insertAfterActive(copyFrame(src));
    }
  }

  /**
   * Removes a frame and keeps the active one selected. No-op when only one frame remains.
   * @param {number} i - Frame index to remove
   * @returns {void}
   */
  function removeFrame(i: number): void {
    if (frames.value.length <= 1) {
      return;
    }
    frames.value.splice(i, 1);
    if (i < activeIndex.value) {
      activeIndex.value -= 1;
    }
    activeIndex.value = Math.min(activeIndex.value, frames.value.length - 1);
    publish();
  }

  /**
   * Moves a frame to another position and selects it there.
   * @param {number} from - Source index
   * @param {number} to - Destination index
   * @returns {void}
   */
  function reorderFrames(from: number, to: number): void {
    const [moved] = frames.value.splice(from, 1);
    if (!moved) {
      return;
    }
    frames.value.splice(to, 0, moved);
    activeIndex.value = to;
    publish();
  }

  return {
    frames,
    activeIndex,
    toggleCell,
    clearFrame,
    fillFrame,
    invertFrame,
    addFrame,
    duplicateFrame,
    removeFrame,
    reorderFrames,
  };
}
