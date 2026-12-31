#!/usr/bin/env node
import { spawn } from 'child_process';
import i2c from 'i2c-bus';
import { ENCODERS as HW_ENCODERS, matrixAddressForZone, hex } from './hardware-config.mjs';

// HT16K33 commands (not rotated)
const CMD_OSCILLATOR_ON = 0x21;
const CMD_DISPLAY_ON = 0x81;

/**
 * Returns the HT16K33 brightness command for a level.
 *
 * @param {number} level - Brightness 0 to 15
 * @returns {number} - Command byte
 */
const cmdBrightness = (level) => 0xe0 | (level & 0x0f);

// Encoders: index 0 = main, 1 to 3 = zones (zone N → MATRIX_ADDRS[N-1])
const ENCODERS = HW_ENCODERS.map((e) => ({
  name: e.encoderIndex === 0 ? 'main' : `zone${e.encoderIndex}`,
  clk: e.clk,
  dt: e.dt,
  sw: e.sw,
}));
if (ENCODERS.length !== 4 || HW_ENCODERS.some((e, i) => e.encoderIndex !== i)) {
  throw new Error('hardware.json must define encoders with encoderIndex 0 to 3');
}

const MATRIX_ADDRS = [1, 2, 3].map((zone) => {
  const addr = matrixAddressForZone(zone);
  if (addr === undefined) {
    throw new Error(`hardware.json has no display for zone ${zone}`);
  }
  return addr;
});

// All 12 pins to monitor
const ALL_PINS = ENCODERS.flatMap((e) => [e.clk, e.dt, e.sw]);

// pin → { enc: encoderIndex, role: 'clk'|'dt'|'sw' }
const pinMap = {};
for (let i = 0; i < ENCODERS.length; i++) {
  pinMap[ENCODERS[i].clk] = { enc: i, role: 'clk' };
  pinMap[ENCODERS[i].dt] = { enc: i, role: 'dt' };
  pinMap[ENCODERS[i].sw] = { enc: i, role: 'sw' };
}

// Shared state
let brightness = 8;
const zones = [
  { level: 0, on: false }, // zone1 → MATRIX_ADDRS[0]
  { level: 0, on: false }, // zone2 → MATRIX_ADDRS[1]
  { level: 0, on: false }, // zone3 → MATRIX_ADDRS[2]
];

// Per-encoder last-seen values, populated by readInitialStates() before gpiomon starts
const prevClk = [1, 1, 1, 1];
const prevDt = [1, 1, 1, 1];

/**
 * Reads a single GPIO pin's current value via gpioget, which releases the line immediately.
 *
 * @param {number} offset - GPIO line offset on gpiochip0
 * @returns {Promise<number>} - Pin level, 0 or 1
 */
function gpioGet(offset) {
  return new Promise((resolve, reject) => {
    const proc = spawn('gpioget', ['--chip', 'gpiochip0', '--bias=pull-up', String(offset)]);
    let out = '';
    proc.stdout.on('data', (d) => {
      out += d.toString();
    });
    proc.stderr.on('data', (d) => {
      console.error('gpioget stderr:', d.toString().trim());
    });
    proc.on('error', reject);
    proc.on('exit', (code) => {
      if (code !== 0) {
        reject(new Error(`gpioget exited ${code}`));
        return;
      }
      // Output is "value\n" or "offset=value\n" depending on libgpiod version
      const match = out.trim().match(/(\d+)$/);
      if (!match) {
        reject(new Error(`Unexpected gpioget output: ${out.trim()}`));
        return;
      }
      resolve(parseInt(match[1], 10));
    });
  });
}

/**
 * Reads the idle CLK and DT level of every encoder, keeping 1 where the read fails.
 *
 * @returns {Promise<void>}
 */
