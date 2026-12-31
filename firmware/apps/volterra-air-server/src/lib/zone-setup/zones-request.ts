import type { ZoneSetup, ZoneSetupRequest } from '@volterra/types';
import { isRecord } from '../is-record.js';
import { parseOutputIds, parseZoneName } from '../validate.js';
import type { Validated } from '../validate.js';
import { isZoneIndex } from '../zone-index.js';

const MAX_ZONES = 3;

/**
 * Validates one zone of the zone setup.
 * @param {unknown} v - Untrusted value
 * @param {(id: string) => boolean} iconExists - Returns true if the animation library has the ID
 * @returns {Validated<ZoneSetup>} - Zone with a trimmed name and unique output IDs, or an error
 */
function parseZone(v: unknown, iconExists: (id: string) => boolean): Validated<ZoneSetup> {
  if (!isRecord(v)) {
    return { ok: false, error: 'each zone must be an object' };
  }
  const { encoderIndex, name, iconId, outputIds } = v;
  if (!isZoneIndex(encoderIndex)) {
    return { ok: false, error: 'encoderIndex must be an integer 1 to 3' };
  }
  const label = `Zone ${encoderIndex}`;
  const parsedName = parseZoneName(name);
  if (!parsedName.ok) {
    return { ok: false, error: `${label}: ${parsedName.error}` };
  }
  if (typeof iconId !== 'string') {
    return { ok: false, error: `${label}: iconId must be a string` };
  }
  if (!iconExists(iconId)) {
    return { ok: false, error: `${label}: icon '${iconId}' not found` };
  }
  const parsedIds = parseOutputIds(outputIds);
  if (!parsedIds.ok) {
    return { ok: false, error: `${label}: ${parsedIds.error}` };
  }
  return {
    ok: true,
    value: { encoderIndex, name: parsedName.value, iconId, outputIds: parsedIds.value },
  };
}

/**
 * Looks for a conflict between zones: a shared knob, a shared output or an ignored output.
 * @param {ZoneSetup[]} zones - Individually valid zones
 * @param {number[]} ignoredOutputIds - Output IDs to hide
 * @returns {string | null} - Error message, or null when the zones fit together
 */
function findConflict(zones: ZoneSetup[], ignoredOutputIds: number[]): string | null {
  const ignored = new Set(ignoredOutputIds);
  const usedKnobs = new Set<number>();
  const usedOutputs = new Set<number>();
  for (const { encoderIndex, outputIds } of zones) {
    if (usedKnobs.has(encoderIndex)) {
      return `encoderIndex ${encoderIndex} is used by more than one zone`;
    }
    usedKnobs.add(encoderIndex);
    for (const id of outputIds) {
      if (usedOutputs.has(id)) {
        return `Output ${id} is assigned to more than one zone`;
      }
      if (ignored.has(id)) {
        return `Output ${id} is assigned to a zone and ignored`;
      }
      usedOutputs.add(id);
    }
  }
  return null;
}

/**
 * Validates the body of PUT /api/zones.
 * @param {Record<string, unknown>} body - Untrusted request body
 * @param {(id: string) => boolean} iconExists - Returns true if the animation library has the ID
 * @returns {Validated<ZoneSetupRequest>} - Cleaned request, or an error
 */
export function parseZonesRequest(
  body: Record<string, unknown>,
  iconExists: (id: string) => boolean,
): Validated<ZoneSetupRequest> {
  const { zones, ignoredOutputIds } = body;
  if (!Array.isArray(zones) || zones.length === 0 || zones.length > MAX_ZONES) {
    return { ok: false, error: `zones must be an array of 1 to ${MAX_ZONES} zones` };
  }
  const ignored = parseOutputIds(ignoredOutputIds, 'ignoredOutputIds');
  if (!ignored.ok) {
    return ignored;
  }
  const parsed: ZoneSetup[] = [];
  for (const entry of zones as unknown[]) {
    const zone = parseZone(entry, iconExists);
    if (!zone.ok) {
      return zone;
    }
    parsed.push(zone.value);
  }
  const conflict = findConflict(parsed, ignored.value);
  if (conflict !== null) {
    return { ok: false, error: conflict };
  }
  return { ok: true, value: { zones: parsed, ignoredOutputIds: ignored.value } };
}
