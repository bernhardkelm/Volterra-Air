import type { MaybeRefOrGetter, Ref } from 'vue';
import { onUnmounted, ref, toValue, watch } from 'vue';
import { clampVolume } from '@/lib/limits.js';

const THROTTLE_MS = 50;
// server values ignored this long after the last input, so in-flight echoes do not jump back
const SETTLE_MS = 300;

/**
 * Holds the volume shown while the user changes it. It follows the input instantly, sends it
 * throttled and returns to the value of the server once the input has settled.
 *
 * @param {MaybeRefOrGetter<number>} volume - Server-confirmed volume, 0 to 100
 * @param {MaybeRefOrGetter<boolean | undefined>} disabled - Blocks input and drops local state
 * @param {(value: number) => void} send - Receives the throttled value for the server
 * @returns {{ localVolume: Ref<number>, isDragging: Ref<boolean>, setLocal: (raw: number) => void, startDrag: () => void, endDrag: () => void }} - Shown volume and input actions
 */
export function useVolumeDraft(
  volume: MaybeRefOrGetter<number>,
  disabled: MaybeRefOrGetter<boolean | undefined>,
  send: (value: number) => void,
): {
  localVolume: Ref<number>;
  isDragging: Ref<boolean>;
  setLocal: (raw: number) => void;
  startDrag: () => void;
  endDrag: () => void;
} {
  /** Shown volume, the server value only follows after the round-trip */
  const localVolume = ref(toValue(volume));
  /** True between startDrag and endDrag, server values are ignored meanwhile */
  const isDragging = ref(false);

  let throttleTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingValue: number | null = null;
  let settleTimer: ReturnType<typeof setTimeout> | null = null;

  watch(
    () => toValue(volume),
    (v) => {
      if (!isDragging.value && settleTimer === null) {
        localVolume.value = v;
      }
    },
  );

  watch(
    () => toValue(disabled),
    (now) => {
      if (now) {
        cancelPending();
      }
      localVolume.value = toValue(volume);
    },
  );

  /**
   * Sends the pending value (if any) when the throttle window ends and opens a new window,
   * so the trailing value of a burst is never dropped.
   *
   * @returns {void}
   */
  function onThrottleWindowEnd(): void {
    throttleTimer = null;
    if (pendingValue !== null) {
      const value = pendingValue;
      pendingValue = null;
      send(value);
      throttleTimer = setTimeout(onThrottleWindowEnd, THROTTLE_MS);
    }
  }

  /**
   * Sends immediately when outside a throttle window, otherwise remembers the value for the
   * end of the window. Matches the server-side OwnTone sync debounce so events do not pile up.
   *
   * @param {number} value - Volume to send
   * @returns {void}
   */
  function sendThrottled(value: number): void {
    if (throttleTimer !== null) {
      pendingValue = value;
      return;
    }
    send(value);
    throttleTimer = setTimeout(onThrottleWindowEnd, THROTTLE_MS);
  }

  /**
   * Cancels the throttle window and sends the pending value, if any, immediately.
   *
   * @returns {void}
   */
  function flushPending(): void {
    if (throttleTimer !== null) {
      clearTimeout(throttleTimer);
      throttleTimer = null;
    }
    if (pendingValue !== null) {
      const value = pendingValue;
      pendingValue = null;
      send(value);
    }
  }

  /**
   * Drops any active drag, the pending throttled value and the settle window without sending,
   * so a value from before a connection loss is never sent afterwards.
   *
   * @returns {void}
   */
  function cancelPending(): void {
    isDragging.value = false;
    if (throttleTimer !== null) {
      clearTimeout(throttleTimer);
      throttleTimer = null;
    }
    pendingValue = null;
    if (settleTimer !== null) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }
  }

  /**
   * Restarts the settle window. When it elapses outside a drag, the final value is flushed
   * and the shown volume resyncs to the server's value.
   *
   * @returns {void}
   */
  function touchSettle(): void {
    if (settleTimer !== null) {
      clearTimeout(settleTimer);
    }
    settleTimer = setTimeout(() => {
      settleTimer = null;
      if (isDragging.value) {
        return;
      }
      flushPending();
      localVolume.value = toValue(volume);
    }, SETTLE_MS);
  }

  /**
   * Applies a new volume from any input source.
   *
   * @param {number} raw - Requested volume (unclamped)
   * @returns {void}
   */
  function setLocal(raw: number): void {
    if (toValue(disabled)) {
      return;
    }
    const next = clampVolume(raw);
    touchSettle();
    if (next === localVolume.value) {
      return;
    }
    localVolume.value = next;
    sendThrottled(next);
  }

  /**
   * Marks a drag as active, so the shown volume does not resync before it ends.
   *
   * @returns {void}
   */
  function startDrag(): void {
    isDragging.value = true;
  }

  /**
   * Ends any active drag, flushes the trailing value and starts the settle window.
   *
   * @returns {void}
   */
  function endDrag(): void {
    if (!isDragging.value) {
      return;
    }
    isDragging.value = false;
    flushPending();
    touchSettle();
  }

  onUnmounted(() => {
    flushPending();
    if (settleTimer !== null) {
      clearTimeout(settleTimer);
    }
  });

  return { localVolume, isDragging, setLocal, startDrag, endDrag };
}
