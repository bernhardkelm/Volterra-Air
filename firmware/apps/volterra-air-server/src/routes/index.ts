import { Router } from 'express';
import type { OwnToneOutput } from '@volterra/types';
import type { StateManager } from '../lib/state.js';
import type { AnimationStore } from '../lib/animation-store.js';
import type { Updater } from '../lib/update/updater.js';
import type { WifiSetupBundle } from '../lib/wifi/create-setup.js';
import { createStatusRouter } from './status.js';
import type { HardwareComponents } from './status.js';
import { createMasterRouter } from './master.js';
import { createZonesRouter } from './zones.js';
import { createOutputsRouter } from './outputs.js';
import { createAnimationsRouter } from './animations.js';
import { createSettingsRouter } from './settings.js';
import { createSystemRouter } from './system.js';
import { createUpdateRouter } from './update.js';
import { createWifiRouter } from './wifi.js';

interface ApiRouterDeps extends HardwareComponents {
  state: StateManager;
  animStore: AnimationStore;
  /** Fetches and broadcasts the OwnTone output list */
  refreshOutputs: () => Promise<OwnToneOutput[]>;
  /** Null when the Wi-Fi setup is off */
  wifi: WifiSetupBundle | null;
  /** Null when the server can not update itself */
  updater: Updater | null;
}

/**
 * Assembles all domain routers into a single Express Router mounted at /api.
 *
 * @param {ApiRouterDeps} deps - Everything the routers work on
 * @returns {Router} - Assembled Express router covering all API routes
 */
export function createApiRouter(deps: ApiRouterDeps): Router {
  const { state, matrix, encoder, ownToneWs, audioPipe, animStore, refreshOutputs } = deps;
  const router = Router();

  router.use(createStatusRouter({ state, matrix, encoder, ownToneWs, audioPipe }));
  router.use(createMasterRouter(state));
  router.use(createZonesRouter(state, animStore));
  router.use(createOutputsRouter({ state, refreshOutputs }));
  router.use(createAnimationsRouter(animStore, matrix));
  router.use(createSettingsRouter(state, deps.updater));
  router.use(createSystemRouter());
  router.use(createWifiRouter(deps.wifi));
  router.use(createUpdateRouter(deps.updater));

  return router;
}
