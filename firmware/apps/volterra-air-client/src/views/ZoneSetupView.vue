<script setup lang="ts">
import { useServerSync } from '@/composables/useServerSync.js';
import { useConnectionStore } from '@/stores/connection.js';
import ZoneSetup from '@/components/zoneSetup/ZoneSetup.vue';
import SetupMessage from '@/components/setup/SetupMessage.vue';

const connection = useConnectionStore();

useServerSync();
</script>

<template>
  <main class="zone-setup-view">
    <ZoneSetup v-if="connection.appState" />
    <SetupMessage v-else title="Connecting…" busy />
  </main>
</template>

<style scoped>
.zone-setup-view {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
</style>
