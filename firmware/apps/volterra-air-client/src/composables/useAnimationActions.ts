import type { LedFrame } from '@volterra/types';
import { useAnimationsStore } from '@/stores/animations.js';
import type { AnimationPatch } from '@/stores/animations.js';
import { useConnectionStore } from '@/stores/connection.js';

/**
 * Provides the library and editor actions of the LED Matrix view: create, duplicate and
 * delete with selection follow-up, edits of the selected animation, and test playback.
 * Failures go to the global error shown in the footer.
 *
 * @returns {object} - Action functions, see the members
 */
export function useAnimationActions() {
  const animationsStore = useAnimationsStore();
  const connection = useConnectionStore();

  /**
   * Creates a blank animation and selects it.
   *
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function create(): Promise<void> {
    try {
      const entry = await animationsStore.createAnimation();
      animationsStore.selectAnimation(entry.id);
    } catch (e) {
      connection.reportError(e);
    }
  }

  /**
   * Duplicates an animation and selects the copy.
   *
   * @param {string} id - ID of the animation to duplicate
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function duplicate(id: string): Promise<void> {
    try {
      const entry = await animationsStore.duplicateAnimation(id);
      animationsStore.selectAnimation(entry.id);
    } catch (e) {
      connection.reportError(e);
    }
  }

  /**
   * Deletes an animation, asking for confirmation when it has more than one frame. Selects
   * the first remaining animation when the deleted one was selected.
   *
   * @param {string} id - ID of the animation to delete
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function remove(id: string): Promise<void> {
    const anim = animationsStore.animations.find((a) => a.id === id);
    if (!anim) {
      return;
    }
    const question = `Delete "${anim.name}"? It has ${anim.frames.length} frames.`;
    if (anim.frames.length > 1 && !confirm(question)) {
      return;
    }
    try {
      await animationsStore.deleteAnimation(id);
      if (animationsStore.selectedId === id) {
        animationsStore.selectAnimation(animationsStore.animations[0]?.id ?? null);
      }
    } catch (e) {
      connection.reportError(e);
    }
  }

  /**
   * Queues a partial update of the selected animation. The store applies it locally right
   * away and debounces the save; a final failure also marks the animation as not saved.
   *
   * @param {AnimationPatch} patch - Fields to update
   * @returns {void}
   */
  function updateSelected(patch: AnimationPatch): void {
    if (animationsStore.selectedId === null) {
      return;
    }
    animationsStore
      .updateAnimation(animationsStore.selectedId, patch)
      .catch(connection.reportError);
  }

  /**
   * Renames the selected animation.
   *
   * @param {string} name - New name, already trimmed and non-empty
   * @returns {void}
   */
  function rename(name: string): void {
    updateSelected({ name });
  }

  /**
   * Sets the frame rate of the selected animation.
   *
   * @param {number} fps - New frames per second
   * @returns {void}
   */
  function setFps(fps: number): void {
    updateSelected({ fps });
  }

  /**
   * Replaces the frames of the selected animation.
   *
   * @param {LedFrame[]} frames - New frame array
   * @returns {void}
   */
  function setFrames(frames: LedFrame[]): void {
    updateSelected({ frames });
  }

  /**
   * Duplicates the selected animation and selects the copy.
   *
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function duplicateSelected(): Promise<void> {
    if (animationsStore.selectedId !== null) {
      await duplicate(animationsStore.selectedId);
    }
  }

  /**
   * Plays the selected animation on a hardware zone for a live preview.
   *
   * @param {number} zoneIndex - One-based zone encoder index
   * @returns {Promise<void>} - Resolves once the operation has finished
   */
  async function testSelected(zoneIndex: number): Promise<void> {
    if (animationsStore.selectedId === null) {
      return;
    }
    try {
      await animationsStore.testAnimation(animationsStore.selectedId, zoneIndex);
    } catch (e) {
      connection.reportError(e);
    }
  }

  return { create, duplicate, remove, rename, setFps, setFrames, duplicateSelected, testSelected };
}
