import type { AccessRequest, WifiConnectRequest, WifiNetwork } from '@volterra/types';
import {
  MAX_SSH_PASSWORD_LENGTH,
  MAX_SSID_BYTES,
  MAX_WIFI_PASSWORD_BYTES,
  MIN_SSH_PASSWORD_LENGTH,
  MIN_WIFI_PASSWORD_BYTES,
  RAW_WIFI_KEY,
  SSH_USER_NAME,
} from '@/lib/limits.js';

/** `networkId` of the entry for a network that does not announce its name. */
export const HIDDEN_NETWORK = 'hidden';

/** What the setup form holds while it is filled in. */
export interface SetupForm {
  /** Id from the scan, HIDDEN_NETWORK, or empty while nothing is chosen */
  networkId: string;
  hiddenName: string;
  password: string;
  country: string;
  /** SSH login to set up, null leaves SSH as it is */
  access: AccessRequest | null;
}

/**
 * Counts the bytes of a text as the network sees them.
 *
 * @param {string} text - Text to measure
 * @returns {number} - UTF-8 length
 */
function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * Finds the first problem in the network part of the form.
 *
 * @param {SetupForm} form - Current input
 * @param {WifiNetwork | undefined} network - Chosen network, undefined for a hidden one
 * @returns {string | null} - Message for the user, null when it is complete
 */
function networkProblem(form: SetupForm, network: WifiNetwork | undefined): string | null {
  const hidden = form.networkId === HIDDEN_NETWORK;
  if (!hidden && network === undefined) {
    return 'Choose a network';
  }
  if (hidden && form.hiddenName === '') {
    return 'Enter the network name';
  }
  if (hidden && byteLength(form.hiddenName) > MAX_SSID_BYTES) {
    return `Network name can have at most ${MAX_SSID_BYTES} characters`;
  }
  if (network?.security === 'open' || (hidden && form.password === '')) {
    return null;
  }
  const length = byteLength(form.password);
  const fits = length >= MIN_WIFI_PASSWORD_BYTES && length <= MAX_WIFI_PASSWORD_BYTES;
  return fits || RAW_WIFI_KEY.test(form.password)
    ? null
    : `Wi-Fi password needs ${MIN_WIFI_PASSWORD_BYTES} to ${MAX_WIFI_PASSWORD_BYTES} characters`;
}

/**
 * Finds the first problem in an SSH login.
 *
 * @param {AccessRequest} access - User name and password
 * @returns {string | null} - Message for the user, null when it can be used
 */
export function accessProblem(access: AccessRequest): string | null {
  if (!SSH_USER_NAME.test(access.userName)) {
    return 'User name must start with a letter and use only a-z, 0-9, _ and -';
  }
  const length = [...access.password].length;
  return length >= MIN_SSH_PASSWORD_LENGTH && length <= MAX_SSH_PASSWORD_LENGTH
    ? null
    : `Password needs ${MIN_SSH_PASSWORD_LENGTH} to ${MAX_SSH_PASSWORD_LENGTH} characters`;
}

/**
 * Finds the first problem in the form.
 *
 * @param {SetupForm} form - Current input
 * @param {readonly WifiNetwork[]} networks - Networks of the scan
 * @returns {string | null} - Message for the user, null when the form can be sent
 */
export function setupFormProblem(form: SetupForm, networks: readonly WifiNetwork[]): string | null {
  const problem = networkProblem(
    form,
    networks.find(({ id }) => id === form.networkId),
  );
  if (problem !== null) {
    return problem;
  }
  return form.country === '' ? 'Choose the country' : null;
}

/**
 * Builds the request from a form without problems.
 *
 * @param {SetupForm} form - Complete input
 * @returns {WifiConnectRequest} - Request body
 */
export function toConnectRequest(form: SetupForm): WifiConnectRequest {
  const hidden = form.networkId === HIDDEN_NETWORK;
  return {
    networkId: hidden ? null : form.networkId,
    hiddenName: hidden ? form.hiddenName : null,
    password: form.password === '' ? null : form.password,
    country: form.country,
    access: form.access,
  };
}
