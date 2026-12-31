// Shared loader for config/hardware.json, so the tests use the same pins and addresses as the server
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HARDWARE_CONFIG_PATH = fileURLToPath(new URL('../config/hardware.json', import.meta.url));

/**
 * Reads config/hardware.json and checks that it holds encoder and display arrays.
 *
 * @returns {{ encoders: object[], displays: object[] }} - The parsed hardware config
 */
function loadHardwareConfig() {
  const cfg = JSON.parse(readFileSync(HARDWARE_CONFIG_PATH, 'utf-8'));
  if (!Array.isArray(cfg.encoders) || !Array.isArray(cfg.displays)) {
    throw new Error(`${HARDWARE_CONFIG_PATH}: expected "encoders" and "displays" arrays`);
  }
  return cfg;
}

const cfg = loadHardwareConfig();

/** Encoders sorted by encoderIndex (0 = main, 1 to 3 = zones): { encoderIndex, clk, dt, sw }[] */
export const ENCODERS = [...cfg.encoders].sort((a, b) => a.encoderIndex - b.encoderIndex);

/** Displays sorted by zoneIndex: { zoneIndex, i2cAddress }[] */
export const DISPLAYS = [...cfg.displays].sort((a, b) => a.zoneIndex - b.zoneIndex);

/**
 * Returns the I2C address of the matrix for a zone.
 *
 * @param {number} zoneIndex - Zone index, 1 to 3
 * @returns {number | undefined} - The address, or undefined if no display is configured
 */
export function matrixAddressForZone(zoneIndex) {
  return DISPLAYS.find((d) => d.zoneIndex === zoneIndex)?.i2cAddress;
}

/**
 * Formats an I2C address as 0xNN.
 *
 * @param {number} addr - I2C address
 * @returns {string} - Hex representation with 0x prefix
 */
export const hex = (addr) => `0x${addr.toString(16)}`;

console.log(
  '[CONFIG] Encoders:',
  ENCODERS.map((e) => `#${e.encoderIndex} clk=${e.clk} dt=${e.dt} sw=${e.sw}`).join(' | '),
);
console.log(
  '[CONFIG] Matrices:',
  DISPLAYS.map((d) => `zone ${d.zoneIndex}=${hex(d.i2cAddress)}`).join(' | '),
);
