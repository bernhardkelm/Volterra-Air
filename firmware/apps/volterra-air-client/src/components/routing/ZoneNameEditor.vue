<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { MAX_ZONE_NAME_LENGTH } from '@/lib/limits.js';
import { useConnectionStore } from '@/stores/connection.js';
import { useZonesStore } from '@/stores/zones.js';

const props = defineProps<{
  encoderIndex: number;
  name: string;
}>();

const connection = useConnectionStore();
const zonesStore = useZonesStore();

const editing = ref(false);
const draft = ref('');
const inputRef = ref<HTMLInputElement | null>(null);
const buttonRef = ref<HTMLButtonElement | null>(null);

/**
 * Enters rename mode with the current name selected in the input.
 * nextTick is required so Vue renders the input before focus() is called.
 *
 * @returns {Promise<void>} - Resolves once the input has focus
 */
async function startRename(): Promise<void> {
  draft.value = props.name;
  editing.value = true;
  await nextTick();
  inputRef.value?.focus();
  inputRef.value?.select();
}

/**
 * Leaves rename mode and, when asked, puts focus back on the name button. Enter and Escape
 * prevent their default, otherwise the key would also activate the refocused button.
 *
 * @param {boolean} refocus - True after Enter or Escape, false when focus already moved away
 * @returns {Promise<void>} - Resolves once focus is restored
 */
async function stopEditing(refocus: boolean): Promise<void> {
  editing.value = false;
  if (refocus) {
    await nextTick();
    buttonRef.value?.focus();
  }
}

/**
 * Commits the trimmed name unless it is empty or unchanged. Guarded by `editing` so the blur
 * fired when the input unmounts after Enter does not commit a second time.
 *
 * @param {boolean} refocus - True to return focus to the name button
 * @returns {void}
 */
function commit(refocus: boolean): void {
  if (!editing.value) {
    return;
  }
  const trimmed = draft.value.trim();
  if (trimmed && trimmed !== props.name) {
    zonesStore.setZoneName(props.encoderIndex, trimmed).catch(connection.reportError);
  }
  void stopEditing(refocus);
}

/**
 * Discards the draft and leaves rename mode.
 *
 * @returns {void}
 */
function cancel(): void {
  if (!editing.value) {
    return;
  }
  void stopEditing(true);
}
</script>

<template>
  <input
    v-if="editing"
    ref="inputRef"
    v-model="draft"
    class="zone-name zone-name-input"
    :maxlength="MAX_ZONE_NAME_LENGTH"
    :aria-label="`Name of zone ${encoderIndex}`"
    @blur="commit(false)"
    @keydown.enter.prevent="commit(true)"
    @keydown.escape.prevent="cancel()"
  />
  <button
    v-else
    ref="buttonRef"
    type="button"
    class="zone-name zone-name-button"
    title="Click to rename"
    :aria-label="`Rename zone ${name}`"
    @click="void startRename()"
  >
    {{ name }}
  </button>
</template>

<style scoped>
.zone-name {
  font-family: var(--font-main);
  font-size: var(--va-label-size);
  font-weight: var(--va-weight-semibold);
  letter-spacing: var(--va-data-tracking);
  text-transform: uppercase;
  color: var(--ink);
  text-align: left;
  min-width: 0;
  max-width: 100%;
}

.zone-name-button {
  cursor: text;
  overflow-wrap: anywhere;
}

.zone-name-button:hover {
  opacity: 0.75;
}

.zone-name-input {
  width: 100%;
  background: transparent;
  border: none;
  border-bottom: var(--va-border-dim);
  padding: 0 0 var(--va-space-quarter);
}

.zone-name-input:focus {
  border-bottom-color: var(--ink);
}

/* 16px input text keeps iOS from zooming on focus */
@media (max-width: 767px), (max-height: 500px) and (pointer: coarse) {
  .zone-name {
    font-size: var(--va-data-size);
  }

  .zone-name-input {
    font-size: var(--va-font-base);
  }
}

@media (pointer: coarse) {
  .zone-name {
    min-height: var(--va-target-touch);
  }

  .zone-name-button {
    width: 100%;
    border-bottom: var(--va-border-dashed);
  }
}
</style>
