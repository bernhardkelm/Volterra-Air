import type { Request, Response, NextFunction } from 'express';

/**
 * Catches unmatched routes and responds with 404.
 *
 * @param {Request} _req - Incoming Express request (unused)
 * @param {Response} res - Express response
 * @returns {void}
 */
export function notFound(_req: Request, res: Response): void {
  res.status(404).json({ error: 'Not found' });
}

/**
 * Reads an HTTP status from an error thrown by middleware such as body-parser
 * (`status` or `statusCode`, e.g. 400 malformed JSON, 413 payload too large).
 *
 * @param {unknown} err - The thrown error value
 * @returns {number} - A 4xx/5xx status, 500 when none is present or valid
 */
function statusOf(err: unknown): number {
  if (typeof err !== 'object' || err === null) {
    return 500;
  }
  const e = err as { status?: unknown; statusCode?: unknown };
  const status = e.status ?? e.statusCode;
  return typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599
    ? status
    : 500;
}

/**
 * Returns whether an error is body-parser's report of malformed JSON, its message quotes a part
 * of the body and could repeat a password.
 *
 * @param {unknown} err - The thrown error value
 * @returns {boolean} - True for a JSON parse failure
 */
function isParseFailure(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { type?: unknown }).type === 'entity.parse.failed'
  );
}

/**
 * Global Express error handler. Responds with the error's HTTP status (500 by default). Client
 * errors carry the error's message, except for malformed JSON. Server errors are logged and
 * answered with a generic message so internals such as filesystem paths do not leak. Delegates to
 * Express's default handler if the response has already started, as Express requires.
 *
 * @param {unknown} err - The thrown error value
 * @param {Request} req - Incoming Express request
 * @param {Response} res - Express response
 * @param {NextFunction} next - Next middleware, used when headers are already sent
 * @returns {void}
 */
export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(err);
    return;
  }
  const status = statusOf(err);
  if (status >= 500) {
    console.error(`${req.method} ${req.originalUrl} failed:`, err);
    res.status(status).json({ error: 'Internal server error' });
    return;
  }
  if (isParseFailure(err)) {
    res.status(status).json({ error: 'Malformed JSON body' });
    return;
  }
  const msg = err instanceof Error ? err.message : String(err);
  res.status(status).json({ error: msg });
}
