/** Base path of the REST API. Relative so it works behind the Vite dev proxy and in production. */
const API_BASE = '/api';
/** Upper bound for a request including its body, so a hung call never blocks the save queues. */
const DEFAULT_TIMEOUT_MS = 10_000;

/** Error thrown for failed REST calls. `status` is 0 for network failures. */
export class ApiError extends Error {
  readonly status: number;

  /**
   * Creates an API error carrying the HTTP status.
   *
   * @param {string} message - Human-readable error message
   * @param {number} status - HTTP status code, or 0 when the request never got a response
   */
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** Options for a single REST call. `body` is JSON-encoded when present. */
export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  /** Abort after this many ms, defaults to DEFAULT_TIMEOUT_MS */
  timeoutMs?: number;
}

/**
 * Builds an API path from a template literal, encoding every interpolated value as one path
 * segment, e.g. apiPath`/animations/${id}/test`.
 *
 * @param {TemplateStringsArray} strings - Literal parts of the template
 * @param {Array<string | number>} segments - Interpolated path segments
 * @returns {string} - Path below /api with all segments URI-encoded
 */
export function apiPath(
  strings: TemplateStringsArray,
  ...segments: Array<string | number>
): string {
  return strings.reduce(
    (path, part, i) =>
      i < segments.length ? path + part + encodeURIComponent(segments[i] ?? '') : path + part,
    '',
  );
}

/**
 * Returns whether a caught value is the abort raised by AbortSignal.timeout().
 *
 * @param {unknown} err - Caught value
 * @returns {boolean} - True for a timeout abort
 */
function isTimeout(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'TimeoutError';
}

/**
 * Extracts a readable message from a failed response. Uses the `{ error }` field of a JSON
 * body when present, otherwise falls back to the HTTP status line (5xx bodies may be HTML).
 *
 * @param {Response} res - Non-ok response
 * @returns {Promise<string>} - Error message
 */
async function readErrorMessage(res: Response): Promise<string> {
  const fallback = `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}`;
  try {
    const parsed: unknown = JSON.parse(await res.text());
    if (typeof parsed === 'object' && parsed !== null && 'error' in parsed) {
      const { error } = parsed as { error: unknown };
      if (typeof error === 'string' && error) {
        return error;
      }
    }
  } catch {
    // body missing or not JSON, fall back to the status line
  }
  return fallback;
}

/**
 * Performs a REST call against the server API and throws an ApiError unless the response is ok.
 * The call is aborted after `opts.timeoutMs` (10 s by default) and then fails with status 0.
 *
 * @param {string} path - Path below /api, starting with '/'
 * @param {ApiOptions} [opts] - Method and optional JSON body
 * @returns {Promise<Response>} - The ok response (body not yet consumed)
 */
export async function api(path: string, opts: ApiOptions = {}): Promise<Response> {
  const init: RequestInit = {
    method: opts.method ?? 'GET',
    signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  };
  if (opts.body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, init);
  } catch (err) {
    throw new ApiError(isTimeout(err) ? 'Request timed out' : 'Server unreachable', 0);
  }
  if (!res.ok) {
    throw new ApiError(await readErrorMessage(res), res.status);
  }
  return res;
}

/**
 * Performs a REST call and parses the JSON response body.
 *
 * @param {string} path - Path below /api, starting with '/'
 * @param {ApiOptions} [opts] - Method and optional JSON body
 * @returns {Promise<T>} - Parsed response body
 */
export async function apiJson<T>(path: string, opts: ApiOptions = {}): Promise<T> {
  const res = await api(path, opts);
  try {
    return (await res.json()) as T;
  } catch (err) {
    // the timeout signal also aborts reading the body
    throw isTimeout(err)
      ? new ApiError('Request timed out', 0)
      : new ApiError('Invalid response from server', res.status);
  }
}

/**
 * Normalises an unknown thrown value to a message string.
 *
 * @param {unknown} err - Caught value
 * @returns {string} - Error message
 */
export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
