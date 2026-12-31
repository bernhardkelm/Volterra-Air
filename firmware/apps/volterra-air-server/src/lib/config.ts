import { readFileSync } from 'node:fs';
import { HARDWARE_CONFIG_PATH } from './data-paths.js';
import { isRecord } from './is-record.js';

const MIN_ZONE_ENCODER_INDEX = 1;
const MAX_ENCODER_INDEX = 3;
const MIN_BCM_PIN = 0;
const MAX_BCM_PIN = 27;
const MIN_I2C_ADDRESS = 0x08;
const MAX_I2C_ADDRESS = 0x77;

export interface EncoderPinDef {
  encoderIndex: number;
  clk: number;
  dt: number;
  sw: number;
}

interface DisplayDef {
  zoneIndex: number;
  i2cAddress: number;
}

interface HardwareConfig {
  encoders: EncoderPinDef[];
  displays: DisplayDef[];
}

/**
 * Returns whether a value is an integer inside the inclusive [min, max] range.
 * @param {unknown} v - Untrusted value
 * @param {number} min - Inclusive lower bound
 * @param {number} max - Inclusive upper bound
 * @returns {boolean} - True for integers within the range
 */
function isIntInRange(v: unknown, min: number, max: number): v is number {
  return Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
}

/**
 * Reads and parses a JSON config file.
 * @param {string} path - Config file path
 * @returns {unknown} - Parsed content
 * @throws {Error} If the file cannot be read (the original error, so callers can check `code`) or is not valid JSON
 */
function readJson(path: string): unknown {
  const raw = readFileSync(path, 'utf-8');
  try {
    return JSON.parse(raw) as unknown;
  } catch (err) {
    throw new Error(`Invalid JSON in ${path}: ${(err as Error).message}`);
  }
}

/**
 * Validates one encoder entry of hardware.json.
 * @param {unknown} e - Raw encoder entry
 * @param {number} i - Position in the encoders array, for error messages
 * @returns {EncoderPinDef} - Validated encoder definition with only the known fields
 */
function parseEncoder(e: unknown, i: number): EncoderPinDef {
  if (!isRecord(e)) {
    throw new Error(`hardware.json: encoder at index ${i} must be an object`);
  }
  const { encoderIndex, clk, dt, sw } = e;
  if (!isIntInRange(encoderIndex, 0, MAX_ENCODER_INDEX)) {
    throw new Error(
      `hardware.json: encoder at index ${i} has encoderIndex ${JSON.stringify(encoderIndex)}, must be an integer 0 (main) to ${MAX_ENCODER_INDEX}`,
    );
  }
  const pins = { clk, dt, sw };
  for (const [field, pin] of Object.entries(pins)) {
    if (!isIntInRange(pin, MIN_BCM_PIN, MAX_BCM_PIN)) {
      throw new Error(
        `hardware.json: encoder ${encoderIndex} ${field} pin ${JSON.stringify(pin)} must be a BCM pin ${MIN_BCM_PIN} to ${MAX_BCM_PIN}`,
      );
    }
  }
  return { encoderIndex, clk: clk as number, dt: dt as number, sw: sw as number };
}

/**
 * Validates one display entry of hardware.json.
 * @param {unknown} d - Raw display entry
 * @param {number} i - Position in the displays array, for error messages
 * @returns {DisplayDef} - Validated display definition with only the known fields
 */
function parseDisplay(d: unknown, i: number): DisplayDef {
  if (!isRecord(d)) {
    throw new Error(`hardware.json: display at index ${i} must be an object`);
  }
  const { zoneIndex, i2cAddress } = d;
  if (!isIntInRange(zoneIndex, MIN_ZONE_ENCODER_INDEX, MAX_ENCODER_INDEX)) {
    throw new Error(
      `hardware.json: display at index ${i} has zoneIndex ${JSON.stringify(zoneIndex)}, must be an integer ${MIN_ZONE_ENCODER_INDEX} to ${MAX_ENCODER_INDEX}`,
    );
  }
  if (!isIntInRange(i2cAddress, MIN_I2C_ADDRESS, MAX_I2C_ADDRESS)) {
    throw new Error(
      `hardware.json: display for zone ${zoneIndex} has i2cAddress ${JSON.stringify(i2cAddress)}, must be an integer 0x08 to 0x77`,
    );
  }
  return { zoneIndex, i2cAddress };
}

/**
 * Throws when a value occurs twice in a list.
 * @param {number[]} values - Values to check
 * @param {(v: number) => string} describe - Builds the error message for a duplicate
 * @returns {void}
 */
function assertUnique(values: number[], describe: (v: number) => string): void {
  const seen = new Set<number>();
  for (const v of values) {
    if (seen.has(v)) {
      throw new Error(describe(v));
    }
    seen.add(v);
  }
}

/**
 * Reads and validates hardware.json from firmware/config.
 * Throws on missing file, malformed JSON, out-of-range values, or duplicate encoder
 * indexes, zone indexes, GPIO pins or I2C addresses, so hardware misconfiguration surfaces
 * as a startup crash, not silent corruption.
 * @returns {HardwareConfig} - Validated hardware configuration
 */
export function loadHardwareConfig(): HardwareConfig {
  let parsed: unknown;
  try {
    parsed = readJson(HARDWARE_CONFIG_PATH);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(`hardware.json not found at ${HARDWARE_CONFIG_PATH}`);
    }
    throw err;
  }

  if (!isRecord(parsed) || !Array.isArray(parsed.encoders) || !Array.isArray(parsed.displays)) {
    throw new Error(`${HARDWARE_CONFIG_PATH} must have "encoders" and "displays" arrays`);
  }

  const encoders = (parsed.encoders as unknown[]).map(parseEncoder);
  const displays = (parsed.displays as unknown[]).map(parseDisplay);

  if (encoders.length === 0) {
    throw new Error(`${HARDWARE_CONFIG_PATH}: "encoders" must not be empty`);
  }
  if (displays.length === 0) {
    throw new Error(`${HARDWARE_CONFIG_PATH}: "displays" must not be empty`);
  }

  assertUnique(
    encoders.map((e) => e.encoderIndex),
    (v) => `hardware.json: duplicate encoderIndex ${v}`,
  );
  assertUnique(
    encoders.flatMap((e) => [e.clk, e.dt, e.sw]),
    (v) => `hardware.json: BCM pin ${v} is assigned more than once`,
  );
  assertUnique(
    displays.map((d) => d.zoneIndex),
    (v) => `hardware.json: duplicate display zoneIndex ${v}`,
  );
  assertUnique(
    displays.map((d) => d.i2cAddress),
    (v) => `hardware.json: I2C address 0x${v.toString(16)} is assigned more than once`,
  );

  return { encoders, displays };
}
