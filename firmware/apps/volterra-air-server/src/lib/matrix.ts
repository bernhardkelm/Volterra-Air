import type { Zone } from '@volterra/types';
import type { PromisifiedBus } from 'i2c-bus';
import { LatestWinsQueue } from './latest-wins-queue.js';
import { buildVolumeFrame, frameToBuffer } from './matrix-frame.js';
import type { MatrixSequence } from './matrix-sequence.js';
import { parseFrame } from './matrix-sequence.js';
import { isZoneIndex } from './zone-index.js';
import type { ZoneIndex } from './zone-index.js';

const BUS_NUMBER = 1;

// HT16K33 command bytes
const CMD_OSCILLATOR_ON = 0x21;
const CMD_OSCILLATOR_OFF = 0x20;
const CMD_DISPLAY_ON = 0x81;
const CMD_DISPLAY_OFF = 0x80;
const CMD_BRIGHTNESS = 0xe0; // OR with level 0 to 15

const VOLUME_LINGER_MS = 5000;
const PREVIEW_MS = 5000;
// How often to retry initialising matrices that are missing or failed
const RETRY_INTERVAL_MS = 30_000;
// First retry after a working matrix fails, unless it already failed within RETRY_INTERVAL_MS
const RECOVERY_RETRY_MS = 1000;
// Minimum gap between two logged write errors for the same address
const ERROR_LOG_INTERVAL_MS = 30_000;
// Minimum gap between two logged failed re-initialisations of the same address
const NO_RESPONSE_LOG_INTERVAL_MS = 10 * 60_000;

interface ZoneSnapshot {
  masterEnabled: boolean;
  enabled: boolean;
  volume: number;
}

/**
 * Controls three HT16K33 LED matrix displays over I2C bus 1.
 * Each matrix corresponds to one zone (zone → address mapping from config/hardware.json).
 *
 * Display state machine per zone (master is a pure gate: it overrides zone.enabled):
 *   no zone on the matrix             → blank
 *   master off                        → blank
 *   master on + zone disabled         → zone icon
 *   master on + zone enabled (idle)   → playing animation (looping)
 *   master on + zone enabled + volume → volume bar for VOLUME_LINGER_MS, then playing animation
 *
 * Each matrix address is initialised independently: a missing or faulty matrix only
 * disables its own zone. A failed write marks its address unhealthy, and unhealthy addresses
 * are re-initialised (oscillator, display, brightness, current frame) by a retry that runs
 * RECOVERY_RETRY_MS after a fresh failure and every RETRY_INTERVAL_MS while any is missing.
 * Static renders are coalesced via a render queue flushed with setImmediate, and each
 * zone has at most one I2C write in flight; newer frames replace a queued one, so a slow
 * bus can never build up a backlog that delays encoder input. Brightness writes are
 * serialised the same way per address, latest level wins.
 */
export class MatrixDriver {
  private readonly zoneAddresses: Record<number, number>;
  private bus: PromisifiedBus | null = null;
  private readonly healthyAddresses = new Set<number>();
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDueAt = 0;
  private retryInProgress = false;
  // Brightness requested by the caller; applied to matrices that come online later
  private targetBrightness = 15;
  // Brightness last written successfully per address, cleared when the address fails
  private brightnessOnChip = new Map<number, number>();
  private brightnessQueues = new Map<number, LatestWinsQueue<number>>();
  private renderQueue = new Map<number, { zone: Zone; masterEnabled: boolean }>();
  private drainScheduled = false;
  private animationTimers = new Map<number, ReturnType<typeof setInterval>>();
  private volumeTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private zoneSnapshots = new Map<number, ZoneSnapshot>();
  private zonePlayingSequences = new Map<number, MatrixSequence>();
  private zonePlaceholderFrames = new Map<number, (0 | 1)[][]>();
  private zonePreviewTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private zoneLastState = new Map<number, { zone: Zone; masterEnabled: boolean }>();
  // Per-zone write backpressure: the write currently in flight and the newest frame waiting behind it
  private writesInFlight = new Map<number, Promise<void>>();
  private pendingFrames = new Map<number, Buffer>();
  // Frames shown instead of the zone displays, null while the zones are shown
  private overlay: ReadonlyMap<ZoneIndex, Buffer> | null = null;
  private lastErrorLog = new Map<number, number>();
  private lastFailureAt = new Map<number, number>();

