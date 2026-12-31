<script setup lang="ts">
import type { OwnToneOutput } from '@volterra/types';
import type { ZoneDraft } from '@/composables/useZoneDrafts.js';
import EmptyState from '@/components/EmptyState.vue';
import SpeakerZoneTable from '@/components/routing/SpeakerZoneTable.vue';

defineProps<{
  speakers: readonly OwnToneOutput[];
  zones: readonly ZoneDraft[];
  isAssigned: (encoderIndex: number, outputId: number) => boolean;
}>();

defineEmits<{ toggle: [encoderIndex: number, outputId: number] }>();
</script>

<template>
  <SpeakerZoneTable
    v-if="speakers.length > 0"
    class="table"
    :speakers="speakers"
    :zones="zones"
    :is-assigned="isAssigned"
    @toggle="(encoderIndex, outputId) => $emit('toggle', encoderIndex, outputId)"
  />
  <EmptyState v-else message="No speakers yet, add them later in the settings" />
</template>

<style scoped>
.table {
  border-top: var(--va-border);
}
</style>
