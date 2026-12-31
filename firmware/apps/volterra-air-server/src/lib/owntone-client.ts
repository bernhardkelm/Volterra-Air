import type { OwnToneOutput } from '@volterra/types';
import { outputEntries, parseOutput } from './owntone-parse.js';

const BASE_URL = process.env.OWNTONE_URL ?? 'http://localhost:3689';

/** Default timeout for OwnTone REST calls. */
const DEFAULT_TIMEOUT_MS = 5_000;
/** Selecting an AirPlay output makes OwnTone probe the device, which can take several seconds. */
const SELECT_TIMEOUT_MS = 15_000;
/** Minimum gap between two logs about skipped output entries. */
const INVALID_LOG_INTERVAL_MS = 60_000;

let lastInvalidLogAt = 0;

/**
 * Sends a request to the OwnTone REST API.
 * Throws an Error on non-2xx responses, a TimeoutError/TypeError when OwnTone is slow or
 * unreachable and an AbortError when `signal` aborts. Returns undefined for 204 or empty bodies.
 * @param {string} method - HTTP method
 * @param {string} path - API path, e.g. '/api/outputs'
 * @param {unknown} body - Optional JSON request body
 * @param {number} timeoutMs - Abort the request after this many milliseconds
 * @param {AbortSignal} signal - Optional caller signal that aborts the request early
 * @returns {Promise<T>} - Parsed JSON response body
 */
async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
  signal?: AbortSignal,
): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`OwnTone ${method} ${path} → ${res.status}: ${text}`);
  }

  if (res.status === 204 || res.headers.get('content-length') === '0') {
    return undefined as T;
  }

  return res.json() as Promise<T>;
}

/**
 * Logs skipped output entries, at most once per INVALID_LOG_INTERVAL_MS.
 * @param {string[]} reasons - Rejection reason per skipped entry
 * @returns {void}
 */
function logInvalidOutputs(reasons: string[]): void {
  const now = Date.now();
  if (now - lastInvalidLogAt < INVALID_LOG_INTERVAL_MS) {
    return;
  }
  lastInvalidLogAt = now;
  console.warn(`OwnTone: skipped ${reasons.length} invalid output(s): ${reasons.join('; ')}`);
}

/**
 * Fetches the current list of OwnTone audio outputs. Each entry is validated, invalid
 * entries are skipped and logged (rate limited) so one bad entry cannot fail the whole run.
 * Throws when the body carries no outputs array, so a malformed response is not mistaken
 * for "no speakers".
 * @param {AbortSignal} signal - Optional signal that aborts the request early
 * @returns {Promise<OwnToneOutput[]>} - All valid audio outputs known to OwnTone
 */
export async function getOutputs(signal?: AbortSignal): Promise<OwnToneOutput[]> {
  const data = await request<unknown>('GET', '/api/outputs', undefined, DEFAULT_TIMEOUT_MS, signal);
  const entries = outputEntries(data);
  if (entries === null) {
    throw new Error('OwnTone GET /api/outputs returned no outputs array');
  }
  const outputs: OwnToneOutput[] = [];
  const invalid: string[] = [];
  for (const entry of entries) {
    const parsed = parseOutput(entry);
    if (typeof parsed === 'string') {
      invalid.push(parsed);
    } else {
      outputs.push(parsed);
    }
  }
  if (invalid.length > 0) {
    logInvalidOutputs(invalid);
  }
  return outputs;
}

/**
 * Updates an OwnTone output's selected state and/or volume. Volume is rounded and clamped
 * to an integer 0 to 100 because OwnTone ignores non-integer values.
 * @param {number} id - OwnTone output ID
 * @param {{ selected?: boolean; volume?: number }} patch - Fields to update, omitted ones stay
 * @param {AbortSignal} signal - Optional signal that aborts the request early
 * @returns {Promise<void>}
 */
export async function setOutput(
  id: number,
  patch: { selected?: boolean; volume?: number },
  signal?: AbortSignal,
): Promise<void> {
  const body: { selected?: boolean; volume?: number } = {};
  if (patch.selected !== undefined) {
    body.selected = patch.selected;
  }
  if (patch.volume !== undefined) {
    body.volume = Math.max(0, Math.min(100, Math.round(patch.volume)));
  }
  const timeout = patch.selected === true ? SELECT_TIMEOUT_MS : DEFAULT_TIMEOUT_MS;
  await request<void>('PUT', `/api/outputs/${id}`, body, timeout, signal);
}
