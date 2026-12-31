import { Router } from 'express';
import type { Request, Response } from 'express';
import type { OwnToneOutput } from '@volterra/types';
import type { StateManager } from '../lib/state.js';
import { MAX_OUTPUT_IDS } from '../lib/validate.js';
import { bodyOf, requireIntParam } from './route-utils.js';

interface OutputsRouterDeps {
  state: StateManager;
  refreshOutputs: () => Promise<OwnToneOutput[]>;
}

/**
 * Creates the router for outputs management:
 *   POST /outputs/refresh, re-fetches the current OwnTone outputs (502 when OwnTone is unreachable)
 *   PUT  /speakers/:outputId/ignored, hides or shows a speaker in the zone assignment UI
 *
 * @param {OutputsRouterDeps} deps - State manager and the refresh callback
 * @returns {Router} - Configured Express router
 */
export function createOutputsRouter(deps: OutputsRouterDeps): Router {
  const { state, refreshOutputs } = deps;
  const router = Router();

  router.post('/outputs/refresh', async (_req: Request, res: Response) => {
    try {
      res.json(await refreshOutputs());
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(502).json({ error: `OwnTone unreachable: ${msg}` });
    }
  });

  router.put('/speakers/:outputId/ignored', (req: Request, res: Response) => {
    const outputId = requireIntParam(req, res, 'outputId');
    if (outputId === null) {
      return;
    }
    const { ignored } = bodyOf(req);
    if (typeof ignored !== 'boolean') {
      res.status(400).json({ error: 'ignored must be a boolean' });
      return;
    }
    const ignoredIds = state.getState().ignoredOutputIds;
    if (ignored && !ignoredIds.includes(outputId) && ignoredIds.length >= MAX_OUTPUT_IDS) {
      res.status(400).json({ error: `At most ${MAX_OUTPUT_IDS} outputs can be ignored` });
      return;
    }
    state.setOutputIgnored(outputId, ignored);
    res.json(state.getState());
  });

  return router;
}
