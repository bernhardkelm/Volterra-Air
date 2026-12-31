import { computed } from 'vue';
import { defineStore } from 'pinia';
import type { ZoneSetupRequest, Zone } from '@volterra/types';
import { apiPath } from '@/lib/api.js';
import { MAX_ZONE_NAME_LENGTH, clampVolume } from '@/lib/limits.js';
import { useConnectionStore } from '@/stores/connection.js';

export const useZonesStore = defineStore('zones', () => {
  const connection = useConnectionStore();

  /** Configured zones in order, empty until the first state arrives */
  const zones = computed(() => connection.appState?.zones ?? []);
  /** Global gate, no zone is audible while it is false */
  const masterEnabled = computed(() => connection.appState?.masterEnabled ?? false);

  /**
   * Returns whether a zone is audible. Master is a pure gate: zones keep their own enabled
   * flag, but none is active while master is off.
   *
   * @param {Zone} zone - Zone to check
   * @returns {boolean} - True when both master and the zone are enabled
   */
  function isZoneActive(zone: Zone): boolean {
    return masterEnabled.value && zone.enabled;
  }

  /** Number of audible zones, zero while master is off */
  const activeZoneCount = computed(() => zones.value.filter(isZoneActive).length);

  /**
   * Sends a zone volume update over WebSocket, rounded and clamped to 0 to 100 first.
   *
   * @param {number} zoneIndex - One-based zone encoder index (1 to 3)
   * @param {number} volume - Target volume, values outside 0 to 100 are clamped
   * @returns {void}
   */
  function setZoneVolume(zoneIndex: number, volume: number): void {
    if (!Number.isFinite(volume)) {
      return;
    }
    connection.send({ type: 'setZoneVolume', zoneIndex, volume: clampVolume(volume) });
  }

  /**
   * Sends a zone enabled/disabled state change over WebSocket.
   *
   * @param {number} zoneIndex - One-based zone encoder index (1 to 3)
   * @param {boolean} enabled - True to enable the zone, false to mute it
   * @returns {void}
   */
  function setZoneEnabled(zoneIndex: number, enabled: boolean): void {
    connection.send({ type: 'setZoneEnabled', zoneIndex, enabled });
  }

  /**
   * Sends a master enabled/disabled state change over WebSocket.
   *
   * @param {boolean} enabled - True to enable all output, false to mute everything
   * @returns {void}
   */
  function setMasterEnabled(enabled: boolean): void {
    connection.send({ type: 'setMasterEnabled', enabled });
  }

  /**
   * Renames a zone via REST. The name is trimmed; an empty or too long name is rejected
   * without a request.
   *
   * @param {number} encoderIndex - One-based zone encoder index (1 to 3)
   * @param {string} name - New display name for the zone
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function setZoneName(encoderIndex: number, name: string): Promise<void> {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > MAX_ZONE_NAME_LENGTH) {
      throw new Error(`Zone name must be 1 to ${MAX_ZONE_NAME_LENGTH} characters`);
    }
    await connection.apiState(apiPath`/zones/${encoderIndex}/name`, {
      method: 'PUT',
      body: { name: trimmed },
    });
  }

  /**
   * Sets the animation that plays on a zone while audio is active.
   *
   * @param {number} encoderIndex - One-based zone encoder index (1 to 3)
   * @param {string} animationId - Animation ID to assign
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function setZonePlayingAnimation(encoderIndex: number, animationId: string): Promise<void> {
    await connection.apiState(apiPath`/zones/${encoderIndex}/playing-animation`, {
      method: 'PUT',
      body: { animationId },
    });
  }

  /**
   * Sets the animation that plays on a zone when no audio is active.
   *
   * @param {number} encoderIndex - One-based zone encoder index (1 to 3)
   * @param {string} animationId - Animation ID to assign
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function setZonePlaceholderAnimation(
    encoderIndex: number,
    animationId: string,
  ): Promise<void> {
    await connection.apiState(apiPath`/zones/${encoderIndex}/placeholder-animation`, {
      method: 'PUT',
      body: { animationId },
    });
  }

  /**
   * Replaces all zones and the ignored speakers at once.
   *
   * @param {ZoneSetupRequest} request - Result of the zone setup
   * @returns {Promise<void>} - Resolves once the device has stored it
   */
  async function saveZones(request: ZoneSetupRequest): Promise<void> {
    await connection.apiState('/zones', { method: 'PUT', body: request });
  }

  return {
    zones,
    masterEnabled,
    isZoneActive,
    activeZoneCount,
    setZoneVolume,
    setZoneEnabled,
    setMasterEnabled,
    setZoneName,
    setZonePlayingAnimation,
    setZonePlaceholderAnimation,
    saveZones,
  };
});
