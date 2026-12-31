import type { OwnToneOutput } from '@volterra/types';

const COMPUTER_NAME = /\b(?:macbook|imac|mac ?mini|mac ?studio|iphone|ipad)\b/i;
const LOCAL_TYPE = /^alsa$/i;

/**
 * Returns whether an output is most likely not a speaker the user wants to play on: a computer
 * that also accepts AirPlay, or the sound card of the device itself.
 *
 * @param {OwnToneOutput} output - Output to judge
 * @returns {boolean} - True when it should start switched off
 */
export function isUnlikelySpeaker(output: OwnToneOutput): boolean {
  return LOCAL_TYPE.test(output.type) || COMPUTER_NAME.test(output.name);
}

/**
 * Reduces a name to lower case letters and digits.
 *
 * @param {string} name - Name of a speaker or zone
 * @returns {string} - Comparable form
 */
function normalise(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/**
 * Finds the zone a speaker most likely stands in, by its name. With a single zone it is that one.
 *
 * @param {string} speakerName - Name of the speaker
 * @param {ReadonlyArray<{ encoderIndex: number; name: string }>} zones - Zones to choose from
 * @returns {number | null} - Encoder index of the zone, null when no name fits
 */
export function suggestZone(
  speakerName: string,
  zones: ReadonlyArray<{ encoderIndex: number; name: string }>,
): number | null {
  if (zones.length === 1) {
    return zones[0]?.encoderIndex ?? null;
  }
  const speaker = normalise(speakerName);
  const matches = zones
    .map((zone) => ({ encoderIndex: zone.encoderIndex, name: normalise(zone.name) }))
    .filter(({ name }) => name !== '' && speaker.includes(name))
    .sort((a, b) => b.name.length - a.name.length);
  return matches[0]?.encoderIndex ?? null;
}
