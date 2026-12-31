import type { AppState } from '@volterra/types';

/** What Volterra wants an OwnTone output to look like. */
export interface DesiredOutput {
  selected: boolean;
  volume: number;
}

/**
 * Computes the desired OwnTone state for every output assigned to a zone.
 * An output assigned to several zones follows the first *active* zone (enabled while
 * master is on); if none of its zones is active it is deselected. Outputs absent from the
 * returned map are not assigned to any zone.
 * @param {AppState} appState - Current application state
 * @returns {Map<number, DesiredOutput>} - Desired state keyed by OwnTone output ID
 */
export function computeDesiredOutputs(appState: AppState): Map<number, DesiredOutput> {
  const desired = new Map<number, DesiredOutput>();
  for (const zone of appState.zones) {
    const active = zone.enabled && appState.masterEnabled;
    for (const id of zone.assignedOutputIds) {
      const existing = desired.get(id);
      // first active zone wins, an inactive zone never overrides an earlier claim
      if (existing?.selected || (existing && !active)) {
        continue;
      }
      desired.set(id, { selected: active, volume: zone.volume });
    }
  }
  return desired;
}
