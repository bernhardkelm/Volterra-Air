import type { RawData } from 'ws';

/**
 * Normalises the three possible RawData shapes from the 'ws' library into a UTF-8 string.
 * @param {RawData} raw - Data as Buffer, ArrayBuffer, or Buffer[] (fragmented message)
 * @returns {string} - UTF-8 decoded string
 */
export function rawToString(raw: RawData): string {
  if (Buffer.isBuffer(raw)) {
    return raw.toString('utf-8');
  }
  if (raw instanceof ArrayBuffer) {
    return Buffer.from(raw).toString('utf-8');
  }
  return Buffer.concat(raw).toString('utf-8');
}

/**
 * Creates a token bucket rate limiter. The bucket starts full, holds at most `burst` tokens and
 * refills continuously at `ratePerSecond`; each accepted call takes one token.
 * @param {number} ratePerSecond - Sustained number of accepted calls per second
 * @param {number} burst - Largest number of calls accepted back to back
 * @returns {() => boolean} - Returns true and takes a token if one is available, false otherwise
 */
export function createRateLimiter(ratePerSecond: number, burst: number): () => boolean {
  let tokens = burst;
  let last = performance.now();
  return () => {
    const now = performance.now();
    tokens = Math.min(burst, tokens + ((now - last) / 1000) * ratePerSecond);
    last = now;
    if (tokens < 1) {
      return false;
    }
    tokens -= 1;
    return true;
  };
}
