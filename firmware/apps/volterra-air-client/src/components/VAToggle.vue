<script setup lang="ts">
defineProps<{
  modelValue: boolean;
  /** Accessible name, rendered as aria-label only */
  label?: string;
}>();
defineEmits<{ 'update:modelValue': [value: boolean] }>();
</script>

<template>
  <button
    type="button"
    class="va-toggle"
    :class="{ 'va-toggle--on': modelValue }"
    role="switch"
    :aria-checked="modelValue"
    :aria-label="label"
    @click="$emit('update:modelValue', !modelValue)"
  >
    <span class="va-toggle-thumb" />
  </button>
</template>

<style scoped>
.va-toggle {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 32px;
  height: 18px;
  border: var(--va-border-dim);
  border-radius: 9px;
  background: transparent;
  cursor: pointer;
  flex-shrink: 0;
  transition:
    border-color var(--va-duration-base) var(--va-ease),
    background-color var(--va-duration-base) var(--va-ease);
  padding: 0;
}

.va-toggle--on {
  border-color: var(--accent);
  background: var(--accent-bg);
}

.va-toggle-thumb {
  position: absolute;
  left: 3px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--ink-dim);
  transition:
    left var(--va-duration-base) var(--va-ease),
    background-color var(--va-duration-base) var(--va-ease);
}

.va-toggle--on .va-toggle-thumb {
  left: 17px;
  background: var(--accent);
}
</style>
