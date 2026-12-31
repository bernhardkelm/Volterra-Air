import { Router } from 'express';
import type { Request, Response } from 'express';
import type { HardwareStatus } from '@volterra/types';
import type { StateManager } from '../lib/state.js';
import type { MatrixDriver } from '../lib/matrix.js';
import type { EncoderHandler } from '../lib/encoder.js';
import type { OwnToneWsClient } from '../lib/owntone-ws.js';
import type { AudioPipeManager } from '../lib/audio-pipe.js';
import { IMAGE_VERSION } from '../lib/image-version.js';

/** Components whose health the status reports. */
export interface HardwareComponents {
  matrix: MatrixDriver;
  encoder: EncoderHandler;
  ownToneWs: OwnToneWsClient;
  audioPipe: AudioPipeManager;
}

interface StatusRouterDeps extends HardwareComponents {
  state: StateManager;
}

/**
 * Builds a hardware status snapshot from the current state of each component.
 *
 * @param {HardwareComponents} hardware - Components to query
 * @returns {HardwareStatus} - Current hardware status snapshot
 */
export function buildHardwareStatus(hardware: HardwareComponents): HardwareStatus {
  return {
    uptime: Math.floor(process.uptime()),
    imageVersion: IMAGE_VERSION,
    matrix: { available: hardware.matrix.isAvailable() },
    encoder: { running: hardware.encoder.isRunning() },
    owntone: { connected: hardware.ownToneWs.isConnected() },
    audioPipe: { running: hardware.audioPipe.isRunning() },
  };
}

/**
 * Creates the router for GET /status and GET /state.
 *
 * @param {StatusRouterDeps} deps - State manager and the components to query
 * @returns {Router} - Configured Express router
 */
export function createStatusRouter(deps: StatusRouterDeps): Router {
  const { state } = deps;
  const router = Router();

  router.get('/status', (_req: Request, res: Response) => {
    res.json(buildHardwareStatus(deps));
  });

  router.get('/state', (_req: Request, res: Response) => {
    res.json(state.getState());
  });

  return router;
}
