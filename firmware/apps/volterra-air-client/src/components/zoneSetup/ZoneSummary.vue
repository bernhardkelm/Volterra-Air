<script setup lang="ts">
import type { OwnToneOutput, Zone } from '@volterra/types';
import { zoneIconId } from '@/lib/zonePresets.js';
import { useAnimationsStore } from '@/stores/animations.js';
import ZoneIcon from '@/components/zoneSetup/ZoneIcon.vue';

const props = defineProps<{
  zones: readonly Zone[];
  speakers: readonly OwnToneOutput[];
}>();

const animationsStore = useAnimationsStore();

/**
 * Returns the icon of a zone.
 *
 * @param {Zone} zone - Zone
 * @returns {string} - Animation ID
 */
function iconOf(zone: Zone): string {
  return zoneIconId(zone.placeholderAnimation, zone.encoderIndex, animationsStore.animations);
}

/**
 * Lists the speakers of a zone for reading.
 *
 * @param {Zone} zone - Zone
 * @returns {string} - Speaker names, or a note that there are none
 */
function speakerNames(zone: Zone): string {
  const names = props.speakers
    .filter(({ id }) => zone.assignedOutputIds.includes(id))
    .map(({ name }) => name);
  return names.length > 0 ? names.join(', ') : 'No speakers yet';
}
</script>

<template>
  <ul class="zones">
    <li v-for="zone in zones" :key="zone.encoderIndex" class="zone">
      <ZoneIcon :icon-id="iconOf(zone)" />
      <div class="zone-text">
        <p class="zone-name">{{ zone.name }}</p>
        <p class="zone-speakers">{{ speakerNames(zone) }}</p>
      </div>
    </li>
  </ul>
</template>

<style scoped>
/* the sides follow the page that shows the list */
.zones {
  list-style: none;
}

.zone {
  display: flex;
  align-items: center;
  gap: var(--va-space-2);
  padding: var(--va-space-1-5) var(--va-page-pad-x);
  border-bottom: var(--va-border);
}

.zone-text {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.zone-name {
  font-size: var(--va-title-size);
  font-weight: var(--va-weight-semibold);
}

.zone-speakers {
  color: var(--ink-mid);
}
</style>
