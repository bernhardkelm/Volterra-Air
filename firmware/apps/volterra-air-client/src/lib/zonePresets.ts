/** Knobs with a matrix on the device, one per zone. */
export const MAX_ZONES = 3;

/** A zone offered in the zone setup. */
export interface ZonePreset {
  id: string;
  name: string;
  /** ID of a predefined animation */
  iconId: string;
}

export const ZONE_PRESETS: readonly ZonePreset[] = [
  { id: 'living', name: 'Living Room', iconId: 'zone-1' },
  { id: 'kitchen', name: 'Kitchen', iconId: 'zone-2' },
  { id: 'bedroom', name: 'Bedroom', iconId: 'zone-3' },
  { id: 'bathroom', name: 'Bathroom', iconId: 'icon-bath' },
  { id: 'dining', name: 'Dining Room', iconId: 'icon-cutlery' },
  { id: 'office', name: 'Office', iconId: 'icon-desk' },
  { id: 'kids', name: 'Kids Room', iconId: 'icon-bear' },
  { id: 'hallway', name: 'Hallway', iconId: 'icon-door' },
  { id: 'garden', name: 'Garden', iconId: 'icon-tree' },
  { id: 'tv', name: 'TV Room', iconId: 'icon-tv' },
  { id: 'studio', name: 'Studio', iconId: 'icon-note' },
];

/** Icon of a zone without a preset */
export const OTHER_ZONE_ICON = 'icon-house';

/**
 * Returns the icon a zone shows. The matrix falls back to the icon of its knob in the same cases.
 *
 * @param {string | undefined} iconId - ID of the chosen animation, empty when none was chosen
 * @param {number} encoderIndex - Knob of the zone (1 to 3)
 * @param {ReadonlyArray<{ id: string }>} [library] - Known animations, empty while not loaded
 * @returns {string} - Chosen animation, that of the knob when it is unset or was deleted
 */
export function zoneIconId(
  iconId: string | undefined,
  encoderIndex: number,
  library: ReadonlyArray<{ id: string }> = [],
): string {
  const deleted = library.length > 0 && !library.some(({ id }) => id === iconId);
  return !iconId || deleted ? `zone-${encoderIndex}` : iconId;
}

const ICON_ID = /^(?:icon|zone)-/;

/**
 * Returns whether an animation is offered as the icon of a zone.
 *
 * @param {{ id: string; kind: string }} animation - Library entry
 * @returns {boolean} - True for the bundled icons and all own animations
 */
export function isZoneIcon(animation: { id: string; kind: string }): boolean {
  return animation.kind === 'custom' || ICON_ID.test(animation.id);
}
