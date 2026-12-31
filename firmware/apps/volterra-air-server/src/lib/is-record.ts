/**
 * Returns whether a value is a plain (non-array) object.
 * @param {unknown} v - Untrusted value
 * @returns {boolean} - True for non-null, non-array objects
 */
export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