  /**
   * Stores the zone to I2C address mapping; no bus access happens before init().
   *
   * @param {Record<number, number>} zoneAddresses - I2C address per zone index
   */
  constructor(zoneAddresses: Record<number, number>) {
    this.zoneAddresses = zoneAddresses;
  }

  /**
   * Opens the I2C bus and initialises each matrix IC independently.
   * Falls back to a no-op dev mode if the bus itself cannot be opened. If the bus opens but
   * no matrix responds, the bus stays open and the retry brings up matrices powered on later.
   *
   * @returns {Promise<void>}
   */
  async init(): Promise<void> {
    let bus: PromisifiedBus;
    try {
      const i2c = await import('i2c-bus');
      bus = await i2c.openPromisified(BUS_NUMBER);
    } catch (err) {
      console.warn('MatrixDriver: I2C bus unavailable (dev mode):', (err as Error).message);
      return;
    }
    this.bus = bus;

    for (const address of this.allAddresses()) {
      if (await this.initAddress(address)) {
        // display RAM survives a restart of the process, so a matrix without a zone is blanked too
        this.restoreAddressZones(address);
      }
    }

    if (this.healthyAddresses.size === 0) {
      console.error(
        `MatrixDriver: no LED matrix responded on I2C bus ${BUS_NUMBER}, retrying every ${RETRY_INTERVAL_MS / 1000} s`,
      );
    } else {
      console.log(
        `LED matrices initialised on I2C bus ${BUS_NUMBER}:`,
        [...this.healthyAddresses].map(hex).join(', '),
      );
    }
    this.scheduleRetryIfNeeded();
  }

  /**
   * Returns whether the I2C bus is open and at least one matrix is currently ready to write.
   *
   * @returns {boolean} - Whether the matrix driver is operational
   */
  isAvailable(): boolean {
    return this.bus !== null && this.healthyAddresses.size > 0;
  }

  /**
   * Sets the looping animation used when a zone is actively streaming.
   * Takes effect on the next time the playing animation starts for this zone.
   *
   * @param {ZoneIndex} zoneIndex - Zone encoder index
   * @param {MatrixSequence} seq - Animation sequence to display
   * @returns {void}
   */
  setZonePlayingAnimation(zoneIndex: ZoneIndex, seq: MatrixSequence): void {
    this.zonePlayingSequences.set(zoneIndex, seq);
    this.zoneSnapshots.delete(zoneIndex);
  }

  /**
   * Sets the static frame shown when a zone is disabled (but master is on).
   * Takes effect on the next time the placeholder is rendered for this zone.
   *
   * @param {ZoneIndex} zoneIndex - Zone encoder index
   * @param {(0 | 1)[][]} frame - Binary 8×8 frame
   * @returns {void}
   */
  setZonePlaceholderAnimation(zoneIndex: ZoneIndex, frame: (0 | 1)[][]): void {
    this.zonePlaceholderFrames.set(zoneIndex, frame);
    this.zoneSnapshots.delete(zoneIndex);
  }

