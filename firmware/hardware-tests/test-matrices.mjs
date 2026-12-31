import i2c from 'i2c-bus';
import { DISPLAYS, hex } from './hardware-config.mjs';

// Zone 1 to 3 order, as in config/hardware.json
const ADDRESSES = DISPLAYS.map((d) => d.i2cAddress);
const CMD_OSCILLATOR_ON = 0x21;
const CMD_DISPLAY_ON = 0x81;
const CMD_BRIGHTNESS = 0xef;

/**
 * Right-rotates a byte by 1 bit, required by the matrix wiring on this PCB.
 *
 * @param {number} b - The byte value to rotate
 * @returns {number} - The byte right-rotated by one bit
 */
function mapByte(b) {
  return ((b >> 1) | (b << 7)) & 0xff;
}

/**
 * Resolves after the given delay.
 *
 * @param {number} ms - Delay in milliseconds
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Returns a zeroed 17-byte write buffer: register 0x00 followed by 16 bytes of display RAM.
 *
 * @returns {Buffer} - The blank buffer
 */
function createEmptyBuffer() {
  return Buffer.alloc(17, 0x00);
}

/**
 * Switches on the oscillator and display of one matrix at full brightness.
 *
 * @param {object} bus - Promisified i2c-bus instance
 * @param {number} address - I2C address of the matrix
 * @returns {Promise<void>}
 */
async function initMatrix(bus, address) {
  console.log(`[INIT] Initialising ${hex(address)}`);
  await bus.sendByte(address, CMD_OSCILLATOR_ON);
  await bus.sendByte(address, CMD_DISPLAY_ON);
  await bus.sendByte(address, CMD_BRIGHTNESS);
}

/**
 * Writes a raw display buffer to one matrix.
 *
 * @param {object} bus - Promisified i2c-bus instance
 * @param {number} address - I2C address of the matrix
 * @param {Buffer} buffer - 17-byte write buffer from createEmptyBuffer
 * @returns {Promise<void>}
 */
async function writeBuffer(bus, address, buffer) {
  await bus.i2cWrite(address, buffer.length, buffer);
}

/**
 * Lights every LED of one matrix.
 *
 * @param {object} bus - Promisified i2c-bus instance
 * @param {number} address - I2C address of the matrix
 * @returns {Promise<void>}
 */
async function allOn(bus, address) {
  const buffer = createEmptyBuffer();
  for (let row = 0; row < 8; row++) {
    buffer[1 + row * 2] = 0xff;
  }
  await writeBuffer(bus, address, buffer);
}

/**
 * Blanks one matrix.
 *
 * @param {object} bus - Promisified i2c-bus instance
 * @param {number} address - I2C address of the matrix
 * @returns {Promise<void>}
 */
async function allOff(bus, address) {
  await writeBuffer(bus, address, createEmptyBuffer());
}

/**
 * Lights one full row at a time on all matrices, 800 ms per row.
 *
 * @param {object} bus - Promisified i2c-bus instance
 * @param {number[]} addresses - I2C addresses of the matrices
 * @returns {Promise<void>}
 */
async function drawRows(bus, addresses) {
  console.log('[ROWS] Lighting rows one by one');
  for (let row = 0; row < 8; row++) {
    console.log(`[ROWS] Row ${row}`);
    const buffer = createEmptyBuffer();
    buffer[1 + row * 2] = 0xff;
    for (const addr of addresses) {
      await writeBuffer(bus, addr, buffer);
    }
    await sleep(800);
  }
}

/**
 * Lights one full column at a time on all matrices, 800 ms per column.
 *
 * @param {object} bus - Promisified i2c-bus instance
 * @param {number[]} addresses - I2C addresses of the matrices
 * @returns {Promise<void>}
 */
async function drawColumns(bus, addresses) {
  console.log('[COLUMNS] Lighting columns one by one');
  for (let col = 0; col < 8; col++) {
    console.log(`[COLUMNS] Column ${col}`);
    const buffer = createEmptyBuffer();
    const bit = mapByte(1 << col);
    for (let row = 0; row < 8; row++) {
      buffer[1 + row * 2] = bit;
    }
    for (const addr of addresses) {
      await writeBuffer(bus, addr, buffer);
    }
    await sleep(800);
  }
}

/**
 * Shows an 8-row bit pattern on all matrices.
 *
 * @param {object} bus - Promisified i2c-bus instance
 * @param {number[]} addresses - I2C addresses of the matrices
 * @param {number[]} pattern - One byte per row, bit 0 = column 0
 * @returns {Promise<void>}
 */
async function drawPattern(bus, addresses, pattern) {
  const buffer = createEmptyBuffer();
  for (let row = 0; row < 8; row++) {
    buffer[1 + row * 2] = mapByte(pattern[row]);
  }
  for (const addr of addresses) {
    await writeBuffer(bus, addr, buffer);
  }
}

/**
 * Applies an action to every matrix in sequence.
 *
 * @param {object} bus - Promisified i2c-bus instance
 * @param {(bus: object, address: number) => Promise<void>} action - Per-matrix action
 * @returns {Promise<void>}
 */
async function forEachMatrix(bus, action) {
  for (const addr of ADDRESSES) {
    await action(bus, addr);
  }
}

const SMILEY = [
  0b00111100, 0b01000010, 0b10100101, 0b10000001, 0b10100101, 0b10011001, 0b01000010, 0b00111100,
];

/**
 * Runs the full matrix test sequence and closes the bus.
 *
 * @returns {Promise<void>}
 */
async function run() {
  const bus = await i2c.openPromisified(1);
  console.log('[SYSTEM] Starting LED matrix test');

  await forEachMatrix(bus, initMatrix);

  console.log('[STEP 1] All LEDs ON');
  await forEachMatrix(bus, allOn);
  await sleep(2000);

  console.log('[STEP 2] Column sweep');
  await drawColumns(bus, ADDRESSES);

  console.log('[STEP 3] Row sweep');
  await drawRows(bus, ADDRESSES);

  console.log('[STEP 4] All LEDs ON');
  await forEachMatrix(bus, allOn);
  await sleep(2000);

  console.log('[STEP 5] Smiley');
  await drawPattern(bus, ADDRESSES, SMILEY);
  await sleep(3000);

  console.log('[STEP 6] All LEDs ON');
  await forEachMatrix(bus, allOn);
  await sleep(2000);

  console.log('[STEP 7] All LEDs OFF');
  await forEachMatrix(bus, allOff);

  await bus.close();
  console.log('[SYSTEM] Done');
}

run().catch(console.error);
