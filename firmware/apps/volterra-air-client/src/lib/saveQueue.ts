interface Waiter<R> {
  resolve: (result: R) => void;
  reject: (err: unknown) => void;
}

interface Slot<P, R> {
  payload: P | null;
  waiters: Waiter<R>[];
  timer: ReturnType<typeof setTimeout> | null;
  inFlight: Promise<void> | null;
}

/** Keyed, debounced request queue, see createSaveQueue. */
export interface SaveQueue<K, P, R> {
  /**
   * Merges a payload into the pending one for `key` and (re)starts the debounce.
   * Resolves with the result of the request that carried this payload.
   */
  push(key: K, payload: P, delayMs: number): Promise<R>;
  /**
   * Sends any pending payload for `key` now, including one still in its debounce, and waits
   * until nothing is queued or in flight. Resolves even when a request fails.
   */
  flush(key: K): Promise<void>;
  /** Drops the not-yet-sent payload for `key`, rejecting its waiters with `reason`. */
  cancel(key: K, reason: unknown): void;
  /** The merged payload for `key` that has not been sent yet, or null. */
  pending(key: K): P | null;
  /** True while a payload for `key` is pending or a request is in flight. */
  busy(key: K): boolean;
}

/**
 * Creates a per-key save queue: at most one request in flight per key, with all payloads pushed
 * meanwhile merged and sent as a single follow-up once the in-flight request completes.
 *
 * @param {(key: K, payload: P) => Promise<R>} send - Performs the request for one merged payload
 * @param {(prev: P | null, next: P) => P} merge - Combines a pending payload with a newer one
 * @returns {SaveQueue<K, P, R>} - Queue instance
 */
export function createSaveQueue<K, P, R>(
  send: (key: K, payload: P) => Promise<R>,
  merge: (prev: P | null, next: P) => P,
): SaveQueue<K, P, R> {
  const slots = new Map<K, Slot<P, R>>();

  /**
   * Returns the slot for a key, creating it on first use.
   *
   * @param {K} key - Queue key
   * @returns {Slot<P, R>} - Slot
   */
  function slotFor(key: K): Slot<P, R> {
    let slot = slots.get(key);
    if (!slot) {
      slot = { payload: null, waiters: [], timer: null, inFlight: null };
      slots.set(key, slot);
    }
    return slot;
  }

  /**
   * Starts the request for the pending payload unless one is already in flight.
   * When it settles, a payload that arrived meanwhile is sent next (if its debounce has elapsed).
   *
   * @param {K} key - Queue key
   * @param {Slot<P, R>} slot - Slot for the key
   * @returns {void}
   */
  function drain(key: K, slot: Slot<P, R>): void {
    if (slot.inFlight !== null || slot.payload === null) {
      return;
    }
    const payload = slot.payload;
    const waiters = slot.waiters;
    slot.payload = null;
    slot.waiters = [];
    let request: Promise<R>;
    try {
      request = send(key, payload);
    } catch (err) {
      request = Promise.reject(err);
    }
    slot.inFlight = request
      .then(
        (result) => {
          for (const w of waiters) {
            w.resolve(result);
          }
        },
        (err: unknown) => {
          for (const w of waiters) {
            w.reject(err);
          }
        },
      )
      .finally(() => {
        slot.inFlight = null;
        if (slot.timer === null) {
          if (slot.payload !== null) {
            drain(key, slot);
          } else {
            slots.delete(key);
          }
        }
      });
  }

  return {
    push(key, payload, delayMs) {
      const slot = slotFor(key);
      slot.payload = merge(slot.payload, payload);
      const result = new Promise<R>((resolve, reject) => {
        slot.waiters.push({ resolve, reject });
      });
      if (slot.timer !== null) {
        clearTimeout(slot.timer);
      }
      slot.timer = setTimeout(() => {
        slot.timer = null;
        drain(key, slot);
      }, delayMs);
      return result;
    },

    async flush(key) {
      // re-read the slot each round, payloads pushed while waiting may restart a debounce
      for (let slot = slots.get(key); slot; slot = slots.get(key)) {
        if (slot.timer !== null) {
          clearTimeout(slot.timer);
          slot.timer = null;
        }
        drain(key, slot);
        if (slot.inFlight === null) {
          slots.delete(key);
          return;
        }
        await slot.inFlight;
      }
    },

    cancel(key, reason) {
      const slot = slots.get(key);
      if (!slot) {
        return;
      }
      if (slot.timer !== null) {
        clearTimeout(slot.timer);
        slot.timer = null;
      }
      for (const w of slot.waiters) {
        w.reject(reason);
      }
      slot.payload = null;
      slot.waiters = [];
      if (slot.inFlight === null) {
        slots.delete(key);
      }
    },

    pending(key) {
      return slots.get(key)?.payload ?? null;
    },

    busy(key) {
      return slots.has(key);
    },
  };
}
