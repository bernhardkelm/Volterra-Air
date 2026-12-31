import type { AppState, Zone } from '@volterra/types';
import { isRecord } from './is-record.js';
import { MAX_OUTPUT_IDS, parseZoneName } from './validate.js';
import type { Validated } from './validate.js';
import { isZoneIndex } from './zone-index.js';

/** Values of a new device, also used whenever a persisted field is missing or invalid. */
export const STATE_DEFAULTS = {
  masterVolume: 80,
  masterEnabled: false,
  ledBrightness: 15,
  intendedVolume: 30,
  dailyUpdateCheck: true,
  testVersions: false,
} as const;

/**
 * Returns the value if it is a boolean, otherwise the fallback.
 * @param {unknown} v - Untrusted value
 * @param {boolean} fallback - Value used when v is not a boolean
 * @returns {boolean} - Validated boolean
 */
function boolOr(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

/**
 * Returns the value rounded to an integer if it is a finite number inside [min, max],
 * otherwise the fallback.
 * @param {unknown} v - Untrusted value
 * @param {number} min - Inclusive lower bound
 * @param {number} max - Inclusive upper bound
 * @param {number} fallback - Value used when v is invalid or out of range
 * @returns {number} - Validated integer
 */
function rangeOr(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
    ? Math.round(v)
    : fallback;
}

/**
 * Returns the safe integers of an array, de-duplicated and truncated to MAX_OUTPUT_IDS
 * (the REST limit), or no IDs when the value is not an array.
 * @param {unknown} v - Untrusted value
 * @param {string} label - Field name for the truncation warning
 * @returns {number[]} - Validated, de-duplicated IDs
 */
function parseIds(v: unknown, label: string): number[] {
  if (!Array.isArray(v)) {
    return [];
  }
  const ids = [...new Set(v.filter((id): id is number => Number.isSafeInteger(id)))];
  if (ids.length > MAX_OUTPUT_IDS) {
    console.warn(`state.json: ${label} has ${ids.length} IDs, keeping the first ${MAX_OUTPUT_IDS}`);
    return ids.slice(0, MAX_OUTPUT_IDS);
  }
  return ids;
}

/**
 * Returns the value if it is a string, otherwise undefined.
 * @param {unknown} v - Untrusted value
 * @returns {string | undefined} - The string, or undefined
 */
function optionalString(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}

/**
 * Validates one persisted zone. Without a valid encoder index and name there is no zone, every
 * other field falls back to its default on its own. `volume` is left at 0, the caller recomputes
 * it from intendedVolume and master state.
 * @param {unknown} saved - Persisted zone entry
 * @returns {Validated<Zone>} - Validated zone, or the reason to drop the entry
 */
function parseZone(saved: unknown): Validated<Zone> {
  if (!isRecord(saved)) {
    return { ok: false, error: 'not an object' };
  }
  const { encoderIndex } = saved;
  if (!isZoneIndex(encoderIndex)) {
    return { ok: false, error: 'encoderIndex must be an integer 1 to 3' };
  }
  const name = parseZoneName(saved.name);
  if (!name.ok) {
    return name;
  }
  const zone: Zone = {
    encoderIndex,
    name: name.value,
    assignedOutputIds: parseIds(saved.assignedOutputIds, `zone ${encoderIndex} assignedOutputIds`),
    enabled: boolOr(saved.enabled, false),
    intendedVolume: rangeOr(saved.intendedVolume, 0, 100, STATE_DEFAULTS.intendedVolume),
    volume: 0,
  };
  const playing = optionalString(saved.playingAnimation);
  if (playing !== undefined) {
    zone.playingAnimation = playing;
  }
  const placeholder = optionalString(saved.placeholderAnimation);
  if (placeholder !== undefined) {
    zone.placeholderAnimation = placeholder;
  }
  return { ok: true, value: zone };
}

/**
 * Validates the persisted zones and sorts them by encoder index. Invalid entries are dropped with
 * a warning, of two entries with the same encoder index the first one wins.
 * @param {unknown} saved - Persisted zone list
 * @returns {Zone[]} - Valid zones, empty when the value is not an array
 */
function parseZones(saved: unknown): Zone[] {
  if (!Array.isArray(saved)) {
    return [];
  }
  const zones = new Map<number, Zone>();
  saved.forEach((entry: unknown, i) => {
    const zone = parseZone(entry);
    if (!zone.ok) {
      console.warn(`state.json: dropping zone at index ${i}: ${zone.error}`);
      return;
    }
    const { encoderIndex } = zone.value;
    if (zones.has(encoderIndex)) {
      console.warn(`state.json: dropping zone at index ${i}: duplicate encoderIndex`);
      return;
    }
    zones.set(encoderIndex, zone.value);
  });
  return [...zones.values()].sort((a, b) => a.encoderIndex - b.encoderIndex);
}

/**
 * Validates parsed state.json content. Anything that is not the expected type or range falls back
 * to its default instead of being trusted.
 * @param {unknown} saved - Parsed state.json content, or null when absent or unreadable
 * @returns {AppState} - Validated state, zone `volume` fields still to be computed
 */
export function reconcileState(saved: unknown): AppState {
  const root = isRecord(saved) ? saved : {};
  const zones = parseZones(root.zones);
  return {
    masterVolume: rangeOr(root.masterVolume, 0, 100, STATE_DEFAULTS.masterVolume),
    masterEnabled: boolOr(root.masterEnabled, STATE_DEFAULTS.masterEnabled),
    zones,
    ignoredOutputIds: parseIds(root.ignoredOutputIds, 'ignoredOutputIds'),
    ledBrightness: rangeOr(root.ledBrightness, 0, 15, STATE_DEFAULTS.ledBrightness),
    dailyUpdateCheck: boolOr(root.dailyUpdateCheck, STATE_DEFAULTS.dailyUpdateCheck),
    testVersions: boolOr(root.testVersions, STATE_DEFAULTS.testVersions),
    zonesReady: zones.length > 0,
  };
}
