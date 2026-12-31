<script setup lang="ts">
import VAButton from '@/components/VAButton.vue';

const { busy = false, disabled = false } = defineProps<{
  /** Shows a spinner and `busyLabel` instead of the slot, and disables the button */
  busy?: boolean;
  /** Text shown while busy */
  busyLabel?: string;
  disabled?: boolean;
}>();
</script>

<template>
  <VAButton :disabled="disabled || busy">
    <template v-if="busy">
      <span class="spinner" aria-hidden="true" />
      {{ busyLabel }}
    </template>
    <slot v-else />
  </VAButton>
</template>

<style scoped>
.spinner {
  display: inline-block;
  width: 9px;
  height: 9px;
  border: 1.5px solid var(--ink-dim);
  border-top-color: var(--ink);
  border-radius: 50%;
  animation: spin var(--va-duration-spin) var(--va-ease-linear) infinite;
  vertical-align: middle;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
