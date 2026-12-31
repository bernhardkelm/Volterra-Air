import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { HardwareStatus } from '@volterra/types';
import { api } from '@/lib/api.js';
import { useConnectionStore } from '@/stores/connection.js';
import { useOutputsStore } from '@/stores/outputs.js';

/** OwnTone restart plus the avahi-resync drop-in that fires 10 s later, with some margin. */
const SPEAKER_RELOAD_WAIT_MS = 16_000;

export const useSystemStore = defineStore('system', () => {
  const connection = useConnectionStore();
  const outputsStore = useOutputsStore();

  /** Hardware health as last pushed, null until the first push after a (re)connect */
  const status = ref<HardwareStatus | null>(null);
  /** True from the reload request until the refreshed speaker list is in */
  const isReloadingSpeakers = ref(false);
  /** LED matrix brightness (0 to 15), null until the first state arrives */
  const ledBrightness = computed(() =>
    connection.appState ? (connection.appState.ledBrightness ?? 15) : null,
  );

  /** Whether the device looks for updates by itself once a day */
  const dailyUpdateCheck = computed(() => connection.appState?.dailyUpdateCheck ?? true);
  /** Whether test versions are offered as updates too */
  const testVersions = computed(() => connection.appState?.testVersions ?? false);

  let reloadRun: Promise<void> | null = null;

  /**
   * Replaces the hardware status, used for WebSocket pushes and the reset on reconnect.
   *
   * @param {HardwareStatus | null} next - New status, null when unknown
   * @returns {void}
   */
  function applyStatus(next: HardwareStatus | null): void {
    status.value = next;
  }

  /**
   * Sets the LED matrix brightness level via REST.
   *
   * @param {number} level - Brightness level (0 to 15, HT16K33 native scale)
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function setLedBrightness(level: number): Promise<void> {
    await connection.apiState('/settings/led-brightness', { method: 'PUT', body: { level } });
  }

  /**
   * Sets whether the device looks for updates by itself once a day.
   *
   * @param {boolean} enabled - False to only look on request
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function setDailyUpdateCheck(enabled: boolean): Promise<void> {
    await connection.apiState('/settings/daily-update-check', { method: 'PUT', body: { enabled } });
  }

  /**
   * Sets whether test versions are offered as updates too, the device then looks for updates again.
   *
   * @param {boolean} enabled - True to offer them
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function setTestVersions(enabled: boolean): Promise<void> {
    await connection.apiState('/settings/test-versions', { method: 'PUT', body: { enabled } });
  }

  /**
   * Puts zones, speakers, volumes and brightness back to the state of a new device.
   *
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function resetSettings(): Promise<void> {
    await connection.apiState('/settings/reset', { method: 'POST' });
  }

  /**
   * Restarts OwnTone, waits for the avahi resync to rediscover speakers, then refetches the
   * output list. A call while a reload runs joins it instead of restarting OwnTone again.
   *
   * @returns {Promise<void>} - Resolves once the reload has finished
   */
  function reloadSpeakers(): Promise<void> {
    if (reloadRun !== null) {
      return reloadRun;
    }
    isReloadingSpeakers.value = true;
    reloadRun = (async () => {
      try {
        await api('/system/reload-speakers', { method: 'POST' });
        await new Promise<void>((resolve) => {
          setTimeout(resolve, SPEAKER_RELOAD_WAIT_MS);
        });
        await outputsStore.refreshOutputs();
      } finally {
        isReloadingSpeakers.value = false;
        reloadRun = null;
      }
    })();
    return reloadRun;
  }

  /**
   * Sends a reboot command to the Pi. The server returns 202 and the Pi goes down.
   *
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function rebootPi(): Promise<void> {
    await api('/system/reboot', { method: 'POST' });
  }

  /**
   * Sends a shutdown command to the Pi. The server returns 202 and the Pi powers off.
   *
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function shutdownPi(): Promise<void> {
    await api('/system/shutdown', { method: 'POST' });
  }

  return {
    status,
    isReloadingSpeakers,
    ledBrightness,
    dailyUpdateCheck,
    testVersions,
    applyStatus,
    setLedBrightness,
    setDailyUpdateCheck,
    setTestVersions,
    resetSettings,
    reloadSpeakers,
    rebootPi,
    shutdownPi,
  };
});
