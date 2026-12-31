import type { AccessRequest, WifiNetwork } from '@volterra/types';
import { parseAccessRequest } from '../access/access-request.js';
import type { Validated } from '../validate.js';
import type { WifiTarget } from './backend.js';
import { ssidFromHex } from './ssid.js';

const MAX_SSID_BYTES = 32;
const MIN_PSK_LENGTH = 8;
const MAX_PSK_LENGTH = 63;
/** A WPA key can also be given as 64 hex digits. */
const RAW_PSK = /^[0-9a-f]{64}$/i;
const CONTROL_CHARACTER = /\p{Cc}/u;

/** Validated setup form. */
export interface SetupSubmission {
  target: WifiTarget;
  country: string;
  access: AccessRequest | null;
}

/**
 * Validates a Wi-Fi password. The length counts bytes, as WPA does.
 *
 * @param {unknown} v - Untrusted value
 * @returns {Validated<string>} - Password, or an error without the password in it
 */
function parsePassword(v: unknown): Validated<string> {
  if (typeof v !== 'string' || v === '') {
    return { ok: false, error: 'This network needs a password' };
  }
  const length = Buffer.byteLength(v, 'utf-8');
  const validLength = length >= MIN_PSK_LENGTH && length <= MAX_PSK_LENGTH;
  if (CONTROL_CHARACTER.test(v) || !(validLength || RAW_PSK.test(v))) {
    return {
      ok: false,
      error: `Wi-Fi password must have ${MIN_PSK_LENGTH} to ${MAX_PSK_LENGTH} characters`,
    };
  }
  return { ok: true, value: v };
}

/**
 * Validates the name of a hidden network.
 *
 * @param {unknown} v - Untrusted value
 * @returns {Validated<string>} - Name, unchanged because spaces count
 */
function parseHiddenName(v: unknown): Validated<string> {
  if (typeof v !== 'string' || v === '' || CONTROL_CHARACTER.test(v)) {
    return { ok: false, error: 'Network name is missing' };
  }
  if (Buffer.byteLength(v, 'utf-8') > MAX_SSID_BYTES) {
    return { ok: false, error: `Network name must have at most ${MAX_SSID_BYTES} characters` };
  }
  return { ok: true, value: v };
}

/**
 * Resolves the network part of the form against the scan.
 *
 * @param {Record<string, unknown>} body - Request body
 * @param {readonly WifiNetwork[]} networks - Networks of the current session
 * @returns {Validated<WifiTarget>} - Network to join, or an error
 */
function parseTarget(
  body: Record<string, unknown>,
  networks: readonly WifiNetwork[],
): Validated<WifiTarget> {
  if (typeof body.networkId === 'string') {
    const network = networks.find(({ id }) => id === body.networkId);
    const ssid = network === undefined ? null : ssidFromHex(network.id);
    if (network === undefined || ssid === null || network.security === 'unsupported') {
      return { ok: false, error: 'This network can not be used' };
    }
    const { security } = network;
    if (security === 'open') {
      return { ok: true, value: { ssid, security, hidden: false, password: null } };
    }
    const password = parsePassword(body.password);
    return password.ok
      ? { ok: true, value: { ssid, security, hidden: false, password: password.value } }
      : password;
  }

  const name = parseHiddenName(body.hiddenName);
  if (!name.ok) {
    return name;
  }
  if (body.password === null || body.password === undefined || body.password === '') {
    return {
      ok: true,
      value: { ssid: name.value, security: 'open', hidden: true, password: null },
    };
  }
  const password = parsePassword(body.password);
  return password.ok
    ? {
        ok: true,
        value: { ssid: name.value, security: 'wpa', hidden: true, password: password.value },
      }
    : password;
}

/**
 * Validates the body of a connect request.
 *
 * @param {Record<string, unknown>} body - Untrusted request body
 * @param {readonly WifiNetwork[]} networks - Networks of the current session
 * @param {readonly string[]} countries - Accepted country codes
 * @returns {Validated<SetupSubmission>} - Validated form, or an error without any password
 */
export function parseConnectRequest(
  body: Record<string, unknown>,
  networks: readonly WifiNetwork[],
  countries: readonly string[],
): Validated<SetupSubmission> {
  const target = parseTarget(body, networks);
  if (!target.ok) {
    return target;
  }
  const { country } = body;
  if (typeof country !== 'string' || !countries.includes(country)) {
    return { ok: false, error: 'Country is missing' };
  }
  const access = parseAccessRequest(body.access);
  if (!access.ok) {
    return access;
  }
  return { ok: true, value: { target: target.value, country, access: access.value } };
}
