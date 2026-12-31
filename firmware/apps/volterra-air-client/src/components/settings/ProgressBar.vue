<script setup lang="ts">
defineProps<{
  /** Progress in percent (0 to 100) */
  value: number;
  /** Id of the element that names the progress */
  labelledby: string;
}>();
</script>

<template>
  <div
    class="progress"
    role="progressbar"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="value"
    :aria-labelledby="labelledby"
  >
    <div class="progress-fill" :style="{ width: `${value}%` }" />
  </div>
</template>

<style scoped>
.progress {
  height: var(--va-space-half);
  background: var(--rule);
}

.progress-fill {
  height: 100%;
  background: var(--accent);
}
</style>
