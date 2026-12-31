import { onBeforeUnmount, watch } from 'vue';
import type { Ref } from 'vue';

const PROBE_MS = 2000;

/**
 * Opens the web UI once the device answers in the network of the user. The page may come from the
 * hotspot address, which is gone by then, so an image of the device serves as the probe.
 *
 * @param {Readonly<Ref<string>>} deviceUrl - Address of the device in the network of the user
 * @param {Readonly<Ref<boolean>>} armed - True while the hotspot is gone and the device may answer
 * @returns {void}
 */
export function useDeviceHandover(
  deviceUrl: Readonly<Ref<string>>,
  armed: Readonly<Ref<boolean>>,
): void {
  let timer: ReturnType<typeof setInterval> | null = null;

  /**
   * Stops probing.
   *
   * @returns {void}
   */
  function stop(): void {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  /**
   * Asks the device once and opens the web UI when it answers.
   *
   * @returns {void}
   */
  function probe(): void {
    const image = new Image();
    image.onload = () => {
      if (timer !== null) {
        stop();
        window.location.assign(deviceUrl.value);
      }
    };
    image.src = `${deviceUrl.value}/favicon/favicon.svg?probe=${Date.now()}`;
  }

  watch(
    armed,
    (now) => {
      stop();
      if (now) {
        timer = setInterval(probe, PROBE_MS);
      }
    },
    { immediate: true },
  );

  onBeforeUnmount(stop);
}
