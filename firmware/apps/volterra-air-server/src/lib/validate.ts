import type { WsClientMessage } from '@volterra/types';
import { isRecord } from './is-record.js';
import { isZoneIndex } from './zone-index.js';

/** Result of validating untrusted input: the cleaned value, or an error message. */
export type Validated<T> = { ok: true; value: T } | { ok: false; error: string };

/** Longest accepted zone name, in UTF-16 code units like the client's `maxlength`. */
const MAX_ZONE_NAME_LENGTH = 32;
/** Largest accepted list of output IDs per request, and of ignored output IDs in total. */
export const MAX_OUTPUT_IDS = 64;

/**
 * Validates a volume: a finite number within 0 to 100, rounded to an integer.
 * Shared by REST and WebSocket so both reject the same values.
 * @param {unknown} v - Untrusted value
 * @returns {Validated<number>} - Rounded volume, or an error if not a number in range
 */
export function parseVolume(v: unknown): Validated<number> {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) {
    return { ok: false, error: 'volume must be a number 0 to 100' };
  }
  return { ok: true, value: Math.round(v) };
}

/**
 * Validates an on/off value. Shared by REST and WebSocket.
 * @param {unknown} v - Untrusted value
 * @returns {Validated<boolean>} - The boolean, or an error
 */
export function parseEnabled(v: unknown): Validated<boolean> {
  return typeof v === 'boolean'
    ? { ok: true, value: v }
    : { ok: false, error: 'enabled must be a boolean' };
}

/**
 * Validates a zone name: a string that is non-empty and at most MAX_ZONE_NAME_LENGTH long once
 * trimmed.
 * @param {unknown} v - Untrusted value
 * @returns {Validated<string>} - Trimmed name, or an error
 */
export function parseZoneName(v: unknown): Validated<string> {
  if (typeof v !== 'string' || v.trim().length === 0) {
    return { ok: false, error: 'name must be a non-empty string' };
  }
  const name = v.trim();
  if (name.length > MAX_ZONE_NAME_LENGTH) {
    return { ok: false, error: `name must be at most ${MAX_ZONE_NAME_LENGTH} characters` };
  }
  return { ok: true, value: name };
}

/**
 * Returns whether a value is a usable OwnTone output ID, a safe integer.
 * @param {unknown} v - Untrusted value
 * @returns {boolean} - Whether v is a safe integer
 */
function isOutputId(v: unknown): v is number {
  return Number.isSafeInteger(v);
}

/**
 * Validates a list of output IDs: an array of at most MAX_OUTPUT_IDS safe integers.
 * @param {unknown} v - Untrusted value
 * @param {string} field - Field name for the error message
 * @returns {Validated<number[]>} - The IDs de-duplicated in original order, or an error
 */
export function parseOutputIds(v: unknown, field = 'outputIds'): Validated<number[]> {
  if (!Array.isArray(v) || !v.every(isOutputId)) {
    return { ok: false, error: `${field} must be an array of integers` };
  }
  if (v.length > MAX_OUTPUT_IDS) {
    return { ok: false, error: `${field} must contain at most ${MAX_OUTPUT_IDS} entries` };
  }
  return { ok: true, value: [...new Set(v)] };
}

/**
 * Validates that a zone index is well-formed and refers to a configured zone.
 * @param {unknown} zoneIndex - Untrusted zone index
 * @param {(zoneIndex: number) => boolean} zoneExists - Returns true if the zone is configured
 * @returns {Validated<number>} - The zone index, or an error
 */
function checkZone(
  zoneIndex: unknown,
  zoneExists: (zoneIndex: number) => boolean,
): Validated<number> {
  if (!isZoneIndex(zoneIndex)) {
    return { ok: false, error: 'zoneIndex must be an integer 1 to 3' };
  }
  if (!zoneExists(zoneIndex)) {
    return { ok: false, error: `Zone ${zoneIndex} does not exist` };
  }
  return { ok: true, value: zoneIndex };
}

/**
 * Validates a parsed WebSocket client message at runtime.
 * @param {unknown} msg - Parsed JSON from the client
 * @param {(zoneIndex: number) => boolean} zoneExists - Returns true if the zone is configured
 * @returns {Validated<WsClientMessage>} - Cleaned message (volumes rounded) or an error
 */
export function validateClientMessage(
  msg: unknown,
  zoneExists: (zoneIndex: number) => boolean,
): Validated<WsClientMessage> {
  if (!isRecord(msg)) {
    return { ok: false, error: 'Message must be a JSON object' };
  }

  switch (msg.type) {
    case 'setZoneVolume': {
      const zone = checkZone(msg.zoneIndex, zoneExists);
      if (!zone.ok) {
        return zone;
      }
      const volume = parseVolume(msg.volume);
      if (!volume.ok) {
        return volume;
      }
      return {
        ok: true,
        value: { type: 'setZoneVolume', zoneIndex: zone.value, volume: volume.value },
      };
    }
    case 'setZoneEnabled': {
      const zone = checkZone(msg.zoneIndex, zoneExists);
      if (!zone.ok) {
        return zone;
      }
      const enabled = parseEnabled(msg.enabled);
      if (!enabled.ok) {
        return enabled;
      }
      return {
        ok: true,
        value: { type: 'setZoneEnabled', zoneIndex: zone.value, enabled: enabled.value },
      };
    }
    case 'setMasterVolume': {
      const volume = parseVolume(msg.volume);
      if (!volume.ok) {
        return volume;
      }
      return { ok: true, value: { type: 'setMasterVolume', volume: volume.value } };
    }
    case 'setMasterEnabled': {
      const enabled = parseEnabled(msg.enabled);
      if (!enabled.ok) {
        return enabled;
      }
      return { ok: true, value: { type: 'setMasterEnabled', enabled: enabled.value } };
    }
    default:
      return { ok: false, error: 'Unknown message type' };
  }
}
