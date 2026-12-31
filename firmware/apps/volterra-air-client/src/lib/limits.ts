// mirror the server's validate.ts, connect-request.ts and access-request.ts, requests outside these limits are rejected with 400

/** Longest accepted zone name after trimming, in UTF-16 code units like `maxlength`. */
export const MAX_ZONE_NAME_LENGTH = 32;
/** Most output IDs per zone assignment, and most ignored outputs in total. */
export const MAX_OUTPUT_IDS = 64;
/** Longest network name in bytes. */
export const MAX_SSID_BYTES = 32;
/** Length of a Wi-Fi password in bytes. */
export const MIN_WIFI_PASSWORD_BYTES = 8;
export const MAX_WIFI_PASSWORD_BYTES = 63;
/** A Wi-Fi key can also be given as 64 hex digits. */
export const RAW_WIFI_KEY = /^[0-9a-f]{64}$/i;
/** Accepted names for an SSH account. */
export const SSH_USER_NAME = /^[a-z][a-z0-9_-]{0,30}$/;
/** Length of an SSH password in characters. */
export const MIN_SSH_PASSWORD_LENGTH = 8;
export const MAX_SSH_PASSWORD_LENGTH = 128;

/**
 * Rounds a volume and clamps it to the accepted range of 0 to 100.
 *
 * @param {number} volume - Raw volume, may overshoot after a fast drag
 * @returns {number} - Integer volume within 0 to 100
 */
export function clampVolume(volume: number): number {
  return Math.min(100, Math.max(0, Math.round(volume)));
}
