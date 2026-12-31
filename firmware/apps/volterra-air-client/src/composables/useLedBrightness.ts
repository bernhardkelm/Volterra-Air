import { computed, onUnmounted, ref } from 'vue';
import type { ComputedRef } from 'vue';
import { useConnectionStore } from '@/stores/connection.js';
import { useSystemStore } from '@/stores/system.js';

/** Highest HT16K33 brightness level, the slider's maximum. */
export const MAX_LED_BRIGHTNESS = 15;
const SEND_DEBOUNCE_MS = 200;

/**
 * Drives the LED brightness slider: keeps a local value while dragging, sends it debounced
 * and flushes it on release, then follows the server value again.
 *
 * @returns {{ level: ComputedRef<number | null>, percentLabel: ComputedRef<string>, preview: (level: number) => void, commit: (level: number) => void }} - Slider state and handlers
 */
export function useLedBrightness(): {
  level: ComputedRef<number | null>;
  percentLabel: ComputedRef<string>;
  preview: (level: number) => void;
  commit: (level: number) => void;
} {
  const connection = useConnectionStore();
  const systemStore = useSystemStore();

  // local value while the slider is being dragged, null shows the server value
  const draft = ref<number | null>(null);
  let timer: ReturnType<typeof setTimeout> | null = null;

  /** Level shown on the slider, null until the first state arrives */
  const level = computed(() => draft.value ?? systemStore.ledBrightness);
  /** Level as a zero-padded percentage, dashes while unknown */
  const percentLabel = computed(() =>
    level.value === null
      ? '---'
      : String(Math.round((level.value / MAX_LED_BRIGHTNESS) * 100)).padStart(3, '0'),
  );

  /**
   * Cancels a pending debounced send.
   *
   * @returns {void}
   */
  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  /**
   * Shows the dragged level and sends it after SEND_DEBOUNCE_MS without further input.
   *
   * @param {number} next - Level from the slider (0 to 15)
   * @returns {void}
   */
  function preview(next: number): void {
    draft.value = next;
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      systemStore.setLedBrightness(next).catch(connection.reportError);
    }, SEND_DEBOUNCE_MS);
  }

  /**
   * Sends the released level immediately, then resyncs the slider to the server value.
   *
   * @param {number} next - Level from the slider (0 to 15)
   * @returns {void}
   */
  function commit(next: number): void {
    clearTimer();
    draft.value = next;
    systemStore
      .setLedBrightness(next)
      .catch(connection.reportError)
      .finally(() => {
        // a new drag may have started meanwhile, only resync when it is still this value
        if (draft.value === next && timer === null) {
          draft.value = null;
        }
      });
  }

  onUnmounted(clearTimer);

  return { level, percentLabel, preview, commit };
}
