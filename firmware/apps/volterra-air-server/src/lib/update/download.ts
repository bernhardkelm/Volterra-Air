import { createWriteStream } from 'node:fs';
import { mkdir, statfs } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable, Transform } from 'node:stream';
import type { TransformCallback } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';

/** Ends a download that no longer receives anything. */
const STALL_TIMEOUT_MS = 60_000;
/** Kept free for settings and logs on the same partition. */
const RESERVED_BYTES = 200 * 1024 * 1024;

/** Failed download with a message for the web UI. */
class DownloadError extends Error {}

/**
 * Throws when the partition cannot hold the download.
 *
 * @param {string} dir - Existing directory on the partition
 * @param {number} size - Bytes to store
 * @returns {Promise<void>} - Rejects when there is not enough space
 */
async function requireSpace(dir: string, size: number): Promise<void> {
  const { bavail, bsize } = await statfs(dir);
  if (bavail * bsize < size + RESERVED_BYTES) {
    throw new Error('Not enough free space for the download');
  }
}

/**
 * Downloads a file of a known size.
 *
 * @param {string} url - Address, redirects are followed
 * @param {string} path - Destination, its directory is created
 * @param {number} size - Expected size in bytes, any other size is an error
 * @param {(percent: number) => void} onProgress - Called with whole percents
 * @returns {Promise<void>} - Resolves once the file is complete, rejects otherwise
 */
export async function downloadFile(
  url: string,
  path: string,
  size: number,
  onProgress: (percent: number) => void,
): Promise<void> {
  const dir = dirname(path);
  await mkdir(dir, { recursive: true });
  await requireSpace(dir, size);

  const abort = new AbortController();
  const stall = setTimeout(() => {
    abort.abort();
  }, STALL_TIMEOUT_MS);
  let received = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _encoding: BufferEncoding, done: TransformCallback): void {
      stall.refresh();
      received += chunk.length;
      if (received > size) {
        done(new DownloadError('The download is larger than announced'));
        return;
      }
      onProgress(Math.floor((received / size) * 100));
      done(null, chunk);
    },
  });

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'volterra-air' },
      signal: abort.signal,
    });
    if (!res.ok || res.body === null) {
      throw new DownloadError(`The download failed with HTTP ${res.status}`);
    }
    const body = Readable.fromWeb(res.body as ReadableStream<Uint8Array>);
    await pipeline(body, counter, createWriteStream(path), { signal: abort.signal });
  } catch (err: unknown) {
    if (err instanceof DownloadError) {
      throw err;
    }
    // everything else comes from the connection or the disk, with texts like "terminated"
    throw new DownloadError('The download was interrupted, check the internet connection', {
      cause: err,
    });
  } finally {
    clearTimeout(stall);
  }
  if (received !== size) {
    throw new Error('The download is incomplete');
  }
}
