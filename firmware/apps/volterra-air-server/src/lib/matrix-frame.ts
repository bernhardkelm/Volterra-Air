import type { Zone } from '@volterra/types';

/**
 * Right-rotates a byte by 1 bit.
 * Required by the HT16K33 wiring on this PCB: column data is shifted one position
 * from what the chip expects, so every display byte must be pre-rotated before sending.
 *
 * @param {number} b - The byte value to rotate
 * @returns {number} - The byte right-rotated by one bit
 */
function mapByte(b: number): number {
  return ((b >> 1) | (b << 7)) & 0xff;
}

/**
 * Builds a volume bar frame for an enabled zone.
 * Pixels fill bottom-to-top, row by row, giving 64 discrete steps.
 *
 * @param {Zone} zone - Zone state; only volume is used
 * @returns {(0 | 1)[][]} - 8×8 binary frame with lit pixels representing the volume level
 */
export function buildVolumeFrame(zone: Zone): (0 | 1)[][] {
  const litPixels = Math.round((zone.volume / 100) * 64);
  const fullRows = Math.floor(litPixels / 8);
  const partialCols = litPixels % 8;
  const frame: (0 | 1)[][] = [];
  for (let row = 0; row < 8; row++) {
    const fromBottom = 7 - row;
    if (fromBottom < fullRows) {
      frame.push([1, 1, 1, 1, 1, 1, 1, 1]);
    } else if (fromBottom === fullRows && partialCols > 0) {
      frame.push([1, 1, 1, 1, 1, 1, 1, 1].map((_, c) => (c < partialCols ? 1 : 0)));
    } else {
      frame.push([0, 0, 0, 0, 0, 0, 0, 0]);
    }
  }
  return frame;
}

/**
 * Converts a binary 8×8 frame into a 16-byte HT16K33 display RAM buffer.
 * Each row becomes 2 bytes: the first holds the column bits (bit 7 = col 0),
 * pre-rotated via mapByte; the second is always 0.
 *
 * @param {(0 | 1)[][]} frame - 8 rows × 8 columns of 0/1 values
 * @returns {Buffer} - 16-byte buffer ready to write at HT16K33 register 0x00
 */
export function frameToBuffer(frame: (0 | 1)[][]): Buffer {
  const buf = Buffer.alloc(16, 0);
  for (let row = 0; row < 8; row++) {
    let byte = 0;
    for (let col = 0; col < 8; col++) {
      if (frame[row]?.[col]) {
        byte |= 1 << col;
      }
    }
    buf[row * 2] = mapByte(byte);
  }
  return buf;
}
