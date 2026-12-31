import { Router } from 'express';
import type { Request, Response } from 'express';
import { restartOwnTone, reboot, shutdown } from '../lib/system.js';

/**
 * Creates the router for privileged system operations.
 * All endpoints return 202 immediately and run the operation in the background.
 *
 * @returns {Router} - Configured Express router
 */
export function createSystemRouter(): Router {
  const router = Router();

  router.post('/system/reload-speakers', (_req: Request, res: Response) => {
    res.status(202).end();
    // avahi-resync.conf drop-in restarts avahi-daemon 10 s later, so OwnTone rediscovers speakers
    restartOwnTone().catch((err: Error) => {
      console.error('reload-speakers: owntone restart failed:', err.message);
    });
  });

  router.post('/system/reboot', (_req: Request, res: Response) => {
    res.status(202).end();
    reboot().catch((err: Error) => {
      console.error('system reboot failed:', err.message);
    });
  });

  router.post('/system/shutdown', (_req: Request, res: Response) => {
    res.status(202).end();
    shutdown().catch((err: Error) => {
      console.error('system shutdown failed:', err.message);
    });
  });

  return router;
}