async function readInitialStates() {
  for (let i = 0; i < ENCODERS.length; i++) {
    try {
      prevClk[i] = await gpioGet(ENCODERS[i].clk);
      prevDt[i] = await gpioGet(ENCODERS[i].dt);
    } catch (e) {
      console.error(`Initial state read failed for ${ENCODERS[i].name} (keeping 1):`, e.message);
    }
  }
  console.log('Initial CLK states:', prevClk, '  DT states:', prevDt);
}

/**
 * Right-rotates a byte by 1 bit, required by the matrix wiring on this PCB (row data only).
 *
 * @param {number} b - The byte value to rotate
 * @returns {number} - The byte right-rotated by one bit
 */
const rotRight = (b) => ((b >> 1) | (b << 7)) & 0xff;

/**
 * Builds a 17-byte write buffer (register 0x00 + 16 bytes of display RAM) lighting level rows.
 *
 * @param {number} level - Number of lit rows, 0 to 8
 * @param {boolean} on - Whether the zone is on; off blanks the matrix
 * @returns {Buffer} - The write buffer
 */
function buildDisplayBuf(level, on) {
  const buf = Buffer.alloc(17, 0);
  for (let row = 0; row < 8; row++) {
    buf[1 + row * 2] = on && row < level ? rotRight(0xff) : 0x00;
  }
  return buf;
}

let bus;

/**
 * Opens I2C bus 1, initialises all matrices and draws their initial state.
 *
 * @returns {Promise<void>}
 */
async function initMatrices() {
  bus = await i2c.openPromisified(1);
  for (const addr of MATRIX_ADDRS) {
    await bus.sendByte(addr, CMD_OSCILLATOR_ON);
    await bus.sendByte(addr, CMD_DISPLAY_ON);
    await bus.sendByte(addr, cmdBrightness(brightness));
  }
  for (let z = 0; z < 3; z++) {
    const buf = buildDisplayBuf(zones[z].level, zones[z].on);
    try {
      await bus.i2cWrite(MATRIX_ADDRS[z], buf.length, buf);
    } catch (e) {
      console.error(`Init write ${hex(MATRIX_ADDRS[z])}:`, e.message);
    }
  }
}

/**
 * Sends the current brightness to every matrix.
 *
 * @returns {Promise<void>}
 */
async function applyBrightness() {
  for (const addr of MATRIX_ADDRS) {
    try {
      await bus.sendByte(addr, cmdBrightness(brightness));
    } catch (e) {
      console.error(`Brightness write ${hex(addr)}:`, e.message);
    }
  }
}

/**
 * Redraws one zone's matrix from its level and on state.
 *
 * @param {number} zoneIdx - Zone array index, 0 to 2
 * @returns {Promise<void>}
 */
async function updateMatrix(zoneIdx) {
  const { level, on } = zones[zoneIdx];
  const buf = buildDisplayBuf(level, on);
  try {
    await bus.i2cWrite(MATRIX_ADDRS[zoneIdx], buf.length, buf);
  } catch (e) {
    console.error(`Display write ${hex(MATRIX_ADDRS[zoneIdx])}:`, e.message);
  }
}

/**
 * Returns whether any zone currently shows at least one lit row.
 *
 * @returns {boolean} - Whether any row is lit
 */
const anyRowLit = () => zones.some((z) => z.on && z.level > 0);

/**
 * Toggles all zones: off when any row is lit, otherwise fully on.
 *
 * @returns {Promise<void>}
 */
async function handlePush() {
  if (anyRowLit()) {
    for (const z of zones) {
      z.on = false;
    }
  } else {
    for (const z of zones) {
      z.on = true;
      z.level = 8;
    }
  }
  for (let i = 0; i < 3; i++) {
    await updateMatrix(i);
  }
}

/**
 * Raises the brightness of all matrices by one step.
 *
 * @returns {Promise<void>}
 */
async function handleMainCW() {
  brightness = Math.min(15, brightness + 1);
  await applyBrightness();
}

/**
 * Lowers the brightness of all matrices by one step.
 *
 * @returns {Promise<void>}
 */
