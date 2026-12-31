import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import type { OwnToneOutput } from '@volterra/types';
import { apiJson, apiPath } from '@/lib/api.js';
import { MAX_OUTPUT_IDS } from '@/lib/limits.js';
import { createSaveQueue } from '@/lib/saveQueue.js';
import { useConnectionStore } from '@/stores/connection.js';
import type { ApiStateResult } from '@/stores/connection.js';
import { useZonesStore } from '@/stores/zones.js';

/** Fallback release of a held override when no state push follows a discarded response. */
const HOLD_RELEASE_MS = 2_000;

/**
 * Returns whether two output ID lists contain the same IDs, ignoring order.
 *
 * @param {number[]} a - First list
 * @param {number[]} b - Second list
 * @returns {boolean} - True when both hold the same IDs
 */
function sameIds(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

export const useOutputsStore = defineStore('outputs', () => {
  const connection = useConnectionStore();
  const zonesStore = useZonesStore();

  /** OwnTone outputs as last pushed or fetched, empty after a reconnect until the next push */
  const outputs = ref<OwnToneOutput[]>([]);
  /** Output IDs hidden from zone assignment */
  const ignoredOutputIds = computed(() => connection.appState?.ignoredOutputIds ?? []);
  /** True while a speaker list refetch is in flight */
  const isRefreshing = ref(false);
  /** Outputs offered for zone assignment, i.e. all except the ignored ones */
  const visibleOutputs = computed(() =>
    outputs.value.filter((o) => !ignoredOutputIds.value.includes(o.id)),
  );

  // optimistic per-zone output lists while assignments are queued, in flight or unconfirmed
  const zoneOutputOverrides = ref<Record<number, number[]>>({});
  const zoneToggleSeq: Record<number, number> = {};
  // bumped on every rollback, toggles from before it neither roll back nor report again
  const zoneRollbackGen: Record<number, number> = {};
  const holdTimers = new Map<number, ReturnType<typeof setTimeout>>();

  /**
   * Replaces the output list, used for WebSocket pushes and the reset on reconnect.
   *
   * @param {OwnToneOutput[]} next - New output list
   * @returns {void}
   */
  function applyOutputs(next: OwnToneOutput[]): void {
    outputs.value = next;
  }

  /**
   * Returns the output IDs assigned to a zone in the server state.
   *
   * @param {number} encoderIndex - One-based zone encoder index (1 to 3)
   * @returns {number[]} - Assigned output IDs
   */
  function serverZoneOutputIds(encoderIndex: number): number[] {
    return zonesStore.zones.find((z) => z.encoderIndex === encoderIndex)?.assignedOutputIds ?? [];
  }

  /**
   * Returns the output IDs to display for a zone: the optimistic list while a change is
   * pending, the server state otherwise.
   *
   * @param {number} encoderIndex - One-based zone encoder index (1 to 3)
   * @returns {number[]} - Assigned output IDs
   */
  function zoneOutputIds(encoderIndex: number): number[] {
    return zoneOutputOverrides.value[encoderIndex] ?? serverZoneOutputIds(encoderIndex);
  }

  /**
   * Returns whether an output is shown as assigned to a zone, including pending toggles.
   *
   * @param {number} encoderIndex - One-based zone encoder index (1 to 3)
   * @param {number} outputId - OwnTone output ID
   * @returns {boolean} - True when the output plays in that zone
   */
  function isZoneOutput(encoderIndex: number, outputId: number): boolean {
    return zoneOutputIds(encoderIndex).includes(outputId);
  }

  /**
   * Stops a running hold timer for a zone without touching its override.
   *
   * @param {number} encoderIndex - One-based zone encoder index (1 to 3)
   * @returns {void}
   */
  function clearHold(encoderIndex: number): void {
    const timer = holdTimers.get(encoderIndex);
    if (timer !== undefined) {
      clearTimeout(timer);
      holdTimers.delete(encoderIndex);
    }
  }

  /**
   * Drops the optimistic list of a zone so the server state shows again.
   *
   * @param {number} encoderIndex - One-based zone encoder index (1 to 3)
   * @returns {void}
   */
  function releaseOverride(encoderIndex: number): void {
    clearHold(encoderIndex);
    delete zoneOutputOverrides.value[encoderIndex];
  }

  /**
   * Shows the server-confirmed list of a zone until the next state push, or HOLD_RELEASE_MS.
   * Used when an older push arrived during the request and the response was discarded.
   *
   * @param {number} encoderIndex - One-based zone encoder index (1 to 3)
   * @param {number[]} confirmed - Assignment from the request's response
   * @returns {void}
   */
  function holdUntilNextState(encoderIndex: number, confirmed: number[]): void {
    clearHold(encoderIndex);
    zoneOutputOverrides.value[encoderIndex] = confirmed;
    holdTimers.set(
      encoderIndex,
      setTimeout(() => {
        releaseOverride(encoderIndex);
      }, HOLD_RELEASE_MS),
    );
  }

  watch(
    () => connection.appState,
    () => {
      for (const encoderIndex of [...holdTimers.keys()]) {
        releaseOverride(encoderIndex);
      }
    },
  );

  /**
   * Assigns a set of OwnTone output IDs to a zone via REST.
   * The server may strip IDs assigned elsewhere, or reject them with 409.
   *
   * @param {number} encoderIndex - One-based zone encoder index (1 to 3)
   * @param {number[]} outputIds - OwnTone output IDs to assign
   * @returns {Promise<ApiStateResult>} - Response state and whether it was applied
   */
  function setZoneOutputs(encoderIndex: number, outputIds: number[]): Promise<ApiStateResult> {
    return connection.apiState(apiPath`/zones/${encoderIndex}/outputs`, {
      method: 'PUT',
      body: { outputIds },
    });
  }

  const zoneOutputQueue = createSaveQueue<number, number[], ApiStateResult>(
    setZoneOutputs,
    (_prev, next) => next,
  );

  /**
   * Toggles one output's assignment to a zone. Applied optimistically; requests are serialized
   * per zone so rapid toggles never drop each other. On failure the zone rolls back to the
   * server state, queued toggles are dropped and the error is rethrown once, by the toggle
   * whose request failed.
   *
   * @param {number} encoderIndex - One-based zone encoder index (1 to 3)
   * @param {number} outputId - OwnTone output ID to toggle
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function toggleZoneOutput(encoderIndex: number, outputId: number): Promise<void> {
    const current = zoneOutputIds(encoderIndex);
    const adding = !current.includes(outputId);
    if (adding && current.length >= MAX_OUTPUT_IDS) {
      throw new Error(`A zone takes at most ${MAX_OUTPUT_IDS} speakers`);
    }
    const next = adding ? [...current, outputId] : current.filter((id) => id !== outputId);
    clearHold(encoderIndex);
    zoneOutputOverrides.value[encoderIndex] = next;
    const seq = (zoneToggleSeq[encoderIndex] ?? 0) + 1;
    zoneToggleSeq[encoderIndex] = seq;
    const gen = zoneRollbackGen[encoderIndex] ?? 0;

    let result: ApiStateResult;
    try {
      result = await zoneOutputQueue.push(encoderIndex, next, 0);
    } catch (err) {
      if ((zoneRollbackGen[encoderIndex] ?? 0) !== gen) {
        return;
      }
      zoneRollbackGen[encoderIndex] = gen + 1;
      zoneOutputQueue.cancel(encoderIndex, err);
      releaseOverride(encoderIndex);
      throw err;
    }

    // only the latest toggle releases the override, earlier ones would flash the old list
    if (zoneToggleSeq[encoderIndex] !== seq) {
      return;
    }
    const confirmed =
      result.state.zones.find((z) => z.encoderIndex === encoderIndex)?.assignedOutputIds ?? next;
    if (result.applied || sameIds(confirmed, serverZoneOutputIds(encoderIndex))) {
      releaseOverride(encoderIndex);
    } else {
      holdUntilNextState(encoderIndex, confirmed);
    }
  }

  /**
   * Marks an OwnTone output as ignored or visible via REST. Ignoring more than
   * MAX_OUTPUT_IDS outputs is rejected without a request.
   *
   * @param {number} outputId - OwnTone output ID
   * @param {boolean} ignored - True to hide the output from zone assignment
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function setOutputIgnored(outputId: number, ignored: boolean): Promise<void> {
    const ids = ignoredOutputIds.value;
    if (ignored && !ids.includes(outputId) && ids.length >= MAX_OUTPUT_IDS) {
      throw new Error(`At most ${MAX_OUTPUT_IDS} speakers can be ignored`);
    }
    await connection.apiState(apiPath`/speakers/${outputId}/ignored`, {
      method: 'PUT',
      body: { ignored },
    });
  }

  /**
   * Refetches the OwnTone output list. OwnTone discovers speakers continuously, so this does
   * not trigger a rescan; restarting discovery is the system store's reloadSpeakers.
   *
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function refreshOutputs(): Promise<void> {
    isRefreshing.value = true;
    try {
      outputs.value = await apiJson<OwnToneOutput[]>('/outputs/refresh', { method: 'POST' });
    } finally {
      isRefreshing.value = false;
    }
  }

  return {
    outputs,
    ignoredOutputIds,
    isRefreshing,
    visibleOutputs,
    applyOutputs,
    isZoneOutput,
    toggleZoneOutput,
    setOutputIgnored,
    refreshOutputs,
  };
});