  /**
   * Drives the display for one zone according to the current state.
   * Only acts when something relevant to this zone's display actually changed,
   * so calling it for all zones on every state change is safe and cheap.
   * Master off always blanks the matrix, regardless of zone.enabled.
   *
   * @param {ZoneIndex} zoneIndex - Zone encoder index (1 to 3)
   * @param {Zone} zone - Zone state to render
   * @param {boolean} masterEnabled - Whether the system master switch is on
   * @returns {void}
   */
  updateZone(zoneIndex: ZoneIndex, zone: Zone, masterEnabled: boolean): void {
    // Tracked while matrices are offline too, so a recovered matrix can be redrawn
    if (!this.bus) {
      return;
    }

    this.zoneLastState.set(zoneIndex, { zone, masterEnabled });

    const prev = this.zoneSnapshots.get(zoneIndex);
    const masterChanged = prev?.masterEnabled !== masterEnabled;
    const enabledChanged = prev?.enabled !== zone.enabled;
    // Volume only matters while the zone is actually shown (master on + zone on)
    const volumeChanged =
      prev !== undefined &&
      prev.masterEnabled &&
      masterEnabled &&
      prev.enabled &&
      zone.enabled &&
      prev.volume !== zone.volume;

    if (!masterChanged && !enabledChanged && !volumeChanged) {
      return;
    }

    this.zoneSnapshots.set(zoneIndex, {
      masterEnabled,
      enabled: zone.enabled,
      volume: zone.volume,
    });

    // Master stays off, the matrix stays blank: skip redundant writes, keep any running preview
    if (!masterEnabled && !masterChanged) {
      return;
    }

    this.clearPreviewTimer(zoneIndex);

    if (!masterEnabled) {
      this.clearVolumeTimer(zoneIndex);
      this.clearAnimation(zoneIndex);
      this.enqueueRender(zoneIndex, zone, masterEnabled);
      return;
    }

    if (!zone.enabled) {
      this.clearVolumeTimer(zoneIndex);
      this.clearAnimation(zoneIndex);
      this.enqueueRender(zoneIndex, zone, masterEnabled);
      return;
    }

    // Zone is enabled and master is on
    if (enabledChanged || masterChanged) {
      // Zone just became visible (zone toggled on, or master toggled on with the zone enabled)
      this.clearVolumeTimer(zoneIndex);
      this.startPlayingAnimation(zoneIndex);
      return;
    }

    if (volumeChanged) {
      this.clearVolumeTimer(zoneIndex);
      this.clearAnimation(zoneIndex);
      this.enqueueRender(zoneIndex, zone, masterEnabled);
      this.scheduleVolumeRevert(zoneIndex);
    }
  }

  /**
   * Forgets a zone and blanks its matrix. No-op for a zone that is not shown, so calling it on
   * every state change is cheap and leaves a running preview alone.
   *
   * @param {ZoneIndex} zoneIndex - Zone encoder index (1 to 3)
   * @returns {void}
   */
  removeZone(zoneIndex: ZoneIndex): void {
    this.zonePlayingSequences.delete(zoneIndex);
    this.zonePlaceholderFrames.delete(zoneIndex);
    if (!this.zoneLastState.delete(zoneIndex)) {
      return;
    }
    this.zoneSnapshots.delete(zoneIndex);
    this.blankZone(zoneIndex);
  }

  /**
   * Drives a matrix with a static image or looping animation.
   * Frames are pre-converted to buffers on entry so the interval callback allocates nothing.
   * Cancels any in-progress animation on the zone.
   *
   * @param {ZoneIndex} zoneIndex - Zone encoder index (1 to 3)
   * @param {MatrixSequence} sequence - Frames to display and optional per-frame timing
   * @returns {void}
   */
  showSequence(zoneIndex: ZoneIndex, sequence: MatrixSequence): void {
    if (!this.bus) {
      return;
    }
    this.clearAnimation(zoneIndex);
    const bufs = sequence.frames.map((f) => frameToBuffer(parseFrame(f)));
    const first = bufs[0];
    if (!first) {
      return;
    }
    this.writeBuffer(zoneIndex, first);
    if (bufs.length > 1 && sequence.frameDisplayTime) {
      let i = 0;
      const timer = setInterval(() => {
        i = (i + 1) % bufs.length;
        this.writeBuffer(zoneIndex, bufs[i]!);
      }, sequence.frameDisplayTime * 1000);
      this.animationTimers.set(zoneIndex, timer);
    }
  }

