import { hostname } from 'node:os';
import { Router } from 'express';
import type { Request, Response } from 'express';
import type { WifiSetupState, WifiStatus } from '@volterra/types';
import { isSystemAccount } from '../lib/access/access-request.js';
import { parseConnectRequest } from '../lib/wifi/connect-request.js';
import type { WifiSetupBundle } from '../lib/wifi/create-setup.js';
import { bodyOf } from './route-utils.js';

/**
 * Builds the answer of GET /wifi/setup.
 *
 * @param {WifiSetupBundle | null} wifi - Wi-Fi setup, null when the feature is off
 * @returns {WifiSetupState} - Snapshot without any password
 */
function setupState(wifi: WifiSetupBundle | null): WifiSetupState {
  const state = wifi?.setup.getState() ?? {
    phase: 'inactive' as const,
    networks: [],
    country: null,
    failure: null,
    access: null,
  };
  const countries = state.phase === 'inactive' ? [] : [...(wifi?.country.codes ?? [])];
  return { ...state, countries, deviceHost: `${hostname().replace(/\.local$/, '')}.local` };
}

/**
 * Creates the router for the Wi-Fi status and the setup page. Changes are only accepted in setup
 * mode, holding the main button on the device stands in for a login.
 *
 * @param {WifiSetupBundle | null} wifi - Wi-Fi setup, null when the feature is off
 * @returns {Router} - Configured Express router
 */
export function createWifiRouter(wifi: WifiSetupBundle | null): Router {
  const router = Router();

  router.get('/wifi', async (_req: Request, res: Response) => {
    const status: WifiStatus = { supported: false, setupActive: false, connection: null };
    if (wifi !== null) {
      status.supported = true;
      status.setupActive = wifi.setup.isActive();
      try {
        status.connection = await wifi.setup.getConnection();
      } catch (err: unknown) {
        console.warn('Wi-Fi status not available:', err);
      }
    }
    res.json(status);
  });

  router.get('/wifi/setup', (_req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store').json(setupState(wifi));
  });

  router.post('/wifi/setup/connect', async (req: Request, res: Response) => {
    if (!wifi?.setup.isActive()) {
      res.status(403).json({ error: 'Setup mode is off' });
      return;
    }
    const { networks } = wifi.setup.getState();
    const parsed = parseConnectRequest(bodyOf(req), networks, wifi.country.codes);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const { access } = parsed.value;
    if (access !== null && (await isSystemAccount(access.userName))) {
      res.status(400).json({ error: 'This SSH user name is reserved, choose another one' });
      return;
    }
    if (!wifi.setup.submit(parsed.value)) {
      res.status(409).json({ error: 'Setup is busy, try again in a moment' });
      return;
    }
    res.status(202).json(setupState(wifi));
  });

  return router;
}
