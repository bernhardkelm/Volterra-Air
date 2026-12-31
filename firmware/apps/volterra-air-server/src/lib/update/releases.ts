import type { AvailableUpdate } from '@volterra/types';
import { isRecord } from '../is-record.js';
import { compareVersions, isPrerelease, isVersion } from './version.js';

const REQUEST_TIMEOUT_MS = 15_000;
const BUNDLE_SUFFIX = '.raucb';
const RATE_LIMIT_STATUSES: readonly number[] = [403, 429];

/** Published update with the address of its file. */
export interface Release extends AvailableUpdate {
  bundleUrl: string;
}

/**
 * Reads one entry of GitHub's release list.
 *
 * @param {unknown} v - Entry of the list
 * @returns {Release | null} - Null for drafts and releases without a version or update file
 */
function parseRelease(v: unknown): Release | null {
  if (!isRecord(v) || v.draft === true || typeof v.tag_name !== 'string') {
    return null;
  }
  const version = v.tag_name.replace(/^v/, '');
  const { html_url: notesUrl, assets } = v;
  if (!isVersion(version) || typeof notesUrl !== 'string' || !Array.isArray(assets)) {
    return null;
  }
  for (const asset of assets as unknown[]) {
    if (!isRecord(asset)) {
      continue;
    }
    const { name, size, browser_download_url: bundleUrl } = asset;
    if (
      typeof name === 'string' &&
      name.endsWith(BUNDLE_SUFFIX) &&
      typeof size === 'number' &&
      typeof bundleUrl === 'string'
    ) {
      return { version, size, notesUrl, bundleUrl };
    }
  }
  return null;
}

/**
 * Picks the newest release a device should be offered.
 *
 * @param {unknown} list - GitHub's release list
 * @param {string} currentVersion - Version the device runs
 * @param {boolean} withPrereleases - Whether test versions count too
 * @returns {Release | null} - Null when there is nothing newer
 */
export function pickRelease(
  list: unknown,
  currentVersion: string,
  withPrereleases: boolean,
): Release | null {
  if (!Array.isArray(list)) {
    throw new Error('GitHub sent an unexpected answer');
  }
  let newest: Release | null = null;
  for (const entry of list as unknown[]) {
    const release = parseRelease(entry);
    if (release === null || (isPrerelease(release.version) && !withPrereleases)) {
      continue;
    }
    if (compareVersions(release.version, newest?.version ?? currentVersion) > 0) {
      newest = release;
    }
  }
  return newest;
}

/**
 * Asks GitHub for a newer release.
 *
 * @param {string} feedUrl - Address of the release list
 * @param {string} currentVersion - Version the device runs
 * @param {boolean} withPrereleases - Whether test versions count too
 * @returns {Promise<Release | null>} - Null when there is nothing newer
 */
export async function fetchNewerRelease(
  feedUrl: string,
  currentVersion: string,
  withPrereleases: boolean,
): Promise<Release | null> {
  let res: Response;
  try {
    res = await fetch(feedUrl, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'volterra-air' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err: unknown) {
    throw new Error('GitHub cannot be reached, check the internet connection', { cause: err });
  }
  if (RATE_LIMIT_STATUSES.includes(res.status)) {
    throw new Error('GitHub limits the number of checks, try again in an hour');
  }
  if (!res.ok) {
    throw new Error(`GitHub answered with HTTP ${res.status}`);
  }
  return pickRelease(await res.json(), currentVersion, withPrereleases);
}
