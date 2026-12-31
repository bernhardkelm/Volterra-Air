import { Router } from 'express';
import type { Request, Response } from 'express';
import type { AnimationStore } from '../lib/animation-store.js';
import type { MatrixDriver } from '../lib/matrix.js';
import { isZoneIndex } from '../lib/zone-index.js';
import { bodyOf, respondCodedError } from './route-utils.js';

/**
 * Creates the router for animation CRUD and matrix test endpoints.
 *
 * @param {AnimationStore} animStore - Animation library manager
 * @param {MatrixDriver} matrix - LED matrix driver, used for test-on-matrix
 * @returns {Router} - Configured Express router
 */
export function createAnimationsRouter(animStore: AnimationStore, matrix: MatrixDriver): Router {
  const router = Router();

  router.get('/animations', (_req: Request, res: Response) => {
    res.json(animStore.getLibrary());
  });

  router.post('/animations', async (req: Request, res: Response) => {
    try {
      const entry = await animStore.create(bodyOf(req));
      res.status(201).json(entry);
    } catch (err) {
      respondCodedError(res, err);
    }
  });

  router.put('/animations/:id', async (req: Request<{ id: string }>, res: Response) => {
    const { id } = req.params;
    try {
      const entry = await animStore.update(id, bodyOf(req));
      res.json(entry);
    } catch (err) {
      respondCodedError(res, err);
    }
  });

  router.delete('/animations/:id', async (req: Request<{ id: string }>, res: Response) => {
    const { id } = req.params;
    try {
      await animStore.delete(id);
      res.status(204).end();
    } catch (err) {
      respondCodedError(res, err);
    }
  });

  router.post('/animations/:id/duplicate', async (req: Request<{ id: string }>, res: Response) => {
    const { id } = req.params;
    try {
      const entry = await animStore.duplicate(id);
      res.status(201).json(entry);
    } catch (err) {
      respondCodedError(res, err);
    }
  });

  router.post('/animations/:id/test', (req: Request<{ id: string }>, res: Response) => {
    const { id } = req.params;
    const entry = animStore.get(id);
    if (!entry) {
      res.status(404).json({ error: `Animation '${id}' not found` });
      return;
    }
    const { zoneIndex } = bodyOf(req);
    if (!isZoneIndex(zoneIndex)) {
      res.status(400).json({ error: 'zoneIndex must be 1, 2, or 3' });
      return;
    }
    matrix.previewAnimation(zoneIndex, animStore.toMatrixSequence(entry));
    res.status(204).end();
  });

  return router;
}
