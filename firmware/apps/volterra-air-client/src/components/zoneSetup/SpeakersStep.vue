<script setup lang="ts">
import type { OwnToneOutput } from '@volterra/types';
import SpeakerList from '@/components/zoneSetup/SpeakerList.vue';

defineProps<{
  speakers: readonly OwnToneOutput[];
  isUsed: (output: OwnToneOutput) => boolean;
}>();

defineEmits<{ use: [outputId: number, used: boolean] }>();
</script>

<template>
  <div>
    <SpeakerList
      class="speakers"
      :speakers="speakers"
      :is-used="isUsed"
      :detail="({ type }) => type"
      @use="(outputId, used) => $emit('use', outputId, used)"
    />
    <p class="searching" role="status">
      <span class="pulse" aria-hidden="true" />
      {{
        speakers.length === 0 ? 'Looking for speakers…' : 'New speakers appear here by themselves'
      }}
    </p>
  </div>
</template>

<style scoped>
.speakers {
  border-top: var(--va-border);
}

.searching {
  display: flex;
  align-items: center;
  gap: var(--va-space-1);
  padding: var(--va-space-2);
  color: var(--ink-mid);
}

.pulse {
  width: var(--va-space-1);
  height: var(--va-space-1);
  border-radius: 50%;
  background: var(--accent);
  animation: pulse calc(var(--va-duration-spin) * 2) var(--va-ease) infinite alternate;
}

@keyframes pulse {
  to {
    opacity: 0.2;
  }
}
</style>
