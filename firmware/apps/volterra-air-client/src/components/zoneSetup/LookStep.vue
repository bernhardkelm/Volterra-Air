<script setup lang="ts">
import { ref } from 'vue';
import type { ZoneDraft } from '@/composables/useZoneDrafts.js';
import ZoneLook from '@/components/zoneSetup/ZoneLook.vue';

/** Zones, name and icon are edited in place */
const zones = defineModel<ZoneDraft[]>({ required: true });
/** ID of the zone whose icons are open, one at a time keeps the list short */
const openId = ref<string | null>(null);
</script>

<template>
  <ul class="looks">
    <li v-for="zone in zones" :key="zone.id">
      <ZoneLook
        v-model:name="zone.name"
        v-model:icon-id="zone.iconId"
        :knob="zone.encoderIndex"
        :open="openId === zone.id"
        @toggle="openId = openId === zone.id ? null : zone.id"
      />
    </li>
  </ul>
</template>

<style scoped>
.looks {
  border-top: var(--va-border);
  list-style: none;
}
</style>
