import { rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import { UPDATE_BUNDLE_PATH } from '../data-paths.js';
import { rebootIntoUpdate } from '../system.js';
import { nmcli } from '../wifi/nmcli.js';
import { downloadFile } from './download.js';
import { installBundle, runsDefaultSystem } from './rauc.js';
import { fetchNewerRelease } from './releases.js';
import type { Release } from './releases.js';

// volterra-update-check compares the same text
const CONNECTED_STATES: readonly string[] = ['connected', 'connected (site only)'];

/** Everything the updater does outside the server, implemented for the image and by a fake. */
export interface UpdateBackend {
  /** Finds a newer release, null when there is none */
  check: (currentVersion: string, withPrereleases: boolean) => Promise<Release | null>;
  /** Returns whether the other slot may be overwritten */
  canInstall: () => Promise<boolean>;
  /** Downloads the update file */
  download: (release: Release, onProgress: (percent: number) => void) => Promise<void>;
  /** Installs the downloaded file next to the running system */
  install: (onProgress: (percent: number) => void) => Promise<void>;
  /** Deletes the downloaded file */
  cleanUp: () => Promise<void>;
  isNetworkConnected: () => Promise<boolean>;
  /** Restarts once into the installed version */
  restart: () => Promise<void>;
}

/** Updates of the system image from GitHub releases, installed by RAUC. */
export class ImageUpdateBackend implements UpdateBackend {
  private readonly feedUrl: string;

  /**
   * Stores the source of the releases.
   *
   * @param {string} feedUrl - Address of GitHub's release list
   */
  constructor(feedUrl: string) {
    this.feedUrl = feedUrl;
  }

  /**
   * Asks GitHub for a newer release.
   *
   * @param {string} currentVersion - Version the device runs
   * @param {boolean} withPrereleases - Whether test versions count too
   * @returns {Promise<Release | null>} - Null when there is none
   */
  check(currentVersion: string, withPrereleases: boolean): Promise<Release | null> {
    return fetchNewerRelease(this.feedUrl, currentVersion, withPrereleases);
  }

  /**
   * Returns whether the running system is confirmed, so the other slot is free.
   *
   * @returns {Promise<boolean>} - False while the running system could still fall back
   */
  canInstall(): Promise<boolean> {
    return runsDefaultSystem();
  }

  /**
   * Downloads the update file into the data directory.
   *
   * @param {Release} release - Release to download
   * @param {(percent: number) => void} onProgress - Called with whole percents
   * @returns {Promise<void>} - Resolves once the file is complete
   */
  async download(release: Release, onProgress: (percent: number) => void): Promise<void> {
    await this.cleanUp();
    await downloadFile(release.bundleUrl, UPDATE_BUNDLE_PATH, release.size, onProgress);
  }

  /**
   * Installs the downloaded file.
   *
   * @param {(percent: number) => void} onProgress - Called with whole percents
   * @returns {Promise<void>} - Rejects when RAUC refuses the file
   */
  install(onProgress: (percent: number) => void): Promise<void> {
    return installBundle(UPDATE_BUNDLE_PATH, onProgress);
  }

  /**
   * Deletes the download directory.
   *
   * @returns {Promise<void>} - Resolves once it is gone
   */
  async cleanUp(): Promise<void> {
    await rm(dirname(UPDATE_BUNDLE_PATH), { recursive: true, force: true });
  }

  /**
   * Returns whether the device is connected to a network.
   *
   * @returns {Promise<boolean>} - False while NetworkManager is offline or does not answer
   */
  async isNetworkConnected(): Promise<boolean> {
    try {
      const state = await nmcli(['--terse', '--fields', 'STATE', 'general']);
      return CONNECTED_STATES.includes(state.trim());
    } catch (err: unknown) {
      console.warn('Update: network state not available:', err);
      return false;
    }
  }

  /**
   * Restarts once into the installed version.
   *
   * @returns {Promise<void>} - Resolves once logind accepted the request
   */
  restart(): Promise<void> {
    return rebootIntoUpdate();
  }
}
