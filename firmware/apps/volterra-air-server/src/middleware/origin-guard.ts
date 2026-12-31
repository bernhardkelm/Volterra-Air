import type { IncomingMessage } from 'node:http';
import { hostname, networkInterfaces } from 'node:os';
import type { Request, Response, NextFunction } from 'express';

/**
 * Returns whether a hostname or IP literal refers to the loopback interface.
 *
 * @param {string} name - Lower-case hostname or IP literal without brackets or port
 * @returns {boolean} - True for `localhost`, `*.localhost`, 127.0.0.0/8 and ::1 (also IPv4-mapped)
 */
function isLoopback(name: string): boolean {
  return (
    name === 'localhost' ||
    name.endsWith('.localhost') ||
    name === '::1' ||
    /^(::ffff:)?127\.\d+\.\d+\.\d+$/.test(name)
  );
}

/**
 * Reads the extra host names from the comma-separated `ALLOWED_HOSTS` environment variable,
 * e.g. a DNS name the router hands out for the device.
 *
 * @returns {string[]} - Lower-case host names, empty when the variable is unset
 */
function allowedHosts(): string[] {
  return (process.env.ALLOWED_HOSTS ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter((h) => h !== '');
}

/**
 * Hostnames that refer to this device: loopback, its hostname (plain and mDNS `.local`), the
 * addresses of its own network interfaces and the names from `ALLOWED_HOSTS`. Recomputed on each
 * check because interface addresses change (DHCP renewals, Wi-Fi reconnects).
 *
 * @returns {Set<string>} - Lower-case hostnames and IP literals without brackets or port
 */
function localNames(): Set<string> {
  const host = hostname().toLowerCase();
  const names = new Set<string>(['localhost', host, `${host}.local`, ...allowedHosts()]);
  for (const addrs of Object.values(networkInterfaces())) {
    for (const addr of addrs ?? []) {
      names.add(addr.address.toLowerCase());
    }
  }
  return names;
}

/**
 * Extracts the hostname from a Host header value.
 *
 * @param {string} value - Host header (`name:port`)
 * @returns {string | null} - Lower-case hostname without IPv6 brackets, or null if unparsable
 */
function hostOf(value: string): string | null {
  try {
    return new URL(`http://${value}`).hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch {
    return null;
  }
}

/**
 * Parses an Origin header into hostname and effective port.
 *
 * @param {string} value - Origin (`http://name:port`), `null` for opaque origins
 * @returns {{ host: string; port: number } | null} - Lower-case hostname without IPv6 brackets and
 *   the explicit or scheme default port, or null if unparsable or not http(s)
 */
function parseOrigin(value: string): { host: string; port: number } | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return null;
  }
  const port = url.port === '' ? (url.protocol === 'https:' ? 443 : 80) : Number(url.port);
  return { host: url.hostname.toLowerCase().replace(/^\[|\]$/g, ''), port };
}

/**
 * Returns whether a Host header names this device.
 *
 * @param {string | undefined} header - Host header value
 * @returns {boolean} - False when it is missing, unparsable or names another host
 */
export function isLocalHost(header: string | undefined): boolean {
  const host = header === undefined ? null : hostOf(header);
  return host !== null && localNames().has(host);
}

/**
 * Decides whether a request may reach the API or WebSocket.
 *
 * The API has no authentication, so this blocks the two ways a web page could reach it through
 * a browser on the LAN: cross-site requests (a foreign `Origin`, e.g. a `no-cors` POST to
 * /api/system/shutdown from any website, including one served on `localhost` of another LAN
 * machine or by another service on this device) and DNS rebinding (a foreign `Host`).
 *
 * Rules: the Host header must name this device. Requests without an `Origin` (curl, same-origin
 * GETs) are allowed. An `Origin` must name this device and use the port the request arrived on.
 * A loopback `Origin`, or one with another port (the Vite dev proxy on :5173), is accepted only
 * when the TCP peer itself is loopback.
 *
 * @param {IncomingMessage} req - Incoming HTTP request or WebSocket upgrade request
 * @returns {boolean} - True if the request comes from this device's own UI or a non-browser client
 */
export function isAllowedRequest(req: IncomingMessage): boolean {
  const names = localNames();
  const { headers, socket } = req;
  const host = headers.host === undefined ? null : hostOf(headers.host);
  if (host === null || !names.has(host)) {
    return false;
  }
  if (headers.origin === undefined) {
    return true;
  }
  const origin = parseOrigin(headers.origin);
  if (origin === null) {
    return false;
  }
  const peerIsLoopback = isLoopback((socket.remoteAddress ?? '').toLowerCase());
  if (isLoopback(origin.host)) {
    return peerIsLoopback;
  }
  return names.has(origin.host) && (origin.port === socket.localPort || peerIsLoopback);
}

/**
 * Express middleware that rejects requests failing isAllowedRequest with 403.
 *
 * @param {Request} req - Incoming Express request
 * @param {Response} res - Express response
 * @param {NextFunction} next - Next middleware
 * @returns {void}
 */
export function originGuard(req: Request, res: Response, next: NextFunction): void {
  if (isAllowedRequest(req)) {
    next();
    return;
  }
  res.status(403).json({ error: 'Forbidden origin' });
}
