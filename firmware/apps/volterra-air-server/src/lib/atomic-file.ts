import {
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  renameSync,
  rmSync,
  writeFileSync,
  existsSync,
} from 'node:fs';
import { mkdir, open, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

interface Waiter {
  resolve: () => void;
  reject: (err: unknown) => void;
}

interface QueuedWrite {
  content: string;
  waiters: Waiter[];
}

interface PathQueue {
  running: boolean;
  queued: QueuedWrite | null;
}

const queues = new Map<string, PathQueue>();
// bumped by every successful sync write, an async write started under an older value is stale
const syncEpochs = new Map<string, number>();

/**
 * Fsyncs a directory so a completed rename survives a power cut. Best effort: a failure is
 * logged, the rename itself has already taken effect.
 * @param {string} dir - Directory to fsync
 * @returns {void}
 */
function fsyncDirSync(dir: string): void {
  try {
    const fd = openSync(dir, 'r');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch (err) {
    console.warn(`fsync of directory ${dir} failed:`, (err as Error).message);
  }
}

/**
 * Fsyncs a directory asynchronously so a completed rename survives a power cut. Best effort:
 * a failure is logged, the rename itself has already taken effect.
 * @param {string} dir - Directory to fsync
 * @returns {Promise<void>} - Resolves once the directory is synced or the failure is logged
 */
async function fsyncDir(dir: string): Promise<void> {
  try {
    const handle = await open(dir, 'r');
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (err) {
    console.warn(`fsync of directory ${dir} failed:`, (err as Error).message);
  }
}

/**
 * Writes a file so that a power cut leaves either the old or the new content, never a
 * truncated mix: write to a sibling temp file, fsync it, rename over the target, fsync the
 * directory. Blocks the event loop, so it is meant for startup and shutdown only. Supersedes
 * any async write for the same path that is queued or in flight.
 *
 * @param {string} path - Destination file path
 * @param {string} content - File content
 * @returns {void}
 */
export function writeFileAtomicSync(path: string, content: string): void {
  const key = resolve(path);
  const dir = dirname(key);
  mkdirSync(dir, { recursive: true });
  // separate temp name, an async write for the same path may be using `.tmp` right now
  const tmpPath = `${key}.sync.tmp`;
  try {
    const fd = openSync(tmpPath, 'w');
    try {
      // writes everything, writeSync may stop after a part of it
      writeFileSync(fd, content);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(tmpPath, key);
  } catch (err) {
    rmSync(tmpPath, { force: true });
    throw err;
  }
  fsyncDirSync(dir);

  syncEpochs.set(key, (syncEpochs.get(key) ?? 0) + 1);
  const queue = queues.get(key);
  if (queue?.queued) {
    const superseded = queue.queued.waiters;
    queue.queued = null;
    for (const waiter of superseded) {
      waiter.resolve();
    }
  }
}

/**
 * Performs one async atomic write: temp file, fsync, rename, directory fsync. The rename is
 * skipped when a sync write for the same path landed meanwhile, so older content can never
 * replace it.
 * @param {string} key - Resolved destination path
 * @param {string} content - File content
 * @returns {Promise<void>} - Resolves once the content is durable or superseded
 */
async function writeOnce(key: string, content: string): Promise<void> {
  const epoch = syncEpochs.get(key) ?? 0;
  const dir = dirname(key);
  const tmpPath = `${key}.tmp`;
  try {
    await mkdir(dir, { recursive: true });
    const handle = await open(tmpPath, 'w');
    try {
      await handle.writeFile(content);
      await handle.sync();
    } finally {
      await handle.close();
    }
    if ((syncEpochs.get(key) ?? 0) !== epoch) {
      await rm(tmpPath, { force: true });
      return;
    }
    // sync rename right after the epoch check, so no sync write can slip in between
    renameSync(tmpPath, key);
  } catch (err) {
    await rm(tmpPath, { force: true }).catch(() => undefined);
    throw err;
  }
  await fsyncDir(dir);
}

/**
 * Runs the queued writes for one path one after another until the queue is empty.
 * @param {string} key - Resolved destination path
 * @param {PathQueue} queue - Queue for that path
 * @returns {Promise<void>} - Resolves when the queue is drained, never rejects
 */
async function drain(key: string, queue: PathQueue): Promise<void> {
  queue.running = true;
  while (queue.queued) {
    const job = queue.queued;
    queue.queued = null;
    try {
      await writeOnce(key, job.content);
      for (const waiter of job.waiters) {
        waiter.resolve();
      }
    } catch (err) {
      for (const waiter of job.waiters) {
        waiter.reject(err);
      }
    }
  }
  queue.running = false;
  queues.delete(key);
}

/**
 * Writes a file atomically without blocking the event loop on fsync. Writes to the same path
 * are serialised; a write requested while another is in flight replaces any content still
 * queued (latest wins), and every caller whose content was replaced resolves once the newer
 * content is on disk.
 *
 * @param {string} path - Destination file path
 * @param {string} content - File content
 * @returns {Promise<void>} - Resolves when this or newer content is durable, rejects on I/O failure
 */
export function writeFileAtomic(path: string, content: string): Promise<void> {
  const key = resolve(path);
  let queue = queues.get(key);
  if (!queue) {
    queue = { running: false, queued: null };
    queues.set(key, queue);
  }
  const target = queue;
  return new Promise<void>((resolvePromise, rejectPromise) => {
    const waiter: Waiter = { resolve: resolvePromise, reject: rejectPromise };
    if (target.queued) {
      target.queued.content = content;
      target.queued.waiters.push(waiter);
    } else {
      target.queued = { content, waiters: [waiter] };
    }
    if (!target.running) {
      void drain(key, target);
    }
  });
}

/**
 * Moves an unreadable file aside as `<path>.corrupt-<timestamp>` so it can be inspected
 * and is not silently overwritten by the next save.
 *
 * @param {string} path - File that failed to parse
 * @returns {string | null} - The new path, or null if the file does not exist or could not be moved
 */
export function quarantineCorruptFile(path: string): string | null {
  if (!existsSync(path)) {
    return null;
  }
  const target = `${path}.corrupt-${Date.now()}`;
  try {
    renameSync(path, target);
    return target;
  } catch {
    return null;
  }
}
