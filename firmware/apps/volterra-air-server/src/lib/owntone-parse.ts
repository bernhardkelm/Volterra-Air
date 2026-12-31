import type { OwnToneOutput } from '@volterra/types';
import { isRecord } from './is-record.js';

/**
 * Converts OwnTone's output ID to a number. OwnTone sends the 64-bit ID as a decimal string;
 * Number() is exact only up to 2^53, current IDs are around 1e14, so larger IDs are rejected
 * instead of silently addressing a different output.
 * @param {unknown} v - Raw ID, a decimal string or a number
 * @returns {number | null} - Numeric ID, or null when missing, malformed or above 2^53
 */
function parseOutputId(v: unknown): number | null {
  if (typeof v === 'string' && !/^\d+$/.test(v)) {
    return null;
  }
  const id = typeof v === 'string' ? Number(v) : v;
  return typeof id === 'number' && Number.isSafeInteger(id) && id >= 0 ? id : null;
}

/**
 * Validates one entry of GET /api/outputs. Requires id, name, type, selected and a finite
 * volume, any other field is dropped.
 * @param {unknown} raw - Untrusted entry from the outputs array
 * @returns {OwnToneOutput | string} - Parsed output, or the reason the entry was rejected
 */
export function parseOutput(raw: unknown): OwnToneOutput | string {
  if (!isRecord(raw)) {
    return 'entry is not an object';
  }
  const id = parseOutputId(raw.id);
  if (id === null) {
    return `invalid id ${JSON.stringify(raw.id)}`;
  }
  const { name, type, selected, volume } = raw;
  if (typeof name !== 'string' || typeof type !== 'string' || typeof selected !== 'boolean') {
    return `output ${id}: missing name, type or selected`;
  }
  if (typeof volume !== 'number' || !Number.isFinite(volume)) {
    return `output ${id}: invalid volume ${JSON.stringify(volume)}`;
  }
  return { id, name, type, selected, volume };
}

/**
 * Extracts the outputs array from a GET /api/outputs body.
 * @param {unknown} body - Parsed response body
 * @returns {unknown[] | null} - Raw entries, or null when the body has no outputs array
 */
export function outputEntries(body: unknown): unknown[] | null {
  return isRecord(body) && Array.isArray(body.outputs) ? body.outputs : null;
}
