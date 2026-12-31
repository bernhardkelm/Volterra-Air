import { onBeforeUnmount, onMounted, readonly, shallowRef } from 'vue';
import type { Ref } from 'vue';
import type { WifiStatus } from '@volterra/types';
import { apiJson } from '@/lib/api.js';

const POLL_MS = 10_000;

/**
 * Reads the Wi-Fi status while the calling component is mounted. A device that does not manage
 * its Wi-Fi is asked only once.
 *
 * @returns {Readonly<Ref<WifiStatus | null>>} - Status, null until the first answer
 */
export function useWifiStatus(): Readonly<Ref<WifiStatus | null>> {
  const status = shallowRef<WifiStatus | null>(null);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let active = false;

  /**
   * Reads the status once and schedules the next reading.
   *
   * @returns {Promise<void>} - Resolves after the reading, never rejects
   */
  async function poll(): Promise<void> {
    try {
      status.value = await apiJson<WifiStatus>('/wifi');
    } catch {
      // the footer already reports an unreachable server
    }
    if (active && status.value?.supported !== false) {
      timer = setTimeout(() => {
        void poll();
      }, POLL_MS);
    }
  }

  onMounted(() => {
    active = true;
    void poll();
  });

  onBeforeUnmount(() => {
    active = false;
    if (timer !== null) {
      clearTimeout(timer);
    }
  });

  return readonly(status) as Readonly<Ref<WifiStatus | null>>;
}
