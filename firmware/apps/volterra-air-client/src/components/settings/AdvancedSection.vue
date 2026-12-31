<script setup lang="ts">
import { ref } from 'vue';
import AdvancedDetails from '@/components/settings/AdvancedDetails.vue';

const open = ref(false);

/**
 * Follows the state of the fold-out.
 *
 * @param {Event} event - Toggle event of the details element
 * @returns {void}
 */
function onToggle(event: Event): void {
  open.value = (event.target as HTMLDetailsElement).open;
}
</script>

<template>
  <details class="advanced" @toggle="onToggle">
    <summary class="advanced-summary">
      <span class="advanced-label">Advanced</span>
      <span class="advanced-mark" aria-hidden="true">{{ open ? '−' : '+' }}</span>
    </summary>
    <!-- mounted only while open, it asks the device for its status -->
    <AdvancedDetails v-if="open" />
  </details>
</template>

<style scoped>
.advanced {
  flex-shrink: 0;
  border-bottom: var(--va-border);
}

.advanced-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: var(--va-target-touch);
  padding: var(--va-space-1) var(--va-page-pad-x);
  cursor: pointer;
  list-style: none;
}

.advanced-summary::-webkit-details-marker {
  display: none;
}

/* inset, the row spans the full width */
.advanced-summary:focus-visible {
  outline-offset: calc(-1 * var(--va-stroke-thick));
}

.advanced-label {
  font-family: var(--font-mono);
  font-size: var(--va-data-size);
  letter-spacing: var(--va-label-compact-tracking);
  text-transform: uppercase;
  color: var(--ink-mid);
}

.advanced-mark {
  font-family: var(--font-mono);
  font-size: var(--va-font-base);
  color: var(--ink-mid);
}

.advanced[open] .advanced-summary {
  border-bottom: var(--va-border);
}
</style>
