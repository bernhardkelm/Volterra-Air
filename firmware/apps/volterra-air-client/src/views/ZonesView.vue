<script setup lang="ts">
import { useZonesStore } from '@/stores/zones.js';
import EmptyState from '@/components/EmptyState.vue';
import ZoneColumn from '@/components/zones/ZoneColumn.vue';

const zonesStore = useZonesStore();
</script>

<template>
  <div class="zones-view">
    <template v-if="zonesStore.zones.length > 0">
      <template v-for="(zone, i) in zonesStore.zones" :key="zone.encoderIndex">
        <ZoneColumn :zone="zone" />
        <div v-if="i < zonesStore.zones.length - 1" class="divider" />
      </template>
    </template>
    <EmptyState v-else message="Connecting…" />
  </div>
</template>

<style scoped>
.zones-view {
  flex: 1;
  display: flex;
  flex-direction: row;
  overflow: hidden;
}

.divider {
  flex-shrink: 0;
  background: var(--rule);
  width: 1px;
  align-self: stretch;
}

@media (max-width: 767px) {
  .zones-view {
    flex-direction: column;
    overflow-y: auto;
    overflow-x: hidden;
  }

  .divider {
    width: 100%;
    height: 1px;
    align-self: auto;
  }
}
</style>
