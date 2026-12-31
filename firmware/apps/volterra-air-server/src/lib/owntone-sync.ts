import type { OwnToneOutput } from '@volterra/types';
import type { StateManager } from './state.js';
import type { OutputTracker } from './output-tracker.js';
import * as owntoneClient from './owntone-client.js';
import { computeDesiredOutputs } from './output-desired.js';
import type { DesiredOutput } from './output-desired.js';
import { OutputBackoff } from './output-backoff.js';

/** Coalescing window for state-change syncs (encoder spin, slider drag). */
const STATE_SYNC_DELAY_MS = 80;
/** Debounce window for OwnTone notifications and the periodic poll. */
const RECONCILE_DELAY_MS = 400;
/** How long stop() lets an in-flight request finish before aborting it. */
const STOP_GRACE_MS = 2_000;

interface OutputPatch {
  selected?: boolean;
  volume?: number;
}

interface FetchResult {
  live: OwnToneOutput[];
  merged: OwnToneOutput[];
}

/**
 * Computes the PUT needed to bring a live output to its desired state, or null if none.
 * Outputs that are not assigned to any zone (`want` undefined) are deselected if selected, on
 * every pass: the app owns output selection, so speakers picked in OwnTone's own UI and the
 * local ALSA output are switched off again.
 * Volume is only compared for outputs that should be playing; reconcile passes tolerate a
 * difference of 1 so OwnTone's internal relative-volume rounding cannot cause a PUT loop.
 * @param {OwnToneOutput} output - Live output from OwnTone
 * @param {DesiredOutput | undefined} want - Desired state, undefined when unassigned
 * @param {boolean} exactVolume - True to push any volume difference, false to allow 1
 * @returns {OutputPatch | null} - Patch to send, or null when the output already matches
 */
function diffOutput(
  output: OwnToneOutput,
  want: DesiredOutput | undefined,
  exactVolume: boolean,
): OutputPatch | null {
  if (!want?.selected) {
    return output.selected ? { selected: false } : null;
  }
  if (!output.selected) {
    return { selected: true, volume: want.volume };
  }
  const tolerance = exactVolume ? 0 : 1;
  return Math.abs(output.volume - want.volume) > tolerance ? { volume: want.volume } : null;
}

/**
 * Ranks patches so deselects run first (fast, stops sound immediately), then volume
 * changes, then selects (slow: OwnTone probes AirPlay devices).
 * @param {OutputPatch} patch - Patch to rank
 * @returns {number} - Lower runs earlier
 */
function patchOrder(patch: OutputPatch): number {
  if (patch.selected === false) {
    return 0;
  }
  if (patch.selected === undefined) {
    return 1;
  }
  return 2;
}

/**
 * Keeps OwnTone's outputs in line with application state.
 *
 * Every run fetches GET /api/outputs, updates the stale-speaker tracker, broadcasts the
 * merged list and then PUTs only the outputs that diverge from the desired state (see
 * computeDesiredOutputs). Runs are serialised: a request that arrives while a run is in
 * flight marks the runner dirty, and exactly one more run follows using the latest state.
 * Every GET, including refreshOutputs(), carries a sequence number and only the newest
 * finished one updates the tracker and is broadcast, so an older list never replaces a newer.
 *
 * Outputs that fail to select are put into an exponential back-off so a speaker that keeps
 * rejecting us is not hammered on every notification; the back-off is cleared when the
 * output's zone is (re-)activated so a user toggle always retries immediately.
 */
export class OutputSyncRunner {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private timerIsStateSync = false;
  private running = false;
  private dirty = false;
  private pendingExact = false;
  private abortCurrent = false;
  private stopped = false;
  private loopDone: Promise<void> | null = null;
  private stopPromise: Promise<void> | null = null;
  private fetchSeq = 0;
  private appliedSeq = 0;
  private latest: FetchResult = { live: [], merged: [] };
  private readonly controller = new AbortController();
  private readonly backoff = new OutputBackoff();
  private readonly warnedMissing = new Set<number>();
  private prevActiveIds = new Set<number>();

  /**
   * Creates a sync runner; nothing runs until a sync is requested.
   * @param {StateManager} state - Application state manager, read on every run
   * @param {OutputTracker} tracker - Stale speaker tracker
   * @param {(outputs: OwnToneOutput[]) => void} broadcastOutputs - Pushes outputs to clients
   */
  constructor(
    private readonly state: StateManager,
    private readonly tracker: OutputTracker,
    private readonly broadcastOutputs: (outputs: OwnToneOutput[]) => void,
  ) {}

  /**
   * Requests a sync after a state change. Coalesces bursts within STATE_SYNC_DELAY_MS.
   * @returns {void}
   */
  requestStateSync(): void {
    this.schedule(true, STATE_SYNC_DELAY_MS);
  }

