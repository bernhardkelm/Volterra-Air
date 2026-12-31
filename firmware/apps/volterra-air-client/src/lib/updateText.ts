import type { UpdateStatus } from '@volterra/types';

const BYTES_PER_MB = 1_000_000;

/**
 * Formats a download size.
 *
 * @param {number} bytes - Size in bytes
 * @returns {string} - Whole megabytes, e.g. `417 MB`
 */
export function formatSize(bytes: number): string {
  return `${Math.round(bytes / BYTES_PER_MB)} MB`;
}

/**
 * Describes what the updater does or found, in one sentence.
 *
 * @param {UpdateStatus} status - Current update status
 * @param {string | null} installedVersion - Version that was just installed
 * @returns {string | null} - Sentence, null when there is nothing to say
 */
export function describeUpdate(
  status: UpdateStatus,
  installedVersion: string | null,
): string | null {
  const target = status.targetVersion ?? '';
  switch (status.phase) {
    case 'checking':
      return 'Looking for a new version…';
    case 'downloading':
      return `Downloading version ${target}. Music keeps playing.`;
    case 'installing':
      return `Installing version ${target}. Music keeps playing.`;
    case 'ready':
      return status.error === null
        ? `Version ${target} is ready. Restart now or any time later to use it.`
        : `${status.error}. Version ${target} is still ready.`;
    case 'restarting':
      return `Restarting into version ${target}. This takes a few minutes, the page reconnects by itself.`;
    case 'verifying':
      return `Version ${target} is running and checks itself. This takes about two minutes.`;
    case 'idle':
      break;
  }
  if (status.error !== null) {
    return `${status.error}.`;
  }
  if (installedVersion !== null) {
    return `Version ${installedVersion} is installed and works.`;
  }
  if (status.available !== null) {
    return `Version ${status.available.version} is available (${formatSize(status.available.size)}).`;
  }
  if (status.upToDate) {
    return 'This is the newest version.';
  }
  if (status.failedVersion !== null) {
    return `Version ${status.failedVersion} did not work on this device. Version ${status.currentVersion ?? ''} is back, nothing was lost.`;
  }
  return null;
}
