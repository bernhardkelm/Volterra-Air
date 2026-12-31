import { Router } from 'express';
import type { Request, Response } from 'express';
import type { StateManager } from '../lib/state.js';
import type { Updater } from '../lib/update/updater.js';
import { bodyOf } from './route-utils.js';

/**
 * Creates the router for global interface/hardware settings.
 *
 * @param {StateManager} state - Application state manager
 * @param {Updater | null} updater - Updater, null when updates are off
 * @returns {Router} - Configured Express router
 */
export function createSettingsRouter(state: StateManager, updater: Updater | null): Router {
  const router = Router();

  router.put('/settings/led-brightness', (req: Request, res: Response) => {
    const { level } = bodyOf(req);
    if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > 15) {
      res.status(400).json({ error: 'level must be an integer 0 to 15' });
      return;
    }
    state.setLedBrightness(level);
    res.json(state.getState());
  });

  router.put('/settings/daily-update-check', (req: Request, res: Response) => {
    const { enabled } = bodyOf(req);
    if (typeof enabled !== 'boolean') {
      res.status(400).json({ error: 'enabled must be a boolean' });
      return;
    }
    state.setDailyUpdateCheck(enabled);
    res.json(state.getState());
  });

  router.put('/settings/test-versions', (req: Request, res: Response) => {
    const { enabled } = bodyOf(req);
    if (typeof enabled !== 'boolean') {
      res.status(400).json({ error: 'enabled must be a boolean' });
      return;
    }
    state.setTestVersions(enabled);
    // the last result was found with the other setting
    updater?.check();
    res.json(state.getState());
  });

  router.post('/settings/reset', (_req: Request, res: Response) => {
    state.reset();
    res.json(state.getState());
  });

  return router;
}
