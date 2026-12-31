<script setup lang="ts">
defineProps<{ message: string }>();
</script>

<template>
  <div class="empty-state">
    <p>{{ message }}</p>
  </div>
</template>

<style scoped>
.empty-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--va-space-5) var(--va-space-2);
  font-family: var(--font-mono);
  font-size: var(--va-label-size);
  letter-spacing: var(--va-label-tracking);
  text-transform: uppercase;
  color: var(--ink-dim);
  text-align: center;
}

@media (max-width: 767px), (max-height: 500px) and (pointer: coarse) {
  .empty-state {
    font-size: var(--va-data-size);
    letter-spacing: var(--va-label-compact-tracking);
  }
}
</style>