  /**
   * Temporarily shows a sequence for preview, then restores the zone's normal display state
   * after 5 seconds. Any meaningful zone state change (toggle, volume) cancels the restore timer.
   * A pending volume-bar revert is cancelled so it cannot cut the preview short.
   *
   * @param {ZoneIndex} zoneIndex - Zone encoder index (1 to 3)
   * @param {MatrixSequence} sequence - Frames to preview
   * @returns {void}
   */
  previewAnimation(zoneIndex: ZoneIndex, sequence: MatrixSequence): void {
    if (!this.bus) {
      return;
    }
    this.clearPreviewTimer(zoneIndex);
    this.clearVolumeTimer(zoneIndex);
    this.showSequence(zoneIndex, sequence);
    const timer = setTimeout(() => {
      this.zonePreviewTimers.delete(zoneIndex);
      this.restoreZoneDisplay(zoneIndex);
    }, PREVIEW_MS);
    this.zonePreviewTimers.set(zoneIndex, timer);
  }

  /**
   * Shows frames on the matrices instead of the zone displays until clearOverlay() is called.
   * Zone changes meanwhile are tracked and appear afterwards.
   *
   * @param {ReadonlyMap<ZoneIndex, (0 | 1)[][]>} frames - Binary 8×8 frame per zone encoder index
   * @returns {void}
   */
  setOverlay(frames: ReadonlyMap<ZoneIndex, (0 | 1)[][]>): void {
    const buffers = new Map<ZoneIndex, Buffer>();
    for (const [zoneIndex, frame] of frames) {
      buffers.set(zoneIndex, frameToBuffer(frame));
    }
    this.overlay = buffers;
    for (const [zoneIndex, buf] of buffers) {
      this.queueWrite(zoneIndex, buf);
    }
  }

  /**
   * Ends the overlay and redraws the normal display of every zone. No-op without an overlay.
   *
   * @returns {void}
   */
  clearOverlay(): void {
    if (this.overlay === null) {
      return;
    }
    const zoneIndexes = [...this.overlay.keys()];
    this.overlay = null;
    for (const zoneIndex of zoneIndexes) {
      this.restoreZoneDisplay(zoneIndex);
    }
  }

  /**
   * Blanks all matrices, sends display-off and oscillator-off commands, then closes the I2C bus.
   * Each address is handled independently and errors are logged, so this never rejects.
   *
   * @returns {Promise<void>}
   */
  async stop(): Promise<void> {
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    const bus = this.bus;
    if (!bus) {
      return;
    }
    // Null out bus first so animation timers, queued frames and retries bail early
    this.bus = null;

    for (const zoneIndex of [...this.zonePreviewTimers.keys()]) {
      this.clearPreviewTimer(zoneIndex);
    }
    for (const zoneIndex of [...this.volumeTimers.keys()]) {
      this.clearVolumeTimer(zoneIndex);
    }
    for (const zoneIndex of [...this.animationTimers.keys()]) {
      this.clearAnimation(zoneIndex);
    }
    // Clear the render queue so any pending setImmediate drain is a no-op
    this.renderQueue.clear();
    this.drainScheduled = false;
    this.pendingFrames.clear();

    // Let in-flight writes land first so they can't overwrite the blank frame
    await Promise.all([
      ...this.writesInFlight.values(),
      ...[...this.brightnessQueues.values()].map((queue) => queue.idle()),
    ]);

    const blank = Buffer.alloc(16, 0);
    for (const address of this.healthyAddresses) {
      try {
        await bus.writeI2cBlock(address, 0x00, blank.length, blank);
        await bus.sendByte(address, CMD_DISPLAY_OFF);
        await bus.sendByte(address, CMD_OSCILLATOR_OFF);
      } catch (err) {
        console.warn(
          `MatrixDriver: failed to switch off matrix ${hex(address)}:`,
          (err as Error).message,
        );
      }
    }
    this.healthyAddresses.clear();
    try {
      await bus.close();
    } catch {
      // Ignore EBADF: an in-flight write may have raced the close
    }
  }