  /**
   * Requests a reconcile pass after an OwnTone notification or poll tick. Debounced by
   * RECONCILE_DELAY_MS.
   * @returns {void}
   */
  requestReconcile(): void {
    this.schedule(false, RECONCILE_DELAY_MS);
  }

  /**
   * Cancels any pending debounce and syncs immediately. If a run is in flight it stops
   * before its next PUT and is followed by a run with the latest state. Used when master
   * turns off so a queued select can never re-enable speakers.
   * @returns {void}
   */
  syncNow(): void {
    this.clearTimer();
    if (this.running) {
      this.abortCurrent = true;
    }
    this.trigger(true);
  }

  /**
   * Fetches, tracks and broadcasts the output list without reconciling. Runs alongside a
   * sync pass instead of waiting behind a slow select PUT; sequencing keeps the result newest.
   * @returns {Promise<OwnToneOutput[]>} - Merged output list including stale entries
   */
  async refreshOutputs(): Promise<OwnToneOutput[]> {
    if (this.stopped) {
      throw new Error('OwnTone sync stopped');
    }
    return (await this.fetchAndTrack()).merged;
  }

  /**
   * Cancels pending work and prevents further runs (shutdown). Resolves once the running
   * loop has finished: an in-flight request gets `graceMs` to complete, then it is aborted.
   * Safe to call more than once, later calls return the first call's promise.
   * @param {number} graceMs - How long an in-flight request may run before it is aborted
   * @returns {Promise<void>}
   */
  stop(graceMs: number = STOP_GRACE_MS): Promise<void> {
    if (this.stopPromise !== null) {
      return this.stopPromise;
    }
    this.stopped = true;
    this.abortCurrent = true;
    this.clearTimer();
    this.stopPromise = this.waitForLoop(graceMs);
    return this.stopPromise;
  }

