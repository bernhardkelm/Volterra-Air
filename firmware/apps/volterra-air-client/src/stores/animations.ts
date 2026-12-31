import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { AnimationEntry } from '@volterra/types';
import { ApiError, api, apiJson, apiPath } from '@/lib/api.js';
import { createSaveQueue } from '@/lib/saveQueue.js';
import { useConnectionStore } from '@/stores/connection.js';

/** Fields of an animation that can be changed via PUT /api/animations/:id. */
export type AnimationPatch = Partial<Pick<AnimationEntry, 'name' | 'fps' | 'frames'>>;

/** Wait before the single retry of a save that failed without a client error. */
const SAVE_RETRY_DELAY_MS = 1_000;

/**
 * Returns whether a failed request may succeed when repeated: network errors, timeouts and
 * server errors. A 4xx answer would fail again with the same payload.
 *
 * @param {unknown} err - Caught error
 * @returns {boolean} - True when one retry is worthwhile
 */
function isRetriable(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 0 || err.status >= 500);
}

/**
 * Resolves after the given delay.
 *
 * @param {number} ms - Delay in milliseconds
 * @returns {Promise<void>} - Resolves once the delay has elapsed
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export const useAnimationsStore = defineStore('animations', () => {
  const connection = useConnectionStore();

  /** Predefined and custom animations, local edits applied optimistically */
  const animations = ref<AnimationEntry[]>([]);
  // ids whose latest save failed, cleared by the next successful save
  const failedSaveIds = ref(new Set<string>());
  /** ID of the animation open in the editor, null when none is selected */
  const selectedId = ref<string | null>(null);

  /** Entry of the selected animation, null when none is selected or it no longer exists */
  const selectedAnimation = computed<AnimationEntry | null>(
    () => animations.value.find((a) => a.id === selectedId.value) ?? null,
  );

  /**
   * Opens an animation in the editor, or closes the editor with null.
   *
   * @param {string | null} id - Animation ID to select
   * @returns {void}
   */
  function selectAnimation(id: string | null): void {
    selectedId.value = id;
  }

  /**
   * Replaces the local library with a server copy, from GET or a WebSocket push. Entries with
   * a queued or in-flight save keep their local optimistic copy, the save response replaces it.
   *
   * @param {AnimationEntry[]} library - Full library as sent by the server
   * @returns {void}
   */
  function applyLibrary(library: AnimationEntry[]): void {
    animations.value = library.map((entry) =>
      animationQueue.busy(entry.id)
        ? (animations.value.find((a) => a.id === entry.id) ?? entry)
        : entry,
    );
    for (const id of failedSaveIds.value) {
      if (!library.some((entry) => entry.id === id)) {
        failedSaveIds.value.delete(id);
      }
    }
  }

  /**
   * Loads the full animation library from the server, see applyLibrary.
   *
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function fetchAnimations(): Promise<void> {
    applyLibrary(await apiJson<AnimationEntry[]>('/animations'));
  }

  /**
   * Replaces a single entry in the local library, or appends it when it is not present.
   *
   * @param {AnimationEntry} entry - New or updated entry
   * @param {boolean} [append] - Append unknown entries instead of ignoring them
   * @returns {void}
   */
  function putLocal(entry: AnimationEntry, append = false): void {
    const i = animations.value.findIndex((a) => a.id === entry.id);
    if (i >= 0) {
      animations.value[i] = entry;
    } else if (append) {
      animations.value.push(entry);
    }
  }

  /**
   * Returns whether the latest save of an animation failed, so its shown state is not stored.
   *
   * @param {string} id - Animation ID
   * @returns {boolean} - True until a later save of this animation succeeds
   */
  function saveFailed(id: string): boolean {
    return failedSaveIds.value.has(id);
  }

  /**
   * Returns whether a save of an animation is queued or in flight. Not reactive, read it when
   * reacting to a library change.
   *
   * @param {string} id - Animation ID
   * @returns {boolean} - True while local edits of this animation are not yet persisted
   */
  function saveBusy(id: string): boolean {
    return animationQueue.busy(id);
  }

  /**
   * Creates an animation with the defaults of the server and adds it to the local library. The
   * server's library push follows and carries the same entry.
   *
   * @returns {Promise<AnimationEntry>} - The newly created animation entry
   */
  async function createAnimation(): Promise<AnimationEntry> {
    const entry = await apiJson<AnimationEntry>('/animations', {
      method: 'POST',
      body: {},
    });
    putLocal(entry, true);
    return entry;
  }

  /**
   * Sends one animation PUT.
   *
   * @param {string} id - Animation ID
   * @param {AnimationPatch} patch - Fields to update
   * @returns {Promise<AnimationEntry>} - The updated entry as returned by the server
   */
  function putAnimation(id: string, patch: AnimationPatch): Promise<AnimationEntry> {
    return apiJson<AnimationEntry>(apiPath`/animations/${id}`, { method: 'PUT', body: patch });
  }

  /**
   * Sends one merged animation patch, retrying once after network or server errors. The
   * response replaces the library entry, with any still-pending local edits re-applied on top
   * so newer edits are not visually reverted. A final failure marks the animation as unsaved.
   *
   * @param {string} id - Animation ID
   * @param {AnimationPatch} patch - Fields to update
   * @returns {Promise<AnimationEntry>} - The updated entry as returned by the server
   */
  async function sendAnimationPatch(id: string, patch: AnimationPatch): Promise<AnimationEntry> {
    let entry: AnimationEntry;
    try {
      entry = await putAnimation(id, patch).catch(async (err: unknown) => {
        if (!isRetriable(err)) {
          throw err;
        }
        await delay(SAVE_RETRY_DELAY_MS);
        return putAnimation(id, patch);
      });
    } catch (err) {
      failedSaveIds.value.add(id);
      // optimistic copy may now differ from the server, resync the library
      fetchAnimations().catch(connection.reportError);
      throw err;
    }
    failedSaveIds.value.delete(id);
    putLocal({ ...entry, ...animationQueue.pending(id) });
    return entry;
  }

  const animationQueue = createSaveQueue<string, AnimationPatch, AnimationEntry>(
    sendAnimationPatch,
    (prev, next) => ({ ...prev, ...next }),
  );

  /**
   * Queues a partial animation update. Applied to the local library immediately; saves are
   * debounced and serialized per animation (one PUT in flight, latest pending fields after it).
   *
   * @param {string} id - Animation ID to update
   * @param {AnimationPatch} patch - Fields to update
   * @param {number} [delayMs] - Debounce delay before the request is sent
   * @returns {Promise<AnimationEntry>} - Resolves with the saved entry once this patch is persisted
   */
  function updateAnimation(
    id: string,
    patch: AnimationPatch,
    delayMs = 250,
  ): Promise<AnimationEntry> {
    const current = animations.value.find((a) => a.id === id);
    if (current) {
      putLocal({ ...current, ...patch });
    }
    return animationQueue.push(id, patch, delayMs);
  }

  /**
   * Deletes an animation by ID (after any queued save) and removes it from the local library.
   *
   * @param {string} id - Animation ID to delete
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function deleteAnimation(id: string): Promise<void> {
    await animationQueue.flush(id);
    await api(apiPath`/animations/${id}`, { method: 'DELETE' });
    animations.value = animations.value.filter((a) => a.id !== id);
    failedSaveIds.value.delete(id);
  }

  /**
   * Duplicates an animation by ID (after any queued save) and adds the copy to the library.
   *
   * @param {string} id - Animation ID to duplicate
   * @returns {Promise<AnimationEntry>} - The newly created duplicate entry
   */
  async function duplicateAnimation(id: string): Promise<AnimationEntry> {
    await animationQueue.flush(id);
    const entry = await apiJson<AnimationEntry>(apiPath`/animations/${id}/duplicate`, {
      method: 'POST',
    });
    putLocal(entry, true);
    return entry;
  }

  /**
   * Sends a test-play request (after any queued save) to preview an animation on a zone.
   *
   * @param {string} id - Animation ID to preview
   * @param {number} zoneIndex - One-based zone encoder index to play on
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function testAnimation(id: string, zoneIndex: number): Promise<void> {
    await animationQueue.flush(id);
    await api(apiPath`/animations/${id}/test`, { method: 'POST', body: { zoneIndex } });
  }

  return {
    animations,
    selectedId,
    selectedAnimation,
    selectAnimation,
    applyLibrary,
    fetchAnimations,
    saveFailed,
    saveBusy,
    createAnimation,
    updateAnimation,
    deleteAnimation,
    duplicateAnimation,
    testAnimation,
  };
});
