<script setup lang="ts">
import { useId } from 'vue';
import type { OwnToneOutput } from '@volterra/types';
import { useConnectionStore } from '@/stores/connection.js';
import { useOutputsStore } from '@/stores/outputs.js';
import { useZonesStore } from '@/stores/zones.js';
import EmptyState from '@/components/EmptyState.vue';
import SectionHeader from '@/components/SectionHeader.vue';
import SpeakerList from '@/components/zoneSetup/SpeakerList.vue';
import ActionButton from '@/components/settings/ActionButton.vue';

const connection = useConnectionStore();
const outputsStore = useOutputsStore();
const zonesStore = useZonesStore();
const headingId = useId();

/**
 * Returns whether a speaker is offered for the zones.
 *
 * @param {OwnToneOutput} output - Speaker
 * @returns {boolean} - False when it is hidden
 */
function isUsed(output: OwnToneOutput): boolean {
  return !outputsStore.ignoredOutputIds.includes(output.id);
}

/**
 * Describes where a speaker plays.
 *
 * @param {OwnToneOutput} output - Speaker
 * @returns {string} - Zone and playback, or that it is hidden
 */
function detail(output: OwnToneOutput): string {
  if (!isUsed(output)) {
    return 'Hidden';
  }
  const zone = zonesStore.zones.find(({ assignedOutputIds }) =>
    assignedOutputIds.includes(output.id),
  );
  return [zone?.name ?? 'No zone', ...(output.selected ? ['Playing'] : [])].join(' · ');
}

/**
 * Refetches the speaker list, reporting failures to the footer.
 *
 * @returns {void}
 */
function refresh(): void {
  outputsStore.refreshOutputs().catch(connection.reportError);
}

/**
 * Shows or hides a speaker, reporting failures to the footer.
 *
 * @param {number} outputId - OwnTone output ID
 * @param {boolean} used - False to hide the speaker
 * @returns {void}
 */
function setUsed(outputId: number, used: boolean): void {
  outputsStore.setOutputIgnored(outputId, !used).catch(connection.reportError);
}
</script>

<template>
  <section class="speakers-section" :aria-labelledby="headingId">
    <SectionHeader label="Speakers" :heading-id="headingId">
      <ActionButton :busy="outputsStore.isRefreshing" busy-label="Refreshing…" @click="refresh()">
        Refresh
      </ActionButton>
    </SectionHeader>
    <SpeakerList
      v-if="outputsStore.outputs.length > 0"
      :speakers="outputsStore.outputs"
      :is-used="isUsed"
      :detail="detail"
      @use="setUsed"
    />
    <EmptyState v-else message="No speakers" />
  </section>
</template>

<style scoped>
.speakers-section {
  flex-shrink: 0;
}
</style>
