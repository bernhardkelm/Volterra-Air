import type { AnimationEntry, AppState, Zone } from '@volterra/types';
import type { AnimationStore } from './animation-store.js';
import type { MatrixDriver } from './matrix.js';
import { ZONE_INDEXES } from './zone-index.js';
import type { ZoneIndex } from './zone-index.js';

/** Shows the application state on the LED matrices, one per zone. */
export class ZoneDisplays {
  private readonly matrix: MatrixDriver;
  private readonly animStore: AnimationStore;
  // Animation setters invalidate the render snapshot, calling them on every change breaks the volume bar
  private readonly shownPlaying = new Map<ZoneIndex, AnimationEntry>();
  private readonly shownPlaceholders = new Map<ZoneIndex, AnimationEntry>();

  /**
   * Stores the collaborators, nothing is drawn before render().
   *
   * @param {MatrixDriver} matrix - LED matrix driver
   * @param {AnimationStore} animStore - Animation library
   */
  constructor(matrix: MatrixDriver, animStore: AnimationStore) {
    this.matrix = matrix;
    this.animStore = animStore;
  }

  /**
   * Draws every zone on its matrix and blanks the matrices without a zone.
   *
   * @param {AppState} appState - Current application state
   * @returns {void}
   */
  render(appState: AppState): void {
    for (const zoneIndex of ZONE_INDEXES) {
      const zone = appState.zones.find((z) => z.encoderIndex === zoneIndex);
      if (zone === undefined) {
        this.shownPlaying.delete(zoneIndex);
        this.shownPlaceholders.delete(zoneIndex);
        this.matrix.removeZone(zoneIndex);
        continue;
      }
      this.updateAnimations(zoneIndex, zone);
      this.matrix.updateZone(zoneIndex, zone, appState.masterEnabled);
    }
  }

  /**
   * Pushes a zone's animations to the matrix driver when the assignment or the animation itself
   * changed, the library keeps the frames array of an unchanged animation. An empty or unknown
   * animation ID falls back to the default animation.
   *
   * @param {ZoneIndex} zoneIndex - Zone encoder index
   * @param {Zone} zone - Zone whose animations to apply
   * @returns {void}
   */
  private updateAnimations(zoneIndex: ZoneIndex, zone: Zone): void {
    const playing =
      (zone.playingAnimation ? this.animStore.get(zone.playingAnimation) : undefined) ??
      this.animStore.get('playing');
    const shown = this.shownPlaying.get(zoneIndex);
    if (playing && (shown?.frames !== playing.frames || shown.fps !== playing.fps)) {
      this.shownPlaying.set(zoneIndex, playing);
      this.matrix.setZonePlayingAnimation(zoneIndex, this.animStore.toMatrixSequence(playing));
    }

    const placeholder =
      (zone.placeholderAnimation ? this.animStore.get(zone.placeholderAnimation) : undefined) ??
      this.animStore.get(`zone-${zoneIndex}`);
    if (placeholder && this.shownPlaceholders.get(zoneIndex)?.frames !== placeholder.frames) {
      this.shownPlaceholders.set(zoneIndex, placeholder);
      this.matrix.setZonePlaceholderAnimation(
        zoneIndex,
        this.animStore.toPlaceholderFrame(placeholder),
      );
    }
  }
}
