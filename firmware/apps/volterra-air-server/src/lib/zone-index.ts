/** Encoder indexes of the zones, each one has a knob and a matrix. */
export const ZONE_INDEXES = [1, 2, 3] as const;

export type ZoneIndex = (typeof ZONE_INDEXES)[number];

/**
 * Returns whether a value is a zone index, an integer 1 to 3.
 * @param {unknown} v - Untrusted value
 * @returns {boolean} - Whether v is a syntactically valid zone index
 */
export function isZoneIndex(v: unknown): v is ZoneIndex {
  return ZONE_INDEXES.some((index) => index === v);
}
