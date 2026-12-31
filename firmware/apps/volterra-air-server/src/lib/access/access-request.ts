import { readFile } from 'node:fs/promises';
import type { AccessRequest } from '@volterra/types';
import type { Validated } from '../validate.js';

// the root helper firmware/systemd/volterra-access checks the same rules again
const USER_NAME = /^[a-z][a-z0-9_-]{0,30}$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const CONTROL_CHARACTER = /\p{Cc}/u;
const RESERVED_NAMES: readonly string[] = ['root', 'volterra', 'owntone', 'nobody'];
/** Range of user IDs that belong to people, below and above are system accounts. */
const MIN_USER_ID = 1000;
const MAX_USER_ID = 59_999;

/**
 * Validates the SSH part of the setup form.
 *
 * @param {unknown} v - Untrusted value, null or undefined when SSH was not filled in
 * @returns {Validated<AccessRequest | null>} - User name and password, null for no change
 */
export function parseAccessRequest(v: unknown): Validated<AccessRequest | null> {
  if (v === null || v === undefined) {
    return { ok: true, value: null };
  }
  const { userName, password } = v as { userName?: unknown; password?: unknown };
  if (typeof userName !== 'string' || !USER_NAME.test(userName)) {
    return {
      ok: false,
      error:
        'SSH user name must start with a letter and use only a-z, 0-9, _ and -, at most 31 characters',
    };
  }
  if (
    typeof password !== 'string' ||
    [...password].length < MIN_PASSWORD_LENGTH ||
    [...password].length > MAX_PASSWORD_LENGTH ||
    CONTROL_CHARACTER.test(password)
  ) {
    return {
      ok: false,
      error: `SSH password must have ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters`,
    };
  }
  return { ok: true, value: { userName, password } };
}

/**
 * Returns whether a user name belongs to the system: a reserved name, an account outside the
 * range for people, or a group without a user of that name.
 *
 * @param {string} userName - Syntactically valid user name
 * @returns {Promise<boolean>} - True when the name must be refused
 */
export async function isSystemAccount(userName: string): Promise<boolean> {
  if (RESERVED_NAMES.includes(userName)) {
    return true;
  }
  const [users, groups] = await Promise.all([
    readFile('/etc/passwd', 'utf-8'),
    readFile('/etc/group', 'utf-8'),
  ]);
  const prefix = `${userName}:`;
  const user = users.split('\n').find((line) => line.startsWith(prefix));
  if (user === undefined) {
    return groups.split('\n').some((line) => line.startsWith(prefix));
  }
  const id = Number(user.split(':')[2]);
  return !(id >= MIN_USER_ID && id <= MAX_USER_ID);
}
