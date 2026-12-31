import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import type { AppState, ZoneSetupRequest, Zone } from '@volterra/types';
import { writeFileAtomic, writeFileAtomicSync, quarantineCorruptFile } from './atomic-file.js';
import { STATE_PATH } from './data-paths.js';
import { isRecord } from './is-record.js';
import { buildZones } from './zone-setup/build-zones.js';
import { STATE_DEFAULTS, reconcileState } from './state-load.js';

const WRITE_DEBOUNCE_MS = 500;

/**
 * Returns whether two ID lists hold the same IDs in the same order.
 * @param {number[]} a - First list
 * @param {number[]} b - Second list
 * @returns {boolean} - True when both lists are equal element by element
 */
function sameIds(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/**
 * Clamps a number to the inclusive [min, max] range.
 * @param {number} value - The number to clamp
 * @param {number} min - Minimum allowed value
 * @param {number} max - Maximum allowed value
 * @returns {number} - The clamped value
 */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Computes the OwnTone-facing volume for a zone.
 * Returns 0 whenever the zone or master is disabled so OwnTone speakers go silent
 * without losing the zone's intendedVolume setting.
 * @param {Zone} zone - Zone whose effective volume to compute
 * @param {number} masterVolume - Current master volume 0 to 100
 * @param {boolean} masterEnabled - Whether the master switch is enabled
 * @returns {number} - Effective volume 0 to 100 to send to OwnTone
 */
function effectiveVolume(zone: Zone, masterVolume: number, masterEnabled: boolean): number {
  if (!zone.enabled || !masterEnabled) {
    return 0;
  }
  return Math.round((zone.intendedVolume * masterVolume) / 100);
}

/**
 * Recomputes the effective volume of every zone from the current master state, in place.
 * @param {AppState} state - State whose zones are updated
 * @returns {void}
 */
function applyEffectiveVolumes(state: AppState): void {
  for (const zone of state.zones) {
    zone.volume = effectiveVolume(zone, state.masterVolume, state.masterEnabled);
  }
}

/**
 * Central mutable application state. Persists to firmware/data/state.json with a write
 * debounce and emits a 'change' event after every mutation that changes a value, so
 * subscribers (WebSocket server, matrix driver, OwnTone sync) can react without polling.
 */
export class StateManager extends EventEmitter {
  private state: AppState;
  private writeTimer: ReturnType<typeof setTimeout> | null = null;
  private writesInFlight = 0;

  /**
   * Loads the persisted state, a new device starts without zones.
   */
  constructor() {
    super();
    this.state = this.loadOrInit();
  }

  /**
   * Returns a deep clone of the current state so callers cannot mutate internal data.
   * @returns {AppState} - Deep clone of the current application state
   */
  getState(): AppState {
    return structuredClone(this.state);
  }

  /**
   * Looks up a zone by encoder index.
   * @param {number} encoderIndex - Encoder index to look up
   * @returns {Zone | undefined} - The matching zone, or undefined when not configured
   */
  private getZone(encoderIndex: number): Zone | undefined {
    return this.state.zones.find((z) => z.encoderIndex === encoderIndex);
  }

  /**
   * Sets one field of a zone, recomputes its effective volume and announces a change.
   * @param {number} encoderIndex - Identifies the zone
   * @param {K} key - Field to set
   * @param {Zone[K]} value - New value, nothing happens when it is the current one
   * @returns {boolean} - False if no zone has this encoder index
   */
  private setZoneField<K extends keyof Zone>(
    encoderIndex: number,
    key: K,
    value: Zone[K],
  ): boolean {
    const zone = this.getZone(encoderIndex);
    if (!zone) {
      return false;
    }
    if (zone[key] !== value) {
      zone[key] = value;
      zone.volume = effectiveVolume(zone, this.state.masterVolume, this.state.masterEnabled);
      this.commit();
    }
    return true;
  }

  /**
   * Schedules persistence and notifies subscribers after a mutation.
   * @returns {void}
   */
  private commit(): void {
    this.scheduleWrite();
    this.emit('change', this.getState());
  }

  /**
   * Takes outputs out of every zone, without announcing the change.
   * @param {number[]} outputIds - OwnTone output IDs
   * @returns {void}
   */
  private releaseOutputs(outputIds: number[]): void {
    for (const zone of this.state.zones) {
      zone.assignedOutputIds = zone.assignedOutputIds.filter((id) => !outputIds.includes(id));
    }
  }

  /**
   * Sets the intended volume for a zone and recomputes its effective (OwnTone) volume.
   * @param {number} encoderIndex - Identifies the zone (matches ZoneConfig.encoderIndex)
   * @param {number} volume - Intended volume 0 to 100, clamped if out of range
   * @returns {boolean} - False if no zone has this encoder index
   */
  setZoneVolume(encoderIndex: number, volume: number): boolean {
    return this.setZoneField(encoderIndex, 'intendedVolume', clamp(Math.round(volume), 0, 100));
  }

  /**
   * Enables or disables playback for a zone and recomputes its effective volume immediately.
   * @param {number} encoderIndex - Identifies the zone
   * @param {boolean} enabled - True to enable, false to silence the zone
   * @returns {boolean} - False if no zone has this encoder index
   */
  setZoneEnabled(encoderIndex: number, enabled: boolean): boolean {
    return this.setZoneField(encoderIndex, 'enabled', enabled);
  }

  /**
   * Sets the master volume and recomputes effective volumes for all zones.
   * @param {number} volume - Master volume 0 to 100, clamped if out of range
   * @returns {void}
   */
  setMasterVolume(volume: number): void {
    const next = clamp(Math.round(volume), 0, 100);
    if (this.state.masterVolume === next) {
      return;
    }
    this.state.masterVolume = next;
    applyEffectiveVolumes(this.state);
    this.commit();
  }

  /**
   * Replaces the OwnTone output IDs assigned to a zone, dropping duplicates. An output belongs to
   * one zone, so it leaves any other one and is no longer ignored.
   * @param {number} encoderIndex - Identifies the zone
   * @param {number[]} outputIds - New set of OwnTone output IDs to assign
   * @returns {boolean} - False if no zone has this encoder index
   */
  setZoneOutputs(encoderIndex: number, outputIds: number[]): boolean {
    const zone = this.getZone(encoderIndex);
    if (!zone) {
      return false;
    }
    const next = [...new Set(outputIds)];
    const ignored = this.state.ignoredOutputIds;
    const stillIgnored = ignored.filter((id) => !next.includes(id));
    if (sameIds(zone.assignedOutputIds, next) && sameIds(ignored, stillIgnored)) {
      return true;
    }
    this.releaseOutputs(next);
    zone.assignedOutputIds = next;
    this.state.ignoredOutputIds = stillIgnored;
    this.commit();
    return true;
  }

  /**
   * Updates the display name for a zone.
   * @param {number} encoderIndex - Identifies the zone
   * @param {string} name - New display name, already trimmed
   * @returns {boolean} - False if no zone has this encoder index
   */
  setZoneName(encoderIndex: number, name: string): boolean {
    return this.setZoneField(encoderIndex, 'name', name);
  }

  /**
   * Sets the animation shown while a zone is active.
   * @param {number} encoderIndex - Identifies the zone
   * @param {string} animationId - Animation ID from the library, '' for the default
   * @returns {boolean} - False if no zone has this encoder index
   */
  setZonePlayingAnimation(encoderIndex: number, animationId: string): boolean {
    return this.setZoneField(encoderIndex, 'playingAnimation', animationId);
  }

  /**
   * Sets the animation shown while a zone is disabled.
   * @param {number} encoderIndex - Identifies the zone
   * @param {string} animationId - Animation ID from the library, '' for the default
   * @returns {boolean} - False if no zone has this encoder index
   */
  setZonePlaceholderAnimation(encoderIndex: number, animationId: string): boolean {
    return this.setZoneField(encoderIndex, 'placeholderAnimation', animationId);
  }

  /**
   * Takes animations that no longer exist out of every zone, which then uses its defaults.
   * @param {(id: string) => boolean} exists - Returns whether the library has an animation
   * @returns {void}
   */
  releaseMissingAnimations(exists: (id: string) => boolean): void {
    let changed = false;
    for (const zone of this.state.zones) {
      for (const key of ['playingAnimation', 'placeholderAnimation'] as const) {
        const id = zone[key];
        if (id !== undefined && id !== '' && !exists(id)) {
          zone[key] = '';
          changed = true;
        }
      }
    }
    if (changed) {
      this.commit();
    }
  }

  /**
   * Sets the LED matrix brightness level and persists it.
   * @param {number} level - Brightness 0 to 15 (HT16K33 native scale), clamped if out of range
   * @returns {void}
   */
  setLedBrightness(level: number): void {
    const next = clamp(Math.round(level), 0, 15);
    if (this.state.ledBrightness === next) {
      return;
    }
    this.state.ledBrightness = next;
    this.commit();
  }

  /**
   * Sets whether the device looks for updates by itself once a day.
   * @param {boolean} enabled - False to only look on request
   * @returns {void}
   */
  setDailyUpdateCheck(enabled: boolean): void {
    if (this.state.dailyUpdateCheck === enabled) {
      return;
    }
    this.state.dailyUpdateCheck = enabled;
    this.commit();
  }

  /**
   * Sets whether test versions are offered as updates too.
   * @param {boolean} enabled - True to offer them
   * @returns {void}
   */
  setTestVersions(enabled: boolean): void {
    if (this.state.testVersions === enabled) {
      return;
    }
    this.state.testVersions = enabled;
    this.commit();
  }

  /**
   * Adds or removes an OwnTone output from the ignored list.
   * An ignored output is hidden from zone assignment in the client, so it also leaves its zone.
   * @param {number} outputId - OwnTone output ID
   * @param {boolean} ignored - True to ignore, false to un-ignore
   * @returns {void}
   */
  setOutputIgnored(outputId: number, ignored: boolean): void {
    const ids = this.state.ignoredOutputIds;
    if (ids.includes(outputId) === ignored) {
      return;
    }
    if (ignored) {
      this.releaseOutputs([outputId]);
    }
    this.state.ignoredOutputIds = ignored
      ? [...ids, outputId]
      : ids.filter((id) => id !== outputId);
    this.commit();
  }

  /**
   * Enables or disables the master gate and recomputes effective volumes for every zone.
   * Master is a pure gate: zone-level enabled flags are left untouched, so turning master
   * back on restores exactly the zones that were on. No-op when the value is unchanged.
   * @param {boolean} enabled - False silences all outputs without changing zone-level flags
   * @returns {void}
   */
  setMasterEnabled(enabled: boolean): void {
    if (this.state.masterEnabled === enabled) {
      return;
    }
    this.state.masterEnabled = enabled;
    applyEffectiveVolumes(this.state);
    this.commit();
  }

  /**
   * Replaces all zones and the ignored outputs with the result of the zone setup, as one change.
   * Master volume and master enabled are left alone.
   * @param {ZoneSetupRequest} request - Validated zone setup
   * @returns {void}
   */
  setZones(request: ZoneSetupRequest): void {
    this.state.zones = buildZones(request.zones, this.state.zones, STATE_DEFAULTS.intendedVolume);
    this.state.ignoredOutputIds = [...request.ignoredOutputIds];
    this.state.zonesReady = this.state.zones.length > 0;
    applyEffectiveVolumes(this.state);
    this.commit();
  }

  /**
   * Resets everything to the state of a new device, as one change: no zones, no ignored outputs,
   * master off, default volume, brightness and update settings.
   * @returns {void}
   */
  reset(): void {
    this.state = reconcileState(null);
    this.commit();
  }

  /**
   * Writes the current state to disk synchronously when a debounced write is pending or an
   * async write is still in flight. The sync write supersedes the in-flight one, so no older
   * content can land afterwards. Call before process exit.
   * @returns {void}
   */
  flush(): void {
    if (this.writeTimer === null && this.writesInFlight === 0) {
      return;
    }
    if (this.writeTimer !== null) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    try {
      writeFileAtomicSync(STATE_PATH, JSON.stringify(this.state, null, 2));
    } catch (err) {
      console.error('Failed to persist state:', err);
    }
  }

  /**
   * Debounces writes to disk: each call resets the timer, so rapid mutations produce a
   * single file write after WRITE_DEBOUNCE_MS of inactivity.
   * @returns {void}
   */
  private scheduleWrite(): void {
    if (this.writeTimer !== null) {
      clearTimeout(this.writeTimer);
    }
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null;
      this.writeState();
    }, WRITE_DEBOUNCE_MS);
  }

  /**
   * Serialises state to firmware/data/state.json atomically (temp file, fsync, rename)
   * without blocking the event loop, so a power cut cannot leave a truncated file and a slow
   * SD card cannot delay encoder or LED handling. Errors are logged, not thrown, so a disk
   * issue never crashes the server.
   * @returns {void}
   */
  private writeState(): void {
    this.writesInFlight++;
    void writeFileAtomic(STATE_PATH, JSON.stringify(this.state, null, 2))
      .catch((err: unknown) => {
        console.error('Failed to persist state:', err);
      })
      .finally(() => {
        this.writesInFlight--;
      });
  }

  /**
   * Reads and parses state.json. A missing file yields null. A file that is not valid JSON
   * or not an object is quarantined (renamed aside) so the next save does not silently
   * destroy it, and null is returned.
   * @returns {unknown} - Parsed state.json content, or null
   * @throws {Error} If the file exists but cannot be read (EACCES, EISDIR, ...), to fail fast
   */
  private readSaved(): unknown {
    let raw: string;
    try {
      raw = readFileSync(STATE_PATH, 'utf-8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      console.error(`Cannot read ${STATE_PATH}: ${(err as Error).message}`);
      throw err;
    }
    let reason: string;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (isRecord(parsed)) {
        return parsed;
      }
      reason = 'not a JSON object';
    } catch (err) {
      reason = (err as Error).message;
    }
    const movedTo = quarantineCorruptFile(STATE_PATH);
    console.error(
      `${STATE_PATH} is unreadable (${reason}). ` +
        `Moved aside to ${movedTo ?? '(move failed)'}, starting from defaults.`,
    );
    return null;
  }

  /**
   * Loads persisted state from disk. Every field is validated and falls back to its default when
   * invalid.
   * @returns {AppState} - The validated or freshly initialised application state
   */
  private loadOrInit(): AppState {
    const state = reconcileState(this.readSaved());
    applyEffectiveVolumes(state);
    return state;
  }
}
