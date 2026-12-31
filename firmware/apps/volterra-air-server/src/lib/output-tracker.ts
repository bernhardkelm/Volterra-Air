import type { OwnToneOutput } from '@volterra/types';

interface TrackedEntry {
  output: OwnToneOutput;
  unavailableSince: number | null; // null while present, else Date.now() of first disappearance
}

/**
 * Tracks OwnTone outputs across polls to detect transient disappearances.
 *
 * On each poll, call update() with the fresh output list. Outputs that were previously
 * seen but are now missing are kept in the merged result (marked available: false) until
 * staleWindowMs has elapsed. If they reappear within that window they are re-activated
 * automatically by the next sync pass. After the window expires, they are dropped.
 */
export class OutputTracker {
  private readonly tracked = new Map<number, TrackedEntry>();
  private readonly staleWindowMs: number;

  /**
   * Creates a tracker with an empty history.
   * @param {number} staleWindowMs - How long a missing output is kept, in ms
   */
  constructor(staleWindowMs: number) {
    this.staleWindowMs = staleWindowMs;
  }

  /**
   * Merges a fresh output list with previously tracked (possibly stale) outputs.
   * `merged` is the full list to broadcast (fresh outputs plus stale entries still inside
   * the window); `reappearedIds` lists outputs that were unavailable and are now back.
   * @param {OwnToneOutput[]} freshOutputs - Outputs returned by the current GET /api/outputs
   * @returns {{ merged: OwnToneOutput[]; reappearedIds: number[] }} - Merged list and reappeared IDs
   */
  update(freshOutputs: OwnToneOutput[]): { merged: OwnToneOutput[]; reappearedIds: number[] } {
    const now = Date.now();
    const freshIds = new Set(freshOutputs.map((o) => o.id));
    const reappearedIds: number[] = [];

    for (const output of freshOutputs) {
      const existing = this.tracked.get(output.id);
      if (typeof existing?.unavailableSince === 'number') {
        reappearedIds.push(output.id);
        console.log(`[OutputTracker] Output ${output.id} ("${output.name}") reappeared`);
      }
      this.tracked.set(output.id, { output, unavailableSince: null });
    }

    const merged: OwnToneOutput[] = freshOutputs.map((o) => ({ ...o, available: true }));

    for (const [id, entry] of this.tracked) {
      if (freshIds.has(id)) {
        continue;
      }

      if (entry.unavailableSince === null) {
        entry.unavailableSince = now;
        console.warn(`[OutputTracker] Output ${id} ("${entry.output.name}") went unavailable`);
      }

      if (now - entry.unavailableSince > this.staleWindowMs) {
        this.tracked.delete(id);
        console.log(
          `[OutputTracker] Output ${id} ("${entry.output.name}") expired from stale window`,
        );
        continue;
      }

      merged.push({ ...entry.output, selected: false, available: false });
    }

    return { merged, reappearedIds };
  }
}
