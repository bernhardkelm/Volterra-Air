import type { LedFrame } from '@volterra/types';
import type { MaybeRefOrGetter, Ref } from 'vue';
import { onScopeDispose, ref, toValue, watch } from 'vue';

/** Shortest preview step, about 30 fps, keeps the render cycle from thrashing */
const MIN_INTERVAL_MS = 33;

/**
 * Plays a frame array in the editor at a frame rate that may change while playing.
 *
 * @param {Ref<LedFrame[]>} frames - Frames to cycle through
 * @param {MaybeRefOrGetter<number>} fps - Frames per second, a change restarts the timer
 * @returns {object} - Preview state and controls, see the members
 */
export function useFramePreview(frames: Ref<LedFrame[]>, fps: MaybeRefOrGetter<number>) {
  /** True while the preview cycles through the frames */
  const playing = ref(false);
  /** Index of the frame the preview currently shows */
  const frameIndex = ref(0);
  let timer: ReturnType<typeof setInterval> | null = null;

  /**
   * Clears the running interval, if any.
   * @returns {void}
   */
  function clearTimer(): void {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  /**
   * (Re)starts the interval at the current frame rate, keeping the shown frame.
   * @returns {void}
   */
  function schedule(): void {
    clearTimer();
    const interval = Math.max(MIN_INTERVAL_MS, Math.round(1000 / toValue(fps)));
    timer = setInterval(() => {
      frameIndex.value = (frameIndex.value + 1) % Math.max(1, frames.value.length);
    }, interval);
  }

  /**
   * Starts the preview from the first frame.
   * @returns {void}
   */
  function start(): void {
    frameIndex.value = 0;
    playing.value = true;
    schedule();
  }

  /**
   * Stops the preview.
   * @returns {void}
   */
  function stop(): void {
    clearTimer();
    playing.value = false;
  }

  /**
   * Starts the preview when stopped, stops it when playing.
   * @returns {void}
   */
  function toggle(): void {
    if (playing.value) {
      stop();
    } else {
      start();
    }
  }

  watch(
    () => toValue(fps),
    () => {
      if (playing.value) {
        schedule();
      }
    },
  );

  watch(
    () => frames.value.length,
    (length) => {
      if (length < 2) {
        stop();
      } else if (frameIndex.value >= length) {
        frameIndex.value = 0;
      }
    },
  );

  onScopeDispose(stop);

  return { playing, frameIndex, stop, toggle };
}
