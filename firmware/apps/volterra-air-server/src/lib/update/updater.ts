import { EventEmitter } from 'node:events';
import type { UpdatePhase, UpdateStatus } from '@volterra/types';
import {
  hasPendingUpdate,
  readPendingUpdate,
  removePendingUpdate,
  writePendingUpdate,
} from './pending-update.js';
import type { Release } from './releases.js';
import type { UpdateBackend } from './update-backend.js';

const CONFIRMATION_POLL_MS = 2000;

/** Collaborators of the updater. */
interface UpdaterDeps {
  backend: UpdateBackend;
  currentVersion: string;
  /** Whether at least one matrix answers, the new version has to manage that too */
  hasMatrix: () => boolean;
  /** Whether test versions are offered too */
  wantsTestVersions: () => boolean;
}

/**
 * Finds, installs and starts new versions, see auto-update.ts for doing that by itself. Emits `change` with the new status.
 * The new version is confirmed by volterra-update-check.service, not by the server itself.
 */
export class Updater extends EventEmitter {
  private readonly deps: UpdaterDeps;
  private phase: UpdatePhase = 'idle';
  private progress: number | null = null;
  private release: Release | null = null;
  private upToDate = false;
  private targetVersion: string | null = null;
  private failedVersion: string | null = null;
  private error: string | null = null;

  /**
   * Picks up an update that was installed before the server started.
   *
   * @param {UpdaterDeps} deps - Backend, running version and hardware state
   */
  constructor(deps: UpdaterDeps) {
    super();
    this.deps = deps;
    const pending = readPendingUpdate();
    if (pending === null) {
      return;
    }
    if (pending.version === deps.currentVersion) {
      this.phase = 'verifying';
      this.targetVersion = pending.version;
      this.awaitConfirmation();
    } else if (pending.requirements === null) {
      this.phase = 'ready';
      this.targetVersion = pending.version;
    } else {
      this.failedVersion = pending.version;
    }
  }

  /**
   * Returns the current status.
   *
   * @returns {UpdateStatus} - Snapshot for the web UI
   */
  getStatus(): UpdateStatus {
    const { release } = this;
    return {
      supported: true,
      currentVersion: this.deps.currentVersion,
      phase: this.phase,
      progress: this.progress,
      available:
        release === null
          ? null
          : { version: release.version, size: release.size, notesUrl: release.notesUrl },
      upToDate: this.upToDate,
      targetVersion: this.targetVersion,
      failedVersion: this.failedVersion,
      error: this.error,
    };
  }

  /**
   * Starts looking for a newer version.
   *
   * @returns {boolean} - False when the updater is busy or an installed update waits
   */
  check(): boolean {
    if (this.phase !== 'idle') {
      return false;
    }
    this.enter('checking');
    void this.run(async () => {
      this.release = null;
      this.upToDate = false;
      this.release = await this.findRelease();
      this.upToDate = this.release === null;
      this.enter('idle');
    });
    return true;
  }

  /**
   * Returns whether nothing is running and no installed update waits.
   *
   * @returns {boolean} - True when a check may start
   */
  isIdle(): boolean {
    return this.phase === 'idle';
  }

  /**
   * Looks for a newer version without showing the search or its failure.
   *
   * @returns {Promise<boolean>} - False when GitHub did not answer or something else started
   */
  async checkInBackground(): Promise<boolean> {
    try {
      const release = await this.findRelease();
      if (!this.isIdle()) {
        return false;
      }
      this.release = release;
      this.upToDate = release === null;
      this.error = null;
      this.enter('idle');
      return true;
    } catch (err: unknown) {
      console.warn('Update: background check failed:', err);
      return false;
    }
  }

  /**
   * Asks for a version newer than the running one.
   *
   * @returns {Promise<Release | null>} - Null when there is none
   */
  private findRelease(): Promise<Release | null> {
    const { backend, currentVersion, wantsTestVersions } = this.deps;
    return backend.check(currentVersion, wantsTestVersions());
  }

  /**
   * Starts downloading and installing the version found by the last check.
   *
   * @returns {boolean} - False when there is none or the updater is busy
   */
  install(): boolean {
    const { release } = this;
    if (this.phase !== 'idle' || release === null) {
      return false;
    }
    const { backend } = this.deps;
    this.targetVersion = release.version;
    this.enter('downloading', 0);
    void this.run(async () => {
      if (!(await backend.canInstall())) {
        throw new Error('The running version is still being checked, try again in a few minutes');
      }
      try {
        // the other slot is about to be overwritten, an older record no longer describes it
        await removePendingUpdate();
        this.failedVersion = null;
        await backend.download(release, this.report);
        this.enter('installing', 0);
        await backend.install(this.report);
        await writePendingUpdate({ version: release.version, requirements: null });
      } finally {
        await backend.cleanUp().catch((err: unknown) => {
          console.warn('Update: deleting the download failed:', err);
        });
      }
      this.enter('ready');
    });
    return true;
  }

  /**
   * Restarts into the installed version.
   *
   * @returns {boolean} - False when no installed update waits
   */
  restart(): boolean {
    const { backend, hasMatrix } = this.deps;
    const version = this.targetVersion;
    if (this.phase !== 'ready' || version === null) {
      return false;
    }
    this.error = null;
    this.enter('restarting');
    void (async () => {
      try {
        const requirements = {
          matrix: hasMatrix(),
          network: await backend.isNetworkConnected(),
        };
        await writePendingUpdate({ version, requirements });
        await backend.restart();
      } catch (err: unknown) {
        console.error('Update: restart failed:', err);
        this.error = 'The device could not be restarted';
        await writePendingUpdate({ version, requirements: null }).catch(() => undefined);
        this.enter('ready');
      }
    })();
    return true;
  }

  /**
   * Deletes a download that a stopped server left behind.
   *
   * @returns {void}
   */
  start(): void {
    this.deps.backend.cleanUp().catch((err: unknown) => {
      console.warn('Update: deleting an old download failed:', err);
    });
  }

  /**
   * Publishes a progress value once per whole percent.
   *
   * @param {number} percent - Progress of the current phase
   * @returns {void}
   */
  private readonly report = (percent: number): void => {
    if (percent !== this.progress) {
      this.progress = percent;
      this.emit('change', this.getStatus());
    }
  };

  /**
   * Runs one operation and returns to idle with the reason when it fails.
   *
   * @param {() => Promise<void>} operation - Work of the current phase
   * @returns {Promise<void>} - Never rejects
   */
  private async run(operation: () => Promise<void>): Promise<void> {
    this.error = null;
    try {
      await operation();
    } catch (err: unknown) {
      console.error(`Update: ${this.phase} failed:`, err);
      this.error = err instanceof Error ? err.message : 'Unknown error';
      this.targetVersion = null;
      this.enter('idle');
    }
  }

  /**
   * Switches the phase and publishes the status.
   *
   * @param {UpdatePhase} phase - New phase
   * @param {number | null} progress - Progress to start with, null when the phase has none
   * @returns {void}
   */
  private enter(phase: UpdatePhase, progress: number | null = null): void {
    this.phase = phase;
    this.progress = progress;
    this.emit('change', this.getStatus());
  }

  /**
   * Waits until the health check has confirmed the running version.
   *
   * @returns {void}
   */
  private awaitConfirmation(): void {
    const timer = setInterval(() => {
      if (!hasPendingUpdate()) {
        clearInterval(timer);
        this.targetVersion = null;
        this.enter('idle');
      }
    }, CONFIRMATION_POLL_MS);
    timer.unref();
  }
}
