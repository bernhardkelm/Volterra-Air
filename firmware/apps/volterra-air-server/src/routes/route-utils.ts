import type { Request, Response } from 'express';
import { isRecord } from '../lib/is-record.js';

/**
 * Returns the parsed JSON body as a record. Express 5 leaves `req.body` undefined when no JSON
 * body was sent, so this yields an empty record instead and field validation answers with 400.
 *
 * @param {Request} req - Express request
 * @returns {Record<string, unknown>} - Parsed body fields, empty when the body is not an object
 */
export function bodyOf(req: Request): Record<string, unknown> {
  const body: unknown = req.body;
  return isRecord(body) ? body : {};
}

/**
 * Parses a named route parameter as a safe integer and writes a 400 response if it
 * is missing or not a valid safe integer. Returns null when the response has been
 * sent so callers can return early.
 *
 * @param {Request} req - Express request
 * @param {Response} res - Express response, written on failure
 * @param {string} paramName - Name of the route parameter (e.g. 'encoderIndex')
 * @returns {number | null} - Parsed integer, or null if validation failed
 */
export function requireIntParam(req: Request, res: Response, paramName: string): number | null {
  const raw = (req.params as Record<string, string | undefined>)[paramName] ?? '';
  // Number() rejects trailing garbage ("1abc") that parseInt would silently accept
  const n = raw.trim() === '' ? NaN : Number(raw);
  if (!Number.isSafeInteger(n)) {
    res.status(400).json({ error: `${paramName} must be an integer` });
    return null;
  }
  return n;
}

/**
 * Maps an error with an explicit numeric 4xx `code` property to that HTTP status and its
 * message. Any other error is logged and answered with a generic 500. Used by animation CRUD
 * routes where the store throws coded errors for validation, permission and not-found cases.
 *
 * @param {Response} res - Express response
 * @param {unknown} err - The caught error
 * @returns {void}
 */
export function respondCodedError(res: Response, err: unknown): void {
  const code =
    typeof err === 'object' && err !== null ? (err as { code?: unknown }).code : undefined;
  if (typeof code === 'number' && Number.isInteger(code) && code >= 400 && code <= 499) {
    res.status(code).json({ error: err instanceof Error ? err.message : String(err) });
    return;
  }
  console.error('Request failed:', err);
  res.status(500).json({ error: 'Internal server error' });
}
