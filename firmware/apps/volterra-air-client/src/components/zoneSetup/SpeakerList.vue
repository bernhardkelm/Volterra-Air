<script setup lang="ts">
import type { OwnToneOutput } from '@volterra/types';
import VAToggle from '@/components/VAToggle.vue';

defineProps<{
  speakers: readonly OwnToneOutput[];
  isUsed: (output: OwnToneOutput) => boolean;
  /** Second line of a speaker */
  detail: (output: OwnToneOutput) => string;
}>();

defineEmits<{ use: [outputId: number, used: boolean] }>();
</script>

<template>
  <ul class="speakers">
    <li v-for="speaker in speakers" :key="speaker.id" class="speaker">
      <span class="speaker-text" :class="{ 'speaker-text--off': !isUsed(speaker) }">
        <span class="speaker-name">{{ speaker.name }}</span>
        <span class="speaker-detail">{{ detail(speaker) }}</span>
      </span>
      <VAToggle
        class="va-hit-area"
        :model-value="isUsed(speaker)"
        :label="`Use ${speaker.name}`"
        @update:model-value="$emit('use', speaker.id, $event)"
      />
    </li>
  </ul>
</template>

<style scoped>
.speakers {
  list-style: none;
}

/* the sides follow the page that shows the list */
.speaker {
  display: flex;
  align-items: center;
  gap: var(--va-space-2);
  min-height: calc(var(--va-target-touch) + var(--va-space-2));
  padding: var(--va-space-1) var(--va-page-pad-x);
  border-bottom: var(--va-border);
}

.speaker-text {
  flex: 1;
  min-width: 0;
  transition: opacity var(--va-duration-base) var(--va-ease);
}

.speaker-text--off {
  opacity: 0.55;
}

.speaker-name,
.speaker-detail {
  display: block;
  overflow-wrap: anywhere;
}

.speaker-name {
  font-size: var(--va-title-size);
  font-weight: var(--va-weight-semibold);
}

.speaker-detail {
  font-family: var(--font-mono);
  font-size: var(--va-label-size);
  color: var(--ink-mid);
}
</style>
