/**
 * Serialises asynchronous writes of a value: at most one write is in flight, and a value
 * pushed while one is running replaces any value still waiting behind it, so only the newest
 * value is written next and writes can never land out of order.
 */
export class LatestWinsQueue<T> {
  private readonly write: (value: T) => Promise<void>;
  private pending: { value: T } | null = null;
  private draining = false;
  private drained: Promise<void> = Promise.resolve();

  /**
   * Stores the write function; nothing is written before the first push().
   *
   * @param {(value: T) => Promise<void>} write - Writes one value; a rejection is swallowed
   */
  constructor(write: (value: T) => Promise<void>) {
    this.write = write;
  }

  /**
   * Queues a value, replacing any value not yet written, and starts draining if idle.
   *
   * @param {T} value - Value to write
   * @returns {Promise<void>} - Resolves once the queue is drained, never rejects
   */
  push(value: T): Promise<void> {
    this.pending = { value };
    if (!this.draining) {
      this.draining = true;
      this.drained = this.drain();
    }
    return this.drained;
  }

  /**
   * Returns a promise that resolves once no write is in flight or waiting.
   *
   * @returns {Promise<void>} - Resolves when the queue is drained, never rejects
   */
  idle(): Promise<void> {
    return this.drained;
  }

  /**
   * Writes pending values one after another until none is left.
   *
   * @returns {Promise<void>}
   */
  private async drain(): Promise<void> {
    while (this.pending) {
      const { value } = this.pending;
      this.pending = null;
      try {
        await this.write(value);
      } catch {
        // The write function owns error handling, a rejection must not stall the queue
      }
    }
    // Cleared in the same synchronous step as the final empty check, so no push() is lost
    this.draining = false;
  }
}
