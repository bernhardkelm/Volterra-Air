<script setup lang="ts">
import { useConnectionStore } from '@/stores/connection.js';
import { useOutputsStore } from '@/stores/outputs.js';
import { useZonesStore } from '@/stores/zones.js';
import EmptyState from '@/components/EmptyState.vue';
import ViewHeader from '@/components/ViewHeader.vue';
import SpeakerZoneTable from '@/components/routing/SpeakerZoneTable.vue';
import ZoneConfigSection from '@/components/routing/ZoneConfigSection.vue';

const zonesStore = useZonesStore();
const outputsStore = useOutputsStore();
const connection = useConnectionStore();

/**
 * Puts a speaker into a zone or takes it out, reporting failures to the footer.
 *
 * @param {number} encoderIndex - Zone encoder index
 * @param {number} outputId - OwnTone output ID to toggle
 * @returns {void}
 */
function toggle(encoderIndex: number, outputId: number): void {
  outputsStore.toggleZoneOutput(encoderIndex, outputId).catch(connection.reportError);
}
</script>

<template>
  <div class="routing-view">
    <ViewHeader caption="Zone Assignment" title="Routing" />

    <div class="assignment">
      <SpeakerZoneTable
        v-if="zonesStore.zones.length > 0 && outputsStore.visibleOutputs.length > 0"
        :speakers="outputsStore.visibleOutputs"
        :zones="zonesStore.zones"
        :is-assigned="outputsStore.isZoneOutput"
        @toggle="toggle"
      />
      <EmptyState
        v-else
        :message="zonesStore.zones.length === 0 ? 'Connecting…' : 'No speakers discovered'"
      />
    </div>

    <ZoneConfigSection />
  </div>
</template>

<style scoped>
.routing-view {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
}

.assignment {
  flex: 1 0 auto;
  display: flex;
  border-bottom: var(--va-border);
}

@media (max-width: 767px), (max-height: 500px) and (pointer: coarse) {
  .assignment {
    flex-grow: 0;
  }
}
</style>