  /**
   * Waits for the running loop, aborting its in-flight request once `graceMs` has passed.
   * @param {number} graceMs - Grace period before the abort
   * @returns {Promise<void>}
   */
  private async waitForLoop(graceMs: number): Promise<void> {
    const loop = this.loopDone;
    if (loop === null) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const graceOver = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => {
        resolve('timeout');
      }, graceMs);
    });
    const result = await Promise.race([loop.then(() => 'done' as const), graceOver]);
    clearTimeout(timer);
    if (result === 'timeout') {
      this.controller.abort();
      await loop;
    }
  }

  /**
   * Cancels the pending debounce timer, if any.
   * @returns {void}
   */
  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /**
   * Arms the debounce timer. A pending state sync is kept as is, since it covers
   * everything a reconcile would do; a pending reconcile is replaced.
   * @param {boolean} isStateSync - True for a state-change sync with exact volume matching
   * @param {number} delayMs - Delay before the run starts
   * @returns {void}
   */
  private schedule(isStateSync: boolean, delayMs: number): void {
    if (this.stopped) {
      return;
    }
    if (this.timer !== null) {
      if (this.timerIsStateSync) {
        return;
      }
      this.clearTimer();
    }
    this.timerIsStateSync = isStateSync;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.trigger(isStateSync);
    }, delayMs);
  }

  /**
   * Starts the run loop, or marks it dirty when a run is already in flight.
   * @param {boolean} exactVolume - True to push any volume difference
   * @returns {void}
   */
  private trigger(exactVolume: boolean): void {
    if (this.stopped) {
      return;
    }
    if (this.running) {
      this.dirty = true;
      this.pendingExact ||= exactVolume;
      return;
    }
    this.loopDone = this.loop(exactVolume).catch((err: unknown) => {
      console.error('OwnTone sync loop error:', err);
    });
  }

  /**
   * Runs sync passes until no further request arrived during the last one.
   * @param {boolean} exactVolume - Volume matching mode for the first pass
   * @returns {Promise<void>}
   */
  private async loop(exactVolume: boolean): Promise<void> {
    this.running = true;
    let exact = exactVolume;
    try {
      for (;;) {
        this.dirty = false;
        this.pendingExact = false;
        this.abortCurrent = false;
        try {
          await this.runOnce(exact);
        } catch (err) {
          console.warn('OwnTone sync failed:', err instanceof Error ? err.message : err);
        }
        if (!this.dirty || this.stopped) {
          break;
        }
        exact = this.pendingExact;
      }
    } finally {
      this.running = false;
    }
  }

  /**
   * Fetches the outputs and, unless a GET started later has already finished, updates the
   * tracker and broadcasts the merged list. A superseded GET returns the newer result.
   * @returns {Promise<FetchResult>} - Newest live and merged output lists
   */
  private async fetchAndTrack(): Promise<FetchResult> {
    const seq = ++this.fetchSeq;
    const live = await owntoneClient.getOutputs(this.controller.signal);
    if (seq < this.appliedSeq) {
      return this.latest;
    }
    this.appliedSeq = seq;
    const { merged, reappearedIds } = this.tracker.update(live);
    if (reappearedIds.length > 0) {
      console.log(`[OutputTracker] Re-syncing ${reappearedIds.length} reappeared output(s)`);
    }
    this.broadcastOutputs(merged);
    this.latest = { live, merged };
    return this.latest;
  }

  /**
   * Performs one sync pass: fetch, track, broadcast, then PUT the diverging outputs.
   * @param {boolean} exactVolume - True to push any volume difference
   * @returns {Promise<void>}
   */
  private async runOnce(exactVolume: boolean): Promise<void> {
    const { live } = await this.fetchAndTrack();
    if (this.abortCurrent) {
      return;
    }

    const desired = computeDesiredOutputs(this.state.getState());
    this.resetBackoffForNewlyActive(desired);
    this.warnMissing(desired, live);

    const work: { output: OwnToneOutput; patch: OutputPatch }[] = [];
    for (const output of live) {
      const patch = diffOutput(output, desired.get(output.id), exactVolume);
      if (patch === null) {
        continue;
      }
      if (patch.selected === true && this.backoff.isBlocked(output.id)) {
        continue;
      }
      work.push({ output, patch });
    }
    work.sort((a, b) => patchOrder(a.patch) - patchOrder(b.patch));

    for (const { output, patch } of work) {
      if (this.abortCurrent) {
        return;
      }
      await this.applyPatch(output, patch);
    }
  }

  /**
   * Sends one PUT, logging failures per output instead of aborting the whole run.
   * @param {OwnToneOutput} output - Target output
   * @param {OutputPatch} patch - Fields to change
   * @returns {Promise<void>}
   */
  private async applyPatch(output: OwnToneOutput, patch: OutputPatch): Promise<void> {
    try {
      await owntoneClient.setOutput(output.id, patch, this.controller.signal);
      this.backoff.recordSuccess(output.id);
    } catch (err) {
      if (this.controller.signal.aborted) {
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      const label = `output ${output.id} ("${output.name}")`;
      if (patch.selected === true) {
        const delay = this.backoff.recordFailure(output.id);
        const retryS = Math.round(delay / 1000);
        console.warn(`OwnTone: selecting ${label} failed, retry in ${retryS} s: ${msg}`);
      } else {
        console.warn(`OwnTone: updating ${label} failed: ${msg}`);
      }
    }
  }

  /**
   * Clears back-off for outputs that just became active so a user toggle retries at once.
   * @param {Map<number, DesiredOutput>} desired - Desired output state
   * @returns {void}
   */
  private resetBackoffForNewlyActive(desired: Map<number, DesiredOutput>): void {
    const active = new Set<number>();
    for (const [id, want] of desired) {
      if (!want.selected) {
        continue;
      }
      active.add(id);
      if (!this.prevActiveIds.has(id)) {
        this.backoff.recordSuccess(id);
      }
    }
    this.prevActiveIds = active;
  }

  /**
   * Logs once per ID when an assigned output is not known to OwnTone.
   * @param {Map<number, DesiredOutput>} desired - Desired output state, keys are assigned IDs
   * @param {OwnToneOutput[]} live - Outputs currently reported by OwnTone
   * @returns {void}
   */
  private warnMissing(desired: Map<number, DesiredOutput>, live: OwnToneOutput[]): void {
    const liveIds = new Set(live.map((o) => o.id));
    for (const id of this.warnedMissing) {
      if (liveIds.has(id) || !desired.has(id)) {
        this.warnedMissing.delete(id);
      }
    }
    for (const id of desired.keys()) {
      if (!liveIds.has(id) && !this.warnedMissing.has(id)) {
        this.warnedMissing.add(id);
        console.warn(`OwnTone: assigned output ${id} is not currently known to OwnTone`);
      }
    }
  }
}

/**
 * Deselects all currently-selected OwnTone outputs. Used on server shutdown so OwnTone
 * stops routing audio to all speakers before the process exits. Each PUT is independent:
 * one failing speaker does not prevent the others from being deselected.
 * @returns {Promise<void>}
 */
export async function deselectAllOutputs(): Promise<void> {
  const outputs = await owntoneClient.getOutputs();
  const selected = outputs.filter((o) => o.selected);
  const results = await Promise.allSettled(
    selected.map((o) => owntoneClient.setOutput(o.id, { selected: false })),
  );
  results.forEach((r, i) => {
    if (r.status === 'rejected') {
      const o = selected[i];
      const msg = r.reason instanceof Error ? r.reason.message : String(r.reason);
      console.warn(`OwnTone: deselecting output ${o?.id} ("${o?.name}") failed: ${msg}`);
    }
  });
}
