<script setup lang="ts">
defineProps<{
  /** Section name, rendered as an h2 */
  label: string;
  /** Id of the heading, for `aria-labelledby` on the surrounding section */
  headingId?: string;
}>();
</script>

<template>
  <div class="section-header">
    <h2 :id="headingId" class="va-caption section-label">{{ label }}</h2>
    <slot />
  </div>
</template>

<style scoped>
.section-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--va-space-1);
  padding: var(--va-space-2) var(--va-page-pad-x);
  border-bottom: var(--va-border);
  flex-shrink: 0;
}

.section-label {
  font-weight: var(--va-weight-regular);
}

@media (max-width: 767px), (max-height: 500px) and (pointer: coarse) {
  .section-header {
    padding-block: var(--va-space-1);
  }

  .section-label {
    font-size: var(--va-data-size);
    letter-spacing: var(--va-label-compact-tracking);
  }
}
</style>
