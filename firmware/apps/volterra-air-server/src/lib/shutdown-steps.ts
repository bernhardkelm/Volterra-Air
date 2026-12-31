/**
 * Runs one shutdown step, logging (not propagating) any failure so later steps still run.
 *
 * @param {string} name - Step name for the log
 * @param {() => unknown} fn - Step to run, may return a promise
 * @returns {Promise<void>}
 */
export async function step(name: string, fn: () => unknown): Promise<void> {
  try {
    await fn();
  } catch (err) {
    console.error(`Shutdown: ${name} failed:`, err);
  }
}

/**
 * Settles with `promise`, or rejects once `ms` milliseconds have passed, whichever comes first.
 *
 * @param {Promise<void>} promise - Work to wait for
 * @param {number} ms - Upper bound in milliseconds
 * @returns {Promise<void>}
 */
export function bounded(promise: Promise<void>, ms: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => {
      reject(new Error(`timed out after ${ms} ms`));
    }, ms);
    promise.then(
      () => {
        clearTimeout(t);
        resolve();
      },
      (err: unknown) => {
        clearTimeout(t);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}