  /**
   * Starts the looping playing animation on a zone via showSequence.
   *
   * @param {ZoneIndex} zoneIndex - Zone encoder index
   * @returns {void}
   */
  private startPlayingAnimation(zoneIndex: ZoneIndex): void {
    const seq = this.zonePlayingSequences.get(zoneIndex);
    if (seq !== undefined) {
      this.showSequence(zoneIndex, seq);
    }
  }

  /**
   * Schedules a revert from volume bar back to the playing animation after VOLUME_LINGER_MS.
   * Any previous volume timer for this zone must be cleared before calling.
   *
   * @param {ZoneIndex} zoneIndex - Zone encoder index
   * @returns {void}
   */
  private scheduleVolumeRevert(zoneIndex: ZoneIndex): void {
    const timer = setTimeout(() => {
      this.volumeTimers.delete(zoneIndex);
      this.startPlayingAnimation(zoneIndex);
    }, VOLUME_LINGER_MS);
    this.volumeTimers.set(zoneIndex, timer);
  }

  /**
   * Cancels the pending volume-revert timer for a zone, if any.
   *
   * @param {number} zoneIndex - Zone encoder index
   * @returns {void}
   */
  private clearVolumeTimer(zoneIndex: number): void {
    const t = this.volumeTimers.get(zoneIndex);
    if (t !== undefined) {
      clearTimeout(t);
      this.volumeTimers.delete(zoneIndex);
    }
  }

  /**
   * Cancels the pending preview-restore timer for a zone, if any.
   *
   * @param {number} zoneIndex - Zone encoder index
   * @returns {void}
   */
  private clearPreviewTimer(zoneIndex: number): void {
    const t = this.zonePreviewTimers.get(zoneIndex);
    if (t !== undefined) {
      clearTimeout(t);
      this.zonePreviewTimers.delete(zoneIndex);
    }
  }

  /**
   * Restores the normal display of a matrix (after a preview, an overlay or a recovery), blank
   * when it has no zone.
   *
   * @param {ZoneIndex} zoneIndex - Zone encoder index
   * @returns {void}
   */
  private restoreZoneDisplay(zoneIndex: ZoneIndex): void {
    const last = this.zoneLastState.get(zoneIndex);
    if (!last) {
      this.blankZone(zoneIndex);
      return;
    }
    this.zoneSnapshots.delete(zoneIndex);
    this.updateZone(zoneIndex, last.zone, last.masterEnabled);
  }

  /**
   * Stops everything that draws on a matrix and blanks it.
   *
   * @param {number} zoneIndex - Zone encoder index
   * @returns {void}
   */
  private blankZone(zoneIndex: number): void {
    this.clearPreviewTimer(zoneIndex);
    this.clearVolumeTimer(zoneIndex);
    this.clearAnimation(zoneIndex);
    this.renderQueue.delete(zoneIndex);
    this.writeBuffer(zoneIndex, Buffer.alloc(16, 0));
  }

  /**
   * Adds a zone to the render queue and schedules a drain if not already pending.
   *
   * @param {number} zoneIndex - Zone encoder index
   * @param {Zone} zone - Zone state to render
   * @param {boolean} masterEnabled - Whether the system master switch is on
   * @returns {void}
   */
  private enqueueRender(zoneIndex: number, zone: Zone, masterEnabled: boolean): void {
    this.renderQueue.set(zoneIndex, { zone, masterEnabled });
    if (!this.drainScheduled) {
      this.drainScheduled = true;
      setImmediate(() => {
        this.drain();
      });
    }
  }

  /**
   * Flushes the render queue, writing one I2C frame per pending zone.
   *
   * @returns {void}
   */
  private drain(): void {
    const pending = new Map(this.renderQueue);
    this.renderQueue.clear();
    this.drainScheduled = false;

    for (const [zoneIndex, { zone, masterEnabled }] of pending) {
      this.renderZone(zoneIndex, zone, masterEnabled);
    }
  }

