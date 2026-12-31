<script setup lang="ts">
import { useId } from 'vue';
import { useRouter } from 'vue-router';
import { ROUTE_NAME } from '@/router/routeNames.js';
import { useOutputsStore } from '@/stores/outputs.js';
import { useZonesStore } from '@/stores/zones.js';
import SectionHeader from '@/components/SectionHeader.vue';
import VAButton from '@/components/VAButton.vue';
import ZoneSummary from '@/components/zoneSetup/ZoneSummary.vue';

const router = useRouter();
const zonesStore = useZonesStore();
const outputsStore = useOutputsStore();
const headingId = useId();
</script>

<template>
  <section class="zones-section" :aria-labelledby="headingId">
    <SectionHeader label="Zones" :heading-id="headingId">
      <VAButton variant="accent" @click="router.push({ name: ROUTE_NAME.ZONE_SETUP })"
        >Change</VAButton
      >
    </SectionHeader>
    <ZoneSummary :zones="zonesStore.zones" :speakers="outputsStore.outputs" />
  </section>
</template>

<style scoped>
.zones-section {
  flex-shrink: 0;
}
</style>
