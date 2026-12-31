<script setup lang="ts">
import type { OwnToneOutput, Zone } from '@volterra/types';
import HomeScreenHint from '@/components/zoneSetup/HomeScreenHint.vue';
import ZoneSummary from '@/components/zoneSetup/ZoneSummary.vue';

defineProps<{
  zones: readonly Zone[];
  speakers: readonly OwnToneOutput[];
}>();
</script>

<template>
  <div>
    <ZoneSummary class="summary" :zones="zones" :speakers="speakers" />
    <HomeScreenHint />
  </div>
</template>

<style scoped>
.summary {
  border-top: var(--va-border);
}
</style>
