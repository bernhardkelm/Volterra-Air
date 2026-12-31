import { Router } from 'express';
import type { Request, Response } from 'express';
import type { StateManager } from '../lib/state.js';
import { parseEnabled, parseVolume } from '../lib/validate.js';
import { bodyOf } from './route-utils.js';

/**
 * Creates the router for PUT /master/volume and PUT /master/enabled.
 *
 * @param {StateManager} state - Application state manager
 * @returns {Router} - Configured Express router
 */
export function createMasterRouter(state: StateManager): Router {
  const router = Router();

  router.put('/master/volume', (req: Request, res: Response) => {
    const volume = parseVolume(bodyOf(req).volume);
    if (!volume.ok) {
      res.status(400).json({ error: volume.error });
      return;
    }
    state.setMasterVolume(volume.value);
    res.json(state.getState());
  });

  router.put('/master/enabled', (req: Request, res: Response) => {
    const enabled = parseEnabled(bodyOf(req).enabled);
    if (!enabled.ok) {
      res.status(400).json({ error: enabled.error });
      return;
    }
    state.setMasterEnabled(enabled.value);
    res.json(state.getState());
  });

  return router;
}
