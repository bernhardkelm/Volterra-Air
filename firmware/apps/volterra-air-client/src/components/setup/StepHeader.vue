<script setup lang="ts">
import VAButton from '@/components/VAButton.vue';

defineProps<{
  title: string;
  /** Name of the screen the button leads back to */
  backLabel: string;
}>();

defineEmits<{ back: [] }>();
</script>

<template>
  <div class="step-header">
    <VAButton class="back" @click="$emit('back')">
      <span aria-hidden="true">‹</span>
      {{ backLabel }}
    </VAButton>
    <h2 class="step-title">{{ title }}</h2>
  </div>
</template>

<style scoped>
.step-header {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--va-space-2);
  padding: var(--va-space-2) var(--va-space-2) 0;
}

.back {
  height: var(--va-target-touch);
  font-size: var(--va-data-size);
}

.step-title {
  font-size: var(--va-heading-sm-size);
  font-weight: var(--va-heading-sm-weight);
  letter-spacing: var(--va-heading-sm-tracking);
  line-height: 1.2;
  overflow-wrap: anywhere;
}
</style>
