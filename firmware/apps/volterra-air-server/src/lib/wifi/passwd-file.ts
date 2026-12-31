import { randomUUID } from 'node:crypto';
import { open, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { setupDir } from '../setup-dir.js';

/**
 * Builds the content of an nmcli passwd-file. Every byte is written as an octal escape, so
 * spaces at the ends, backslashes and quotes of a password reach NetworkManager unchanged.
 *
 * @param {string} psk - Wi-Fi password
 * @returns {string} - File content
 */
function passwdFileContent(psk: string): string {
  const escaped = [...Buffer.from(psk, 'utf-8')]
    .map((byte) => `\\${byte.toString(8).padStart(3, '0')}`)
    .join('');
  return `802-11-wireless-security.psk:${escaped}\n`;
}

/**
 * Runs a function with the path of an nmcli passwd-file. The file has mode 0600 and no name in
 * the file system, the child opens it through the descriptor of this process.
 *
 * @param {string} psk - Wi-Fi password
 * @param {(path: string) => Promise<T>} use - Receives the path, valid until its promise settles
 * @returns {Promise<T>} - Result of `use`
 */
export async function withPasswdFile<T>(
  psk: string,
  use: (path: string) => Promise<T>,
): Promise<T> {
  const path = join(setupDir(), `passwd-${randomUUID()}`);
  const file = await open(path, 'wx+', 0o600);
  try {
    await unlink(path);
    await file.writeFile(passwdFileContent(psk));
    return await use(`/proc/${process.pid}/fd/${file.fd}`);
  } finally {
    await file.close();
  }
}
