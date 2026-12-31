import type { ZoneSetup, Zone } from '@volterra/types';

/**
 * Builds the zones of a zone setup, sorted by encoder index. A knob that already has a zone keeps
 * its intended volume, enabled flag and playing animation, any other zone starts enabled.
 * `volume` is left at 0, the caller recomputes it.
 * @param {ZoneSetup[]} wanted - Validated zones
 * @param {Zone[]} current - Zones before the setup
 * @param {number} defaultVolume - Intended volume of a new zone
 * @returns {Zone[]} - Zones that replace the current ones
 */
export function buildZones(wanted: ZoneSetup[], current: Zone[], defaultVolume: number): Zone[] {
  return [...wanted]
    .sort((a, b) => a.encoderIndex - b.encoderIndex)
    .map(({ encoderIndex, name, iconId, outputIds }) => {
      const existing = current.find((z) => z.encoderIndex === encoderIndex);
      const zone: Zone = {
        encoderIndex,
        name,
        assignedOutputIds: [...outputIds],
        enabled: existing?.enabled ?? true,
        volume: 0,
        intendedVolume: existing?.intendedVolume ?? defaultVolume,
        placeholderAnimation: iconId,
      };
      if (existing?.playingAnimation !== undefined) {
        zone.playingAnimation = existing.playingAnimation;
      }
      return zone;
    });
}
