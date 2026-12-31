import { ref } from 'vue';
import { defineStore } from 'pinia';
import type { UpdateStatus } from '@volterra/types';
import { apiJson } from '@/lib/api.js';

export const useUpdateStore = defineStore('update', () => {
  /** Update status as last pushed, null until the first push and on devices without updates */
  const status = ref<UpdateStatus | null>(null);
  /** Version installed while this page was open, null when there was none */
  const installedVersion = ref<string | null>(null);

  /**
   * Replaces the status and notices when the health check has confirmed a new version. Loads the
   * page again when the device came back with another version, the open web UI belongs to the old one.
   *
   * @param {UpdateStatus} next - New status
   * @returns {void}
   */
  function applyStatus(next: UpdateStatus): void {
    if (status.value !== null && status.value.currentVersion !== next.currentVersion) {
      window.location.reload();
      return;
    }
    if (status.value?.phase === 'verifying' && next.phase === 'idle') {
      installedVersion.value = next.currentVersion;
    } else if (next.phase !== 'idle') {
      installedVersion.value = null;
    }
    status.value = next;
  }

  /**
   * Starts one step of the update. Its progress arrives over the WebSocket.
   *
   * @param {'check' | 'install' | 'restart'} step - Step to start
   * @returns {Promise<void>} - Resolves once the device has accepted the step
   */
  async function start(step: 'check' | 'install' | 'restart'): Promise<void> {
    await apiJson<UpdateStatus>(`/update/${step}`, { method: 'POST' });
  }

  return { status, installedVersion, applyStatus, start };
});