  /**
   * Writes a single static frame for one zone. Handles three cases:
   * - Master off   → blank
   * - Zone disabled → zone icon
   * - Zone enabled  → volume bar (temporary; playing animation takes over after linger)
   *
   * @param {number} zoneIndex - Zone encoder index, used to look up the I2C address
   * @param {Zone} zone - Zone state used to build the frame
   * @param {boolean} masterEnabled - Whether the system master switch is on
   * @returns {void}
   */
  private renderZone(zoneIndex: number, zone: Zone, masterEnabled: boolean): void {
    if (!masterEnabled) {
      this.writeBuffer(zoneIndex, Buffer.alloc(16, 0));
      return;
    }
    const frame = zone.enabled ? buildVolumeFrame(zone) : this.zonePlaceholderFrames.get(zoneIndex);
    if (frame !== undefined) {
      this.writeBuffer(zoneIndex, frameToBuffer(frame));
    }
  }

  /**
   * Writes a frame of the normal zone display, dropped while an overlay is shown.
   *
   * @param {number} zoneIndex - Zone encoder index
   * @param {Buffer} buf - 16-byte display RAM payload
   * @returns {void}
   */
  private writeBuffer(zoneIndex: number, buf: Buffer): void {
    if (this.overlay === null) {
      this.queueWrite(zoneIndex, buf);
    }
  }

  /**
   * Queues a raw 16-byte buffer for a zone's HT16K33 matrix at register 0x00.
   * Single I2C write point shared by the volume, animation and overlay paths.
   * At most one write per zone is in flight; if one is pending, this frame replaces any
   * frame already waiting behind it (only the newest frame is ever written).
   *
   * @param {number} zoneIndex - Zone encoder index, used to look up the I2C address
   * @param {Buffer} buf - 16-byte display RAM payload
   * @returns {void}
   */
  private queueWrite(zoneIndex: number, buf: Buffer): void {
    if (!this.bus) {
      return;
    }
    const address = this.zoneAddresses[zoneIndex];
    if (address === undefined || !this.healthyAddresses.has(address)) {
      return;
    }
    if (this.writesInFlight.has(zoneIndex)) {
      this.pendingFrames.set(zoneIndex, buf);
      return;
    }
    const write = this.writeLoop(zoneIndex, address, buf).then(() => {
      this.writesInFlight.delete(zoneIndex);
      // A frame may have been queued between the loop's last check and this callback
      const late = this.pendingFrames.get(zoneIndex);
      if (late) {
        this.pendingFrames.delete(zoneIndex);
        this.queueWrite(zoneIndex, late);
      }
    });
    this.writesInFlight.set(zoneIndex, write);
  }

  /**
   * Writes a frame, then keeps writing the newest pending frame for the zone until none is
   * left or the address fails. Never rejects: a failed write marks the address unhealthy.
   *
   * @param {number} zoneIndex - Zone encoder index
   * @param {number} address - I2C address of the zone's matrix
   * @param {Buffer} first - First frame to write
   * @returns {Promise<void>}
   */
  private async writeLoop(zoneIndex: number, address: number, first: Buffer): Promise<void> {
    let buf: Buffer | undefined = first;
    while (buf) {
      const bus = this.bus;
      if (!bus || !this.healthyAddresses.has(address)) {
        break;
      }
      try {
        await bus.writeI2cBlock(address, 0x00, buf.length, buf);
      } catch (err) {
        this.markUnhealthy(address, 'write', err);
      }
      buf = this.pendingFrames.get(zoneIndex);
      this.pendingFrames.delete(zoneIndex);
    }
  }

  /**
   * Removes an address from the healthy set after a failed I2C operation and schedules its
   * re-initialisation: soon after a first failure, after RETRY_INTERVAL_MS if it keeps failing.
   * Ignored after stop(), where errors from writes racing the bus close are expected.
   *
   * @param {number} address - I2C address the operation went to
   * @param {string} operation - Operation name for the log
   * @param {unknown} err - The I2C error
   * @returns {void}
   */
  private markUnhealthy(address: number, operation: string, err: unknown): void {
    if (!this.bus || !this.healthyAddresses.delete(address)) {
      return;
    }
    this.brightnessOnChip.delete(address);
    const now = Date.now();
    const lastFailure = this.lastFailureAt.get(address);
    this.lastFailureAt.set(address, now);
    this.logRateLimited(
      address,
      ERROR_LOG_INTERVAL_MS,
      `MatrixDriver: ${operation} to matrix ${hex(address)} failed, re-initialising:`,
      err,
    );
    const flapping = lastFailure !== undefined && now - lastFailure < RETRY_INTERVAL_MS;
    this.scheduleRetryIfNeeded(flapping ? RETRY_INTERVAL_MS : RECOVERY_RETRY_MS);
  }

