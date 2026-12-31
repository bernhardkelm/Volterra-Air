import type { MaybeRefOrGetter } from 'vue';
import { ref, toValue, watch } from 'vue';

/**
 * Holds the draft of an animation name input. The draft follows the saved name while the
 * input is not focused, and is committed on blur, never per keystroke. An empty or unchanged
 * draft is not committed and reverts.
 *
 * @param {MaybeRefOrGetter<string>} name - Saved name of the animation
 * @param {(name: string) => void} commit - Receives the trimmed new name
 * @returns {object} - Draft ref and input handlers, see the members
 */
export function useAnimationNameDraft(
  name: MaybeRefOrGetter<string>,
  commit: (name: string) => void,
) {
  /** Current input value */
  const draft = ref(toValue(name));
  let focused = false;

  watch(
    () => toValue(name),
    (saved) => {
      if (!focused) {
        draft.value = saved;
      }
    },
  );

  /**
   * Marks the input as being edited, so saved-name updates do not overwrite the draft.
   * @returns {void}
   */
  function onFocus(): void {
    focused = true;
  }

  /**
   * Ends editing and commits the draft when it is non-empty and changed.
   * @returns {void}
   */
  function onBlur(): void {
    focused = false;
    const saved = toValue(name);
    const trimmed = draft.value.trim();
    if (!trimmed || trimmed === saved) {
      draft.value = saved;
      return;
    }
    draft.value = trimmed;
    commit(trimmed);
  }

  /**
   * Discards the draft and leaves the input.
   * @param {KeyboardEvent} e - Escape key event from the input
   * @returns {void}
   */
  function onCancel(e: KeyboardEvent): void {
    draft.value = toValue(name);
    (e.target as HTMLInputElement).blur();
  }

  return { draft, onFocus, onBlur, onCancel };
}
