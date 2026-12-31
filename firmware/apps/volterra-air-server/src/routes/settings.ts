import { Router } from 'express';
import type { Request, Response } from 'express';
import type { StateManager } from '../lib/state.js';
import { bodyOf } from './route-utils.js';

/**
 * Creates the router for global interface/hardware settings.
 *
 * @param {StateManager} state - Application state manager
 * @returns {Router} - Configured Express router
 */
export function createSettingsRouter(state: StateManager): Router {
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

  router.post('/settings/reset', (_req: Request, res: Response) => {
    state.reset();
    res.json(state.getState());
  });

  return router;
}
