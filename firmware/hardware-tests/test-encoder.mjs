import i2c from 'i2c-bus';
import { spawn } from 'child_process';
import { ENCODERS, matrixAddressForZone, hex } from './hardware-config.mjs';

// Usage: node test-encoder.mjs [encoderIndex]   (0 = main, 1 to 3 = zones; default 1)
// The zone's own matrix is used; the main encoder drives the zone 1 matrix.
const ENCODER_INDEX = Number(process.argv[2] ?? 1);
const ENCODER = ENCODERS.find((e) => e.encoderIndex === ENCODER_INDEX);
if (!ENCODER) {
  throw new Error(`hardware.json has no encoder with encoderIndex ${ENCODER_INDEX}`);
}
const ADDRESS = matrixAddressForZone(ENCODER_INDEX === 0 ? 1 : ENCODER_INDEX);
if (ADDRESS === undefined) {
  throw new Error(`hardware.json has no display for encoder ${ENCODER_INDEX}`);
}
const { clk: CLK_PIN, dt: DT_PIN, sw: SW_PIN } = ENCODER;
const CMD_OSCILLATOR_ON = 0x21;
const CMD_DISPLAY_ON = 0x81;
const CMD_BRIGHTNESS = 0xef;

let level = 0;
let lastDt = 1;
let lastClk = 1;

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
 * Returns a zeroed 17-byte write buffer: register 0x00 followed by 16 bytes of display RAM.
 *
 * @returns {Buffer} - The blank buffer
 */
function createEmptyBuffer() {
  return Buffer.alloc(17, 0x00);
}

/**
 * Lights the first lvl rows of the test matrix.
 *
 * @param {object} bus - Promisified i2c-bus instance
 * @param {number} lvl - Number of lit rows, 0 to 8
 * @returns {Promise<void>}
 */
async function writeLevel(bus, lvl) {
  const buf = createEmptyBuffer();
  for (let row = 0; row < 8; row++) {
    buf[1 + row * 2] = row < lvl ? mapByte(0xff) : 0x00;
  }
  await bus.i2cWrite(ADDRESS, buf.length, buf);
}

/**
 * Switches on the oscillator and display of one matrix at full brightness.
 *
 * @param {object} bus - Promisified i2c-bus instance
 * @param {number} address - I2C address of the matrix
 * @returns {Promise<void>}
 */
async function initMatrix(bus, address) {
  await bus.sendByte(address, CMD_OSCILLATOR_ON);
  await bus.sendByte(address, CMD_DISPLAY_ON);
  await bus.sendByte(address, CMD_BRIGHTNESS);
}

/**
 * Parses complete gpiomon '%o %e' lines into edge events.
 *
 * @param {string[]} lines - Complete output lines
 * @returns {{ offset: number, rising: boolean }[]} - Parsed events, malformed lines dropped
 */
function parseEvents(lines) {
  const events = [];
  for (const line of lines) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 2) {
      continue;
    }
    // libgpiod v2 '%e': 1 = rising, 2 = falling
    events.push({ offset: parseInt(parts[0], 10), rising: parts[1] === '1' });
  }
  return events;
}

/**
 * Applies edge events in arrival order to the level and redraws the matrix on every step.
 *
 * @param {object} bus - Promisified i2c-bus instance
 * @param {{ offset: number, rising: boolean }[]} events - Events of one stdout chunk
 * @returns {Promise<void>}
 */
async function processEvents(bus, events) {
  for (const e of events) {
    if (e.offset === DT_PIN) {
      lastDt = e.rising ? 1 : 0;
    }

    if (e.offset === CLK_PIN) {
      const prevClk = lastClk;
      lastClk = e.rising ? 1 : 0;

      if (prevClk === 1 && lastClk === 0) {
        if (lastDt === 1) {
          level = Math.min(8, level + 1);
          console.log(`CW  → level ${level}`);
        } else {
          level = Math.max(0, level - 1);
          console.log(`CCW → level ${level}`);
        }
        await writeLevel(bus, level);
      }
    }

    if (e.offset === SW_PIN && !e.rising) {
      level = 0;
      console.log('Button → reset');
      await writeLevel(bus, level);
    }
  }
}

/**
 * Initialises the matrix, starts gpiomon for the selected encoder and handles its events.
 *
 * @returns {Promise<void>}
 */
async function run() {
  const bus = await i2c.openPromisified(1);

  console.log('[INIT] Initialising matrix...');
  await initMatrix(bus, ADDRESS);
  await writeLevel(bus, level);
  console.log('[INIT] Done');

  console.log(
    `Watching encoder ${ENCODER_INDEX} (matrix ${hex(ADDRESS)}), turn to fill/empty rows, press to reset.`,
  );

  const monitor = spawn('gpiomon', [
    '--chip',
    'gpiochip0',
    '--edges=both',
    '--bias=pull-up',
    '--format',
    '%o %e',
    String(CLK_PIN),
    String(DT_PIN),
    String(SW_PIN),
  ]);

  let pending = '';
  // Chunks are processed one after another, so batches never interleave
  let processing = Promise.resolve();
  monitor.stdout.on('data', (data) => {
    pending += data.toString();
    const lines = pending.split('\n');
    // Keep the incomplete trailing line for the next chunk
    pending = lines.pop();
    const events = parseEvents(lines);
    if (events.length > 0) {
      processing = processing
        .then(() => processEvents(bus, events))
        .catch((err) => console.error('Event error:', err));
    }
  });

  monitor.stderr.on('data', (data) => {
    console.error('gpiomon error:', data.toString());
  });

  process.on('SIGINT', async () => {
    monitor.kill();
    await bus.close();
    process.exit(0);
  });
}

run().catch(console.error);
