import { computed, ref } from 'vue';
import type { ComputedRef } from 'vue';
import { useUpdateStore } from '@/stores/update.js';

const STORAGE_KEY = 'va-update-dismissed';

/**
 * Reads the version whose notice was closed. Storage access throws when site data is blocked.
 *
 * @returns {string | null} - Version, null when there is none
 */
function readDismissed(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Decides whether the web UI points out a new version. A closed notice returns with the next
 * version, one that failed on this device is never announced.
 *
 * @returns {{ version: ComputedRef<string | null>, dismiss: () => void }} - Version to announce and a way to close the notice
 */
export function useUpdateNotice(): {
  version: ComputedRef<string | null>;
  dismiss: () => void;
} {
  const updateStore = useUpdateStore();
  const dismissed = ref(readDismissed());

  /** Version to announce, null when there is nothing to say */
  const version = computed(() => {
    const status = updateStore.status;
    if (status === null || status.phase !== 'idle' || status.available === null) {
      return null;
    }
    const { version: available } = status.available;
    return available === status.failedVersion || available === dismissed.value ? null : available;
  });

  /**
   * Closes the notice for this version in this browser.
   *
   * @returns {void}
   */
  function dismiss(): void {
    const closed = version.value;
    if (closed === null) {
      return;
    }
    dismissed.value = closed;
    try {
      localStorage.setItem(STORAGE_KEY, closed);
    } catch {
      // storage blocked, the notice returns with the next page load
    }
  }

  return { version, dismiss };
}
