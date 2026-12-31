/**
 * What the updater does right now: `ready` waits for the restart into the new version,
 * `verifying` is the new version until the health check has confirmed it.
 */
export type UpdatePhase =
  'idle' | 'checking' | 'downloading' | 'installing' | 'ready' | 'restarting' | 'verifying';

/** A published version that is newer than the running one. */
export interface AvailableUpdate {
  version: string;
  /** Size of the download in bytes. */
  size: number;
  /** Page with the release notes. */
  notesUrl: string;
}

/** Answer of GET /api/update, also pushed over the WebSocket on every change. */
export interface UpdateStatus {
  /** False when the server does not run from a system image, everything else is then unset. */
  supported: boolean;
  currentVersion: string | null;
  phase: UpdatePhase;
  /** Percent of the download or the installation, null in all other phases. */
  progress: number | null;
  /** Result of the last check, null before the first one and when there is nothing newer. */
  available: AvailableUpdate | null;
  /** True when the last check found nothing newer. */
  upToDate: boolean;
  /** Version the phases from `downloading` to `verifying` are about. */
  targetVersion: string | null;
  /** Version that did not pass the health check, the device then returned to the current one. */
  failedVersion: string | null;
  /** Readable reason why the last check or installation failed. */
  error: string | null;
}
