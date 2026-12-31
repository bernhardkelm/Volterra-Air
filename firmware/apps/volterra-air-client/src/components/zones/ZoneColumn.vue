<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Zone } from '@volterra/types';
import { knobLabel } from '@/lib/knobLabel.js';
import { useConnectionStore } from '@/stores/connection.js';
import { useZonesStore } from '@/stores/zones.js';
import DragVolume from './DragVolume.vue';
import MuteButton from './MuteButton.vue';

const props = defineProps<{ zone: Zone }>();

const connection = useConnectionStore();
const zonesStore = useZonesStore();

// fill bar mirror of DragVolume's displayed value, written only from its `preview` event
const shownVolume = ref(props.zone.intendedVolume);

const isActive = computed(() => zonesStore.isZoneActive(props.zone));

/**
 * Sends a volume change to the store (which forwards it via WebSocket).
 * @param {number} value - New volume, 0 to 100
 * @returns {void}
 */
function onVolumeChange(value: number): void {
  zonesStore.setZoneVolume(props.zone.encoderIndex, value);
}

/**
 * Toggles the zone's enabled state (mute / unmute).
 * @returns {void}
 */
function onMuteToggle(): void {
  zonesStore.setZoneEnabled(props.zone.encoderIndex, !props.zone.enabled);
}
</script>

<template>
  <div class="zone-col">
    <div class="fill-track" aria-hidden="true">
      <div class="fill-bar" :style="{ transform: `scaleY(${isActive ? shownVolume / 100 : 0})` }" />
    </div>

    <div class="zone-content">
      <div class="zone-labels">
        <span class="zone-index">{{ knobLabel(zone.encoderIndex) }}</span>
        <h2 class="zone-name">{{ zone.name }}</h2>
      </div>

      <DragVolume
        class="zone-volume"
        :volume="zone.intendedVolume"
        :muted="!isActive"
        :disabled="!connection.connected"
        :label="`${zone.name} volume`"
        @update:volume="onVolumeChange"
        @preview="shownVolume = $event"
      />

      <MuteButton
        class="zone-mute"
        :muted="!zone.enabled"
        :disabled="!connection.connected"
        :label="`Mute ${zone.name}`"
        @toggle="onMuteToggle"
      />

      <div class="zone-status" :class="isActive ? 'zone-status--playing' : 'zone-status--silent'">
        <span aria-hidden="true">{{ isActive ? '●' : '✕' }}</span>
        {{ isActive ? 'Playing' : 'Zone silent' }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.zone-col {
  position: relative;
  flex: 1;
  display: flex;
  overflow: hidden;
}

.fill-track {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: var(--va-fill-bar-w);
  background: var(--rule);
}

.fill-bar {
  position: absolute;
  inset: 0;
  background: var(--accent);
  transform-origin: bottom;
  transform: scaleY(0);
  transition: transform var(--va-duration-instant) var(--va-ease-linear);
}

.zone-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: var(--va-space-5);
  gap: var(--va-space-3);
}

.zone-labels {
  display: flex;
  flex-direction: column;
  gap: var(--va-space-1-5);
}

.zone-index {
  font-family: var(--font-mono);
  font-size: var(--va-label-size);
  letter-spacing: var(--va-label-tracking);
  text-transform: uppercase;
  color: var(--ink-dim);
  line-height: 1;
}

.zone-name {
  font-family: var(--font-main);
  font-size: var(--va-heading-size);
  font-weight: var(--va-heading-weight);
  letter-spacing: var(--va-heading-tracking);
  text-transform: uppercase;
  color: var(--ink);
  line-height: 1;
}

.zone-status {
  font-family: var(--font-mono);
  font-size: var(--va-label-size);
  letter-spacing: var(--va-label-tight-tracking);
  text-transform: uppercase;
  margin-top: calc(-1 * var(--va-space-1));
  transition: color var(--va-duration-fast) var(--va-ease);
}

.zone-status--playing {
  color: var(--accent);
}

.zone-status--silent {
  color: var(--ink-dim);
}

@media (max-width: 767px) {
  .zone-col {
    flex: none;
  }

  .zone-content {
    display: grid;
    grid-template-areas:
      'labels mute'
      'volume volume'
      'status status';
    grid-template-columns: 1fr auto;
    align-items: start;
    padding: var(--va-space-2) var(--va-space-3) var(--va-space-3);
    gap: var(--va-space-2);
  }

  .zone-labels {
    grid-area: labels;
  }
  .zone-volume {
    grid-area: volume;
  }
  .zone-mute {
    grid-area: mute;
    align-self: center;
  }
  .zone-status {
    grid-area: status;
    margin-top: 0;
  }
}
</style>
