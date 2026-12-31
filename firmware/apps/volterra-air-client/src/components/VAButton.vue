<script setup lang="ts">
const {
  variant = 'default',
  size = 'text',
  active = false,
  type = 'button',
  disabled = false,
} = defineProps<{
  /** Look of the button: dim outline, ink outline, accent fill or dashed outline */
  variant?: 'default' | 'strong' | 'accent' | 'dashed';
  /** `text` is the standard label button, `icon` a square of the icon control size */
  size?: 'text' | 'icon';
  /** Visual on state only, callers set `aria-pressed` themselves when the label stays fixed */
  active?: boolean;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
}>();
</script>

<template>
  <button
    :type="type"
    class="va-button va-hit-area"
    :class="[`va-button--${variant}`, `va-button--${size}`, { 'va-button--active': active }]"
    :disabled="disabled"
  >
    <slot />
  </button>
</template>

<style scoped>
.va-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--va-space-half);
  height: var(--va-control-h);
  padding: 0 var(--va-control-pad-x);
  border: var(--va-border-dim);
  font-family: var(--font-mono);
  font-size: var(--va-control-font-size);
  letter-spacing: var(--va-control-tracking);
  line-height: 1;
  white-space: nowrap;
  text-transform: uppercase;
  color: var(--ink-mid);
  background: transparent;
  transition: var(--va-transition-colors);
}

.va-button:disabled {
  opacity: var(--va-opacity-disabled);
  cursor: default;
}

.va-button--icon {
  width: var(--va-control-icon);
  height: var(--va-control-icon);
  padding: 0;
  font-size: var(--va-data-size);
  letter-spacing: 0;
}

.va-button--default:hover:not(:disabled),
.va-button--dashed:hover:not(:disabled) {
  border-color: var(--ink);
  color: var(--ink);
}

.va-button--default.va-button--active,
.va-button--default.va-button--active:hover:not(:disabled) {
  border: var(--va-border-accent);
  background: var(--accent-bg);
  color: var(--accent);
}

.va-button--strong {
  border: var(--va-border-ink);
  color: var(--ink);
}

.va-button--strong.va-button--active {
  background: var(--ink);
  color: var(--bg);
}

.va-button--accent {
  border: var(--va-border-accent);
  background: var(--accent-bg);
  color: var(--accent);
}

.va-button--accent:hover:not(:disabled) {
  background: var(--accent);
  color: var(--bg);
}

.va-button--dashed {
  border: var(--va-border-dashed);
}
</style>
