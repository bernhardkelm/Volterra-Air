const BASE_DELAY_MS = 5_000;
const MAX_DELAY_MS = 5 * 60_000;

interface BackoffEntry {
  failures: number;
  retryAt: number;
}

/**
 * Per-output exponential back-off for OwnTone PUTs that keep failing (e.g. a HomePod that
 * rejects pairing). Delay doubles from 5 s up to 5 min and resets on the first success.
 */
export class OutputBackoff {
  private readonly entries = new Map<number, BackoffEntry>();

  /**
   * Returns whether the output is still inside its back-off window.
   * @param {number} id - OwnTone output ID
   * @param {number} now - Current time in ms
   * @returns {boolean} - Whether attempts for this output should be skipped for now
   */
  isBlocked(id: number, now: number = Date.now()): boolean {
    const entry = this.entries.get(id);
    return entry !== undefined && now < entry.retryAt;
  }

  /**
   * Records a failed attempt and extends the back-off window.
   * @param {number} id - OwnTone output ID
   * @param {number} now - Current time in ms
   * @returns {number} - Delay in ms until the next allowed attempt
   */
  recordFailure(id: number, now: number = Date.now()): number {
    const failures = (this.entries.get(id)?.failures ?? 0) + 1;
    const delay = Math.min(BASE_DELAY_MS * 2 ** (failures - 1), MAX_DELAY_MS);
    this.entries.set(id, { failures, retryAt: now + delay });
    return delay;
  }

  /**
   * Clears any back-off state after a successful attempt.
   * @param {number} id - OwnTone output ID
   * @returns {void}
   */
  recordSuccess(id: number): void {
    this.entries.delete(id);
  }
}
