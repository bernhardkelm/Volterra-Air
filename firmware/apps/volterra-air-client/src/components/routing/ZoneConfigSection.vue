<script setup lang="ts">
import { computed, useId } from 'vue';
import { knobLabel } from '@/lib/knobLabel.js';
import { useAnimationsStore } from '@/stores/animations.js';
import { useConnectionStore } from '@/stores/connection.js';
import { useZonesStore } from '@/stores/zones.js';
import SectionHeader from '@/components/SectionHeader.vue';
import VASelect from '@/components/VASelect.vue';
import ZoneNameEditor from '@/components/routing/ZoneNameEditor.vue';

const connection = useConnectionStore();
const zonesStore = useZonesStore();
const animationsStore = useAnimationsStore();
const headingId = useId();

/** Options for the animation dropdowns: a blank "None" entry followed by all animations */
const animationOptions = computed(() => [
  { value: '', label: '— None —' },
  ...animationsStore.animations.map((a) => ({ value: a.id, label: `${a.name} (${a.kind})` })),
]);

/**
 * Assigns the playing animation for a zone, reporting failures to the footer.
 *
 * @param {number} encoderIndex - Zone encoder index
 * @param {string} animationId - Selected animation ID
 * @returns {void}
 */
function setPlaying(encoderIndex: number, animationId: string): void {
  zonesStore.setZonePlayingAnimation(encoderIndex, animationId).catch(connection.reportError);
}

/**
 * Assigns the placeholder animation for a zone, reporting failures to the footer.
 *
 * @param {number} encoderIndex - Zone encoder index
 * @param {string} animationId - Selected animation ID
 * @returns {void}
 */
function setPlaceholder(encoderIndex: number, animationId: string): void {
  zonesStore.setZonePlaceholderAnimation(encoderIndex, animationId).catch(connection.reportError);
}
</script>

<template>
  <section class="zone-config" :aria-labelledby="headingId">
    <SectionHeader label="Zone Configuration" :heading-id="headingId" />
    <div class="config-head" aria-hidden="true">
      <span />
      <span>Name</span>
      <span>Playing</span>
      <span>Placeholder</span>
    </div>
    <ul class="config-list">
      <li v-for="zone in zonesStore.zones" :key="zone.encoderIndex" class="config-row">
        <span class="config-index">
          <span class="phone-only">Zone </span>{{ knobLabel(zone.encoderIndex) }}
        </span>
        <div class="field">
          <span class="field-label" aria-hidden="true">Name</span>
          <ZoneNameEditor :encoder-index="zone.encoderIndex" :name="zone.name" />
        </div>
        <div class="field">
          <span class="field-label" aria-hidden="true">Playing</span>
          <VASelect
            class="config-select"
            :model-value="zone.playingAnimation ?? ''"
            :options="animationOptions"
            :label="`${zone.name} playing animation`"
            @update:model-value="setPlaying(zone.encoderIndex, $event)"
          />
        </div>
        <div class="field">
          <span class="field-label" aria-hidden="true">Placeholder</span>
          <VASelect
            class="config-select"
            :model-value="zone.placeholderAnimation ?? ''"
            :options="animationOptions"
            :label="`${zone.name} placeholder animation`"
            @update:model-value="setPlaceholder(zone.encoderIndex, $event)"
          />
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.zone-config {
  --config-columns: var(--va-space-5) minmax(140px, 1fr) minmax(180px, 1fr) minmax(180px, 1fr);
  flex-shrink: 0;
}

.config-head,
.config-row {
  display: grid;
  grid-template-columns: var(--config-columns);
  align-items: center;
  column-gap: var(--va-space-2);
  padding: var(--va-space-1) var(--va-page-pad-x);
  border-bottom: var(--va-border);
}

.config-head {
  font-family: var(--font-mono);
  font-size: var(--va-label-sm-size);
  letter-spacing: var(--va-label-sm-tracking);
  text-transform: uppercase;
  color: var(--ink-dim);
}

.config-list {
  list-style: none;
}

.config-index {
  font-family: var(--font-mono);
  font-size: var(--va-label-sm-size);
  letter-spacing: var(--va-label-sm-tracking);
  text-transform: uppercase;
  color: var(--ink-dim);
}

.field {
  display: contents;
}

.field-label,
.phone-only {
  display: none;
}

.config-select {
  justify-self: start;
  max-width: 100%;
}

@media (max-width: 767px), (max-height: 500px) and (pointer: coarse) {
  .config-head {
    display: none;
  }

  .config-row {
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--va-space-1) var(--va-space-2);
    padding-block: var(--va-space-1-5);
  }

  .config-index {
    grid-column: 1 / -1;
    font-size: var(--va-data-size);
    letter-spacing: var(--va-label-compact-tracking);
  }

  .phone-only {
    display: inline;
  }

  .field-label {
    display: block;
    font-family: var(--font-mono);
    font-size: var(--va-data-size);
    letter-spacing: var(--va-label-compact-tracking);
    text-transform: uppercase;
    color: var(--ink-mid);
  }

  .config-select {
    justify-self: stretch;
    min-width: 0;
  }

  /* opens leftwards from the right edge so it stays inside the viewport */
  .config-select :deep(.va-select-dropdown) {
    left: auto;
    right: 0;
  }
}
</style>
