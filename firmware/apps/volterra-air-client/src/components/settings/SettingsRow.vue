<script setup lang="ts">
import { useId } from 'vue';

defineProps<{ label: string }>();

const labelId = useId();
</script>

<template>
  <div class="settings-row">
    <span :id="labelId" class="row-label">{{ label }}</span>
    <div class="row-control">
      <slot :label-id="labelId" />
    </div>
  </div>
</template>

<style scoped>
.settings-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--va-space-1) var(--va-space-2);
  padding: var(--va-space-2) var(--va-page-pad-x);
  border-bottom: var(--va-border);
}

.settings-row:last-child {
  border-bottom: none;
}

.row-label {
  font-family: var(--font-mono);
  font-size: var(--va-label-size);
  letter-spacing: var(--va-label-tracking);
  text-transform: uppercase;
  color: var(--ink-mid);
}

.row-control {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  margin-left: auto;
}

@media (max-width: 767px), (max-height: 500px) and (pointer: coarse) {
  .settings-row {
    padding-block: var(--va-space-1);
    min-height: var(--va-target-touch);
  }

  .row-label {
    font-size: var(--va-data-size);
    letter-spacing: var(--va-label-compact-tracking);
  }

  .row-control {
    flex: 1 1 auto;
  }
}
</style>