  /**
   * Logs an I2C error for an address unless one was logged for it within intervalMs.
   *
   * @param {number} address - I2C address the operation went to
   * @param {number} intervalMs - Minimum gap since the last logged error for this address
   * @param {string} message - Log message
   * @param {unknown} err - The I2C error
   * @returns {void}
   */
  private logRateLimited(address: number, intervalMs: number, message: string, err: unknown): void {
    const now = Date.now();
    const last = this.lastErrorLog.get(address);
    if (last !== undefined && now - last < intervalMs) {
      return;
    }
    this.lastErrorLog.set(address, now);
    console.warn(message, (err as Error).message);
  }

  /**
   * Cancels a running animation timer for the given zone, if any.
   *
   * @param {number} zoneIndex - Zone encoder index
   * @returns {void}
   */
  private clearAnimation(zoneIndex: number): void {
    const t = this.animationTimers.get(zoneIndex);
    if (t !== undefined) {
      clearInterval(t);
      this.animationTimers.delete(zoneIndex);
    }
  }

  /**
   * Sets the brightness of all LED matrices. No-op when I2C is unavailable.
   * Writes are serialised per address with the latest level winning, and skipped for an
   * address whose chip already shows the level. A failed write marks the address unhealthy,
   * its re-initialisation applies the latest level.
   *
   * @param {number} level - Brightness 0 to 15 (HT16K33 native scale)
   * @returns {Promise<void>} - Resolves once the level is written or superseded, never rejects
   */
  async setBrightness(level: number): Promise<void> {
    const clamped = Math.max(0, Math.min(15, Math.round(level)));
    this.targetBrightness = clamped;
    if (!this.bus) {
      return;
    }
    await Promise.all(
      [...this.healthyAddresses].map((address) => this.brightnessQueue(address).push(clamped)),
    );
  }

  /**
   * Returns the brightness write queue of an address, creating it on first use.
   *
   * @param {number} address - I2C address of the matrix
   * @returns {LatestWinsQueue<number>} - Queue serialising brightness writes to the address
   */
  private brightnessQueue(address: number): LatestWinsQueue<number> {
    let queue = this.brightnessQueues.get(address);
    if (!queue) {
      queue = new LatestWinsQueue((level) => this.writeBrightness(address, level));
      this.brightnessQueues.set(address, queue);
    }
    return queue;
  }

  /**
   * Sends one brightness command to a healthy matrix unless its chip already shows the level.
   * Never rejects: a failed write marks the address unhealthy.
   *
   * @param {number} address - I2C address of the matrix
   * @param {number} level - Brightness 0 to 15
   * @returns {Promise<void>}
   */
  private async writeBrightness(address: number, level: number): Promise<void> {
    const bus = this.bus;
    if (
      !bus ||
      !this.healthyAddresses.has(address) ||
      this.brightnessOnChip.get(address) === level
    ) {
      return;
    }
    try {
      await bus.sendByte(address, CMD_BRIGHTNESS | level);
      if (this.healthyAddresses.has(address)) {
        this.brightnessOnChip.set(address, level);
      }
    } catch (err) {
      this.markUnhealthy(address, 'brightness write', err);
    }
  }

