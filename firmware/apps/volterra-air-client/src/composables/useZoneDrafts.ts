import { computed, ref } from 'vue';
import type { Zone } from '@volterra/types';
import { MAX_ZONES, OTHER_ZONE_ICON, ZONE_PRESETS, zoneIconId } from '@/lib/zonePresets.js';
import type { ZonePreset } from '@/lib/zonePresets.js';

/** A zone while it is being set up. */
export interface ZoneDraft {
  /** ID of the preset it came from, or one of its own */
  id: string;
  /** Knob and matrix of the zone (1 to 3) */
  encoderIndex: number;
  name: string;
  iconId: string;
  /** False for a zone that exists on the device, it keeps its speakers */
  isNew: boolean;
}

/**
 * Turns an existing zone into a draft.
 *
 * @param {Zone} zone - Zone on the device
 * @param {ReadonlySet<string>} takenIds - IDs of other drafts, two zones can have the same name
 * @returns {ZoneDraft} - Draft with the values of the zone
 */
function fromZone(zone: Zone, takenIds: ReadonlySet<string>): ZoneDraft {
  const preset = ZONE_PRESETS.find(({ id, name }) => name === zone.name && !takenIds.has(id));
  return {
    id: preset?.id ?? `zone-${zone.encoderIndex}`,
    encoderIndex: zone.encoderIndex,
    name: zone.name,
    iconId: zoneIconId(zone.placeholderAnimation, zone.encoderIndex),
    isNew: false,
  };
}

/**
 * Holds the zones chosen in the zone setup, in the order of their knobs.
 *
 * @returns {object} - Zones and actions, see the members
 */
export function useZoneDrafts() {
  /** Chosen zones, sorted by knob */
  const zones = ref<ZoneDraft[]>([]);
  /** True when every knob has a zone */
  const isFull = computed(() => zones.value.length >= MAX_ZONES);
  let otherCount = 0;
  // a zone that is removed and chosen again returns with its name, icon and speakers
  const removed = new Map<string, ZoneDraft>();

  /**
   * Starts from the zones on the device.
   *
   * @param {Zone[]} current - Existing zones, empty on a new device
   * @returns {void}
   */
  function load(current: Zone[]): void {
    removed.clear();
    const takenIds = new Set<string>();
    zones.value = current.map((zone) => {
      const draft = fromZone(zone, takenIds);
      takenIds.add(draft.id);
      return draft;
    });
  }

  /**
   * Adds a zone on the first free knob, does nothing when all are taken.
   *
   * @param {ZonePreset} zone - ID, name and icon
   * @returns {void}
   */
  function add(zone: ZonePreset): void {
    const taken = new Set(zones.value.map(({ encoderIndex }) => encoderIndex));
    const free = Array.from({ length: MAX_ZONES }, (_, i) => i + 1).find((i) => !taken.has(i));
    if (free === undefined) {
      return;
    }
    const before = removed.get(zone.id);
    const draft =
      before !== undefined && !taken.has(before.encoderIndex)
        ? before
        : { ...zone, encoderIndex: free, isNew: true };
    zones.value = [...zones.value, draft].sort((a, b) => a.encoderIndex - b.encoderIndex);
  }

  /**
   * Removes a zone and frees its knob.
   *
   * @param {string} id - ID of the zone
   * @returns {void}
   */
  function remove(id: string): void {
    const zone = zones.value.find((candidate) => candidate.id === id);
    if (zone !== undefined) {
      removed.set(id, zone);
      zones.value = zones.value.filter((candidate) => candidate.id !== id);
    }
  }

  /**
   * Adds a zone, or removes it when it is chosen.
   *
   * @param {ZonePreset} preset - Tapped zone
   * @returns {void}
   */
  function toggle(preset: ZonePreset): void {
    if (zones.value.some(({ id }) => id === preset.id)) {
      remove(preset.id);
    } else {
      add(preset);
    }
  }

  /**
   * Adds a zone without a preset, its name is given on the next screen.
   *
   * @returns {void}
   */
  function addOther(): void {
    otherCount++;
    add({ id: `other-${otherCount}`, name: 'My Zone', iconId: OTHER_ZONE_ICON });
  }

  return { zones, isFull, load, toggle, addOther };
}
