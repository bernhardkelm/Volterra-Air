import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { WifiSetup } from '../lib/wifi/setup-machine.js';
import { isLocalHost } from './origin-guard.js';

/** Route of the setup page in the client's router. */
const SETUP_PATH = '/setup';
const HTTP_PORT = 80;

/**
 * Creates the middleware that leads phones to the setup page while setup mode is active.
 *
 * Phones probe a well-known URL after joining a network. DNS in the hotspot answers every name
 * with this device, the redirect tells the phone that it is behind a captive portal. A foreign
 * host name is always sent to the device's address, the origin guard rejects API calls from a
 * page served under any other name. Does nothing outside setup mode.
 *
 * @param {WifiSetup} setup - Wi-Fi setup
 * @returns {RequestHandler} - Express middleware
 */
export function createCaptivePortal(setup: WifiSetup): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!setup.isActive()) {
      next();
      return;
    }
    setup.noteClient();
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const address = setup.getHotspotAddress();
    const port = req.socket.localPort ?? HTTP_PORT;
    if (address !== null && !isLocalHost(req.headers.host)) {
      const origin = `http://${address}${port === HTTP_PORT ? '' : `:${port}`}`;
      res.set('Cache-Control', 'no-store').redirect(302, `${origin}${SETUP_PATH}`);
      return;
    }
    if (req.path === '/') {
      res.set('Cache-Control', 'no-store').redirect(302, SETUP_PATH);
      return;
    }
    next();
  };
}
