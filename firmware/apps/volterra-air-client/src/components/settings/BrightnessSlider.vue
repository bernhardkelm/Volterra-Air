<script setup lang="ts">
import { MAX_LED_BRIGHTNESS, useLedBrightness } from '@/composables/useLedBrightness.js';

defineProps<{
  /** Id of the visible label that names the slider */
  labelledby: string;
}>();

const { level, percentLabel, preview, commit } = useLedBrightness();

/**
 * Reads the slider level from an input or change event.
 *
 * @param {Event} e - Event from the range input
 * @returns {number} - Level (0 to 15)
 */
function levelOf(e: Event): number {
  return Number((e.target as HTMLInputElement).value);
}
</script>

<template>
  <div class="brightness">
    <span class="brightness-value" aria-hidden="true">{{ percentLabel }}</span>
    <input
      type="range"
      min="0"
      :max="MAX_LED_BRIGHTNESS"
      :value="level ?? 0"
      :disabled="level === null"
      :aria-labelledby="labelledby"
      :aria-valuetext="`${percentLabel} percent`"
      class="brightness-slider"
      @input="preview(levelOf($event))"
      @change="commit(levelOf($event))"
    />
  </div>
</template>

<style scoped>
.brightness {
  display: flex;
  align-items: center;
  gap: var(--va-space-3);
}

.brightness-value {
  font-family: var(--font-mono);
  font-size: var(--va-label-size);
  letter-spacing: var(--va-label-tracking);
  color: var(--ink-mid);
  width: 3ch;
  text-align: right;
  flex-shrink: 0;
}

/* the input box is the hit area, the 1px track and thumb carry the visual */
.brightness-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 128px;
  height: var(--va-target-min);
  background: transparent;
  cursor: pointer;
  flex-shrink: 0;
}

.brightness-slider:disabled {
  opacity: var(--va-opacity-disabled);
  cursor: default;
}

.brightness-slider::-webkit-slider-runnable-track {
  height: 1px;
  background: var(--rule);
}

.brightness-slider::-moz-range-track {
  height: 1px;
  background: var(--rule);
  border: none;
}

.brightness-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 3px;
  height: 14px;
  background: var(--ink);
  border: none;
  border-radius: 0;
  margin-top: -6.5px;
  transition: background-color var(--va-duration-fast) var(--va-ease);
}

.brightness-slider::-moz-range-thumb {
  width: 3px;
  height: 14px;
  background: var(--ink);
  border: none;
  border-radius: 0;
  transition: background-color var(--va-duration-fast) var(--va-ease);
}

.brightness-slider:hover::-webkit-slider-thumb {
  background: var(--accent);
}

.brightness-slider:hover::-moz-range-thumb {
  background: var(--accent);
}

@media (max-width: 767px), (max-height: 500px) and (pointer: coarse) {
  .brightness {
    flex: 1 1 180px;
    gap: var(--va-space-2);
  }

  .brightness-value {
    font-size: var(--va-data-size);
    letter-spacing: var(--va-label-compact-tracking);
  }

  .brightness-slider {
    flex: 1 1 auto;
    width: auto;
    min-width: 0;
  }
}

@media (pointer: coarse) {
  .brightness-slider {
    height: var(--va-target-touch);
  }

  .brightness-slider::-webkit-slider-runnable-track {
    height: var(--va-stroke-thick);
  }

  .brightness-slider::-moz-range-track {
    height: var(--va-stroke-thick);
  }

  .brightness-slider::-webkit-slider-thumb {
    width: var(--va-space-2);
    height: var(--va-space-4);
    margin-top: calc((var(--va-stroke-thick) - var(--va-space-4)) / 2);
  }

  .brightness-slider::-moz-range-thumb {
    width: var(--va-space-2);
    height: var(--va-space-4);
  }
}
</style>