  /**
   * Sends oscillator-on, display-on, and brightness commands to one matrix IC and marks it
   * healthy on success. Logs the real error on failure, rate-limited per address.
   *
   * @param {number} address - I2C address of the matrix
   * @returns {Promise<boolean>} - Whether the matrix was initialised
   */
  private async initAddress(address: number): Promise<boolean> {
    const bus = this.bus;
    if (!bus) {
      return false;
    }
    // A brightness write still in flight could otherwise land after the level sent here
    await this.brightnessQueues.get(address)?.idle();
    const level = this.targetBrightness;
    try {
      await bus.sendByte(address, CMD_OSCILLATOR_ON);
      await bus.sendByte(address, CMD_DISPLAY_ON);
      await bus.sendByte(address, CMD_BRIGHTNESS | level);
    } catch (err) {
      if (this.bus === bus) {
        this.logRateLimited(
          address,
          NO_RESPONSE_LOG_INTERVAL_MS,
          `MatrixDriver: matrix ${hex(address)} did not respond:`,
          err,
        );
      }
      return false;
    }
    if (this.bus !== bus) {
      return false;
    }
    this.brightnessOnChip.set(address, level);
    this.healthyAddresses.add(address);
    // A failure after recovery is logged again, retries keep that to one per RETRY_INTERVAL_MS
    this.lastErrorLog.delete(address);
    if (this.targetBrightness !== level) {
      void this.brightnessQueue(address).push(this.targetBrightness);
    }
    return true;
  }

  /**
   * Schedules a retry of unhealthy matrices in delayMs, unless every matrix is healthy or a
   * retry is already due no later than that.
   *
   * @param {number} delayMs - Delay until the retry
   * @returns {void}
   */
  private scheduleRetryIfNeeded(delayMs: number = RETRY_INTERVAL_MS): void {
    if (!this.bus || this.allAddresses().every((a) => this.healthyAddresses.has(a))) {
      return;
    }
    const dueAt = Date.now() + delayMs;
    if (this.retryTimer !== null) {
      if (this.retryDueAt <= dueAt) {
        return;
      }
      clearTimeout(this.retryTimer);
    }
    this.retryDueAt = dueAt;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.retryFailed();
    }, delayMs);
    this.retryTimer.unref();
  }

  /**
   * Re-initialises unhealthy matrices; on recovery, redraws the zones they serve.
   * Schedules the next retry while any matrix is still unhealthy. Never rejects.
   *
   * @returns {Promise<void>}
   */
  private async retryFailed(): Promise<void> {
    // A run still in progress schedules the next retry when it finishes
    if (this.retryInProgress || !this.bus) {
      return;
    }
    this.retryInProgress = true;
    try {
      for (const address of this.allAddresses()) {
        if (this.healthyAddresses.has(address)) {
          continue;
        }
        if (await this.initAddress(address)) {
          console.log(`MatrixDriver: matrix ${hex(address)} recovered`);
          this.restoreAddressZones(address);
        }
      }
    } catch (err) {
      console.error('MatrixDriver: matrix retry failed:', (err as Error).message);
    } finally {
      this.retryInProgress = false;
    }
    this.scheduleRetryIfNeeded();
  }

  /**
   * Redraws every zone shown on the matrix at an address.
   *
   * @param {number} address - I2C address of the recovered matrix
   * @returns {void}
   */
  private restoreAddressZones(address: number): void {
    for (const [zoneKey, zoneAddress] of Object.entries(this.zoneAddresses)) {
      const zoneIndex = Number(zoneKey);
      if (zoneAddress === address && isZoneIndex(zoneIndex)) {
        const overlayFrame = this.overlay?.get(zoneIndex);
        if (overlayFrame !== undefined) {
          this.queueWrite(zoneIndex, overlayFrame);
        }
        this.restoreZoneDisplay(zoneIndex);
      }
    }
  }

  /**
   * Returns the distinct I2C addresses of all configured matrices.
   *
   * @returns {number[]} - Deduplicated addresses
   */
  private allAddresses(): number[] {
    return [...new Set(Object.values(this.zoneAddresses))];
  }
}

/**
 * Formats an I2C address as 0xNN for log messages.
 *
 * @param {number} address - I2C address
 * @returns {string} - Hex representation with 0x prefix
 */
function hex(address: number): string {
  return `0x${address.toString(16)}`;
}
