<script setup lang="ts">
import { computed, useId } from 'vue';
import { useTheme } from '@/composables/useTheme.js';
import type { ThemeOverride } from '@/composables/useTheme.js';

defineProps<{
  /** Id of the visible label that names the radio group */
  labelledby: string;
}>();

type ThemeChoiceValue = ThemeOverride | 'system';

const OPTIONS: { value: ThemeChoiceValue; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const { override, setOverride } = useTheme();
const groupName = useId();
const selected = computed<ThemeChoiceValue>(() => override.value ?? 'system');

/**
 * Applies the chosen option, mapping "system" to no override.
 *
 * @param {ThemeChoiceValue} value - Chosen option
 * @returns {void}
 */
function choose(value: ThemeChoiceValue): void {
  setOverride(value === 'system' ? null : value);
}
</script>

<template>
  <div class="theme-choice" role="radiogroup" :aria-labelledby="labelledby">
    <label
      v-for="option in OPTIONS"
      :key="option.value"
      class="theme-option va-hit-area"
      :class="{ 'theme-option--on': selected === option.value }"
    >
      <input
        type="radio"
        class="theme-input"
        :name="groupName"
        :value="option.value"
        :checked="selected === option.value"
        @change="choose(option.value)"
      />
      {{ option.label }}
    </label>
  </div>
</template>

<style scoped>
.theme-choice {
  display: inline-flex;
  height: var(--va-control-h);
  border: var(--va-border-dim);
}

.theme-option {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 var(--va-control-pad-x);
  font-family: var(--font-mono);
  font-size: var(--va-control-font-size);
  letter-spacing: var(--va-control-tracking);
  line-height: 1;
  text-transform: uppercase;
  color: var(--ink-mid);
  cursor: pointer;
  transition: var(--va-transition-colors);
}

/* transparent radio covers the segment, so the native input is the hit area */
.theme-input {
  position: absolute;
  inset: 0;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}

.theme-option + .theme-option {
  border-left: var(--va-border-dim);
}

.theme-option:hover {
  color: var(--ink);
}

.theme-option--on,
.theme-option--on:hover {
  background: var(--accent-bg);
  color: var(--accent);
}

.theme-option:has(.theme-input:focus-visible) {
  outline: var(--va-focus-ring);
  outline-offset: var(--va-focus-offset);
}
</style>
