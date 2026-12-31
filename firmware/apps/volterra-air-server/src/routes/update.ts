import { Router } from 'express';
import type { Request, Response } from 'express';
import type { UpdateStatus } from '@volterra/types';
import { UPDATES_OFF } from '../lib/update/create-updater.js';
import type { Updater } from '../lib/update/updater.js';

/**
 * Creates the router for system updates. The actions answer right away, their progress is in the
 * status.
 *
 * @param {Updater | null} updater - Updater, null when updates are off
 * @returns {Router} - Configured Express router
 */
export function createUpdateRouter(updater: Updater | null): Router {
  const router = Router();

  /**
   * Answers with the status after an action, or with 409 when the action does not fit.
   *
   * @param {Response} res - Express response
   * @param {boolean} started - Whether the action was accepted
   * @param {string} refusal - Error text for a refused action
   * @returns {void}
   */
  function answer(res: Response, started: boolean, refusal: string): void {
    if (!started) {
      res.status(409).json({ error: updater === null ? 'Updates are off' : refusal });
      return;
    }
    res.status(202).json(status());
  }

  /**
   * Returns the status, also without an updater.
   *
   * @returns {UpdateStatus} - Current status
   */
  function status(): UpdateStatus {
    return updater?.getStatus() ?? UPDATES_OFF;
  }

  router.get('/update', (_req: Request, res: Response) => {
    res.json(status());
  });

  router.post('/update/check', (_req: Request, res: Response) => {
    answer(res, updater?.check() ?? false, 'An update is already running');
  });

  router.post('/update/install', (_req: Request, res: Response) => {
    answer(res, updater?.install() ?? false, 'There is no update to install');
  });

  router.post('/update/restart', (_req: Request, res: Response) => {
    answer(res, updater?.restart() ?? false, 'No installed update is waiting');
  });

  return router;
}