async function handleMainCCW() {
  brightness = Math.max(0, brightness - 1);
  await applyBrightness();
}

/**
 * Lights one more row on a zone's matrix.
 *
 * @param {number} zoneIdx - Zone array index, 0 to 2
 * @returns {Promise<void>}
 */
async function handleZoneCW(zoneIdx) {
  const z = zones[zoneIdx];
  z.level = Math.min(8, z.level + 1);
  z.on = z.level > 0;
  await updateMatrix(zoneIdx);
}

/**
 * Lights one row fewer on a zone's matrix.
 *
 * @param {number} zoneIdx - Zone array index, 0 to 2
 * @returns {Promise<void>}
 */
async function handleZoneCCW(zoneIdx) {
  const z = zones[zoneIdx];
  z.level = Math.max(0, z.level - 1);
  z.on = z.level > 0;
  await updateMatrix(zoneIdx);
}

/**
 * Applies edge events in arrival order: DT levels, CLK falling edges and SW falling edges.
 *
 * @param {{ pin: number, val: number }[]} events - Events of one stdout chunk
 * @returns {Promise<void>}
 */
async function processEvents(events) {
  for (const { pin, val } of events) {
    const info = pinMap[pin];
    if (!info) {
      continue;
    }

    if (info.role === 'dt') {
      prevDt[info.enc] = val;
    } else if (info.role === 'clk') {
      const old = prevClk[info.enc];
      prevClk[info.enc] = val;
      if (old === 1 && val === 0) {
        const dt = prevDt[info.enc];
        if (info.enc === 0) {
          if (dt === 1) {
            await handleMainCW();
          } else {
            await handleMainCCW();
          }
        } else {
          const zoneIdx = info.enc - 1;
          if (dt === 1) {
            await handleZoneCW(zoneIdx);
          } else {
            await handleZoneCCW(zoneIdx);
          }
        }
      }
    } else if (info.role === 'sw' && val === 0) {
      await handlePush();
    }
  }
}

let gpioProc;

/**
 * Spawns gpiomon for all encoder pins and feeds complete output lines to processEvents.
 *
 * @returns {void}
 */
function startGpiomon() {
  gpioProc = spawn('gpiomon', [
    '--chip',
    'gpiochip0',
    '--edges=both',
    '--bias=pull-up',
    '--format',
    '%o %e',
    ...ALL_PINS.map(String),
  ]);

  let buf = '';
  // Chunks are processed one after another, so batches never interleave
  let processing = Promise.resolve();

  gpioProc.stdout.on('data', (chunk) => {
    buf += chunk.toString();
    const lines = buf.split('\n');
    // Keep the incomplete trailing line for the next chunk
    buf = lines.pop();

    const events = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        continue;
      }
      const parts = trimmed.split(/\s+/);
      if (parts.length < 2) {
        continue;
      }
      const pin = parseInt(parts[0], 10);
      // libgpiod v2: 1 = rising, 2 = falling
      const edge = parseInt(parts[1], 10);
      if (isNaN(pin) || isNaN(edge) || !pinMap[pin]) {
        continue;
      }
      events.push({ pin, val: edge === 2 ? 0 : 1 });
    }

    if (events.length > 0) {
      processing = processing
        .then(() => processEvents(events))
        .catch((e) => console.error('Event error:', e));
    }
  });

  gpioProc.stderr.on('data', (d) => console.error('gpiomon:', d.toString().trim()));
  gpioProc.on('exit', (code) => console.log(`gpiomon exited (${code})`));
}

/**
 * Kills gpiomon, closes the I2C bus and exits.
 *
 * @returns {Promise<void>}
 */
async function shutdown() {
  console.log('\nShutting down...');
  gpioProc?.kill();
  try {
    await bus?.close();
  } catch {
    // Exiting anyway, a failed close changes nothing
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);

await initMatrices();
await readInitialStates();
startGpiomon();
console.log('Watching encoders. Ctrl+C to exit.');
