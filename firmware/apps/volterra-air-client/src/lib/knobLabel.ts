/**
 * Formats the number of a knob the way all screens show it.
 *
 * @param {number} encoderIndex - One-based encoder index of the knob
 * @returns {string} - Two digits, zero-padded
 */
export function knobLabel(encoderIndex: number): string {
  return String(encoderIndex).padStart(2, '0');
}
