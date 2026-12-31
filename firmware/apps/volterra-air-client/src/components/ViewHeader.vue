<script setup lang="ts">
defineProps<{
  /** Small caption above the title */
  caption: string;
  title: string;
}>();
</script>

<template>
  <header class="view-header">
    <p class="va-caption view-caption">{{ caption }}</p>
    <h1 class="view-title">{{ title }}</h1>
  </header>
</template>

<style scoped>
.view-header {
  padding: var(--va-space-3) var(--va-page-pad-x);
  border-bottom: var(--va-border);
  flex-shrink: 0;
}

.view-caption {
  margin-bottom: var(--va-space-half);
}

.view-title {
  font-family: var(--font-main);
  font-size: var(--va-heading-size);
  font-weight: var(--va-heading-weight);
  letter-spacing: var(--va-heading-tracking);
  text-transform: uppercase;
  color: var(--ink);
  line-height: 1;
}

@media (max-width: 767px), (max-height: 500px) and (pointer: coarse) {
  .view-header {
    padding-block: var(--va-space-2);
  }

  .view-caption {
    font-size: var(--va-data-size);
    letter-spacing: var(--va-label-compact-tracking);
  }
}
</style>
