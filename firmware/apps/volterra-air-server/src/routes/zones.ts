import { Router } from 'express';
import type { Request, Response } from 'express';
import type { StateManager } from '../lib/state.js';
import type { AnimationStore } from '../lib/animation-store.js';
import { parseEnabled, parseOutputIds, parseVolume, parseZoneName } from '../lib/validate.js';
import type { Validated } from '../lib/validate.js';
import { parseZonesRequest } from '../lib/zone-setup/zones-request.js';
import { bodyOf, requireIntParam } from './route-utils.js';

/**
 * Creates the router for the zones: the setup that replaces all of them and the fields of one.
 *
 * @param {StateManager} state - Application state manager
 * @param {AnimationStore} animStore - Animation library, used to validate IDs
 * @returns {Router} - Configured Express router
 */
export function createZonesRouter(state: StateManager, animStore: AnimationStore): Router {
  const router = Router();

  /**
   * Validates an animation ID: '' (use the default) or the ID of an existing animation.
   *
   * @param {unknown} v - Untrusted value
   * @returns {Validated<string>} - The ID, or an error
   */
  function parseAnimationId(v: unknown): Validated<string> {
    if (typeof v !== 'string') {
      return { ok: false, error: 'animationId must be a string' };
    }
    if (v !== '' && !animStore.get(v)) {
      return { ok: false, error: `Animation '${v}' not found` };
    }
    return { ok: true, value: v };
  }

  /**
   * Registers PUT /zones/:encoderIndex/<field>. Answers with the new state, 400 for invalid input
   * and 404 when no zone has the index.
   *
   * @param {string} field - Last path segment
   * @param {(body: Record<string, unknown>) => Validated<T>} parse - Validates the body
   * @param {(encoderIndex: number, value: T) => boolean} store - Changes the zone, false if absent
   * @returns {void}
   */
  function putZone<T>(
    field: string,
    parse: (body: Record<string, unknown>) => Validated<T>,
    store: (encoderIndex: number, value: T) => boolean,
  ): void {
    router.put(`/zones/:encoderIndex/${field}`, (req: Request, res: Response) => {
      const encoderIndex = requireIntParam(req, res, 'encoderIndex');
      if (encoderIndex === null) {
        return;
      }
      const parsed = parse(bodyOf(req));
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      if (!store(encoderIndex, parsed.value)) {
        res.status(404).json({ error: `Zone ${encoderIndex} not found` });
        return;
      }
      res.json(state.getState());
    });
  }

  router.put('/zones', (req: Request, res: Response) => {
    const request = parseZonesRequest(bodyOf(req), (id) => animStore.get(id) !== undefined);
    if (!request.ok) {
      res.status(400).json({ error: request.error });
      return;
    }
    state.setZones(request.value);
    res.json(state.getState());
  });

  putZone(
    'name',
    (body) => parseZoneName(body.name),
    (index, name) => state.setZoneName(index, name),
  );
  putZone(
    'volume',
    (body) => parseVolume(body.volume),
    (index, volume) => state.setZoneVolume(index, volume),
  );
  putZone(
    'enabled',
    (body) => parseEnabled(body.enabled),
    (index, enabled) => state.setZoneEnabled(index, enabled),
  );
  putZone(
    'outputs',
    (body) => parseOutputIds(body.outputIds),
    (index, outputIds) => state.setZoneOutputs(index, outputIds),
  );
  putZone(
    'playing-animation',
    (body) => parseAnimationId(body.animationId),
    (index, id) => state.setZonePlayingAnimation(index, id),
  );
  putZone(
    'placeholder-animation',
    (body) => parseAnimationId(body.animationId),
    (index, id) => state.setZonePlaceholderAnimation(index, id),
  );

  return router;
}
