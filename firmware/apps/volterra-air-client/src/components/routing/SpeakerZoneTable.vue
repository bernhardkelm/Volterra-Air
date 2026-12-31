<script setup lang="ts">
import type { OwnToneOutput } from '@volterra/types';
import { knobLabel } from '@/lib/knobLabel.js';
import AssignCheck from '@/components/routing/AssignCheck.vue';

defineProps<{
  speakers: readonly OwnToneOutput[];
  zones: readonly { encoderIndex: number; name: string }[];
  isAssigned: (encoderIndex: number, outputId: number) => boolean;
}>();

defineEmits<{ toggle: [encoderIndex: number, outputId: number] }>();
</script>

<template>
  <div class="speaker-zones">
    <ul class="zone-legend" aria-hidden="true">
      <li v-for="zone in zones" :key="zone.encoderIndex" class="legend-item">
        <span class="legend-key">{{ knobLabel(zone.encoderIndex) }}</span>
        <span class="legend-name">{{ zone.name }}</span>
      </li>
    </ul>
    <table class="zone-table">
      <caption class="va-visually-hidden">
        Speakers in rows, zones in columns
      </caption>
      <thead>
        <tr>
          <th scope="col" class="speaker-col">Speaker</th>
          <th v-for="zone in zones" :key="zone.encoderIndex" scope="col" class="zone-col">
            <span class="zone-key" aria-hidden="true">{{ knobLabel(zone.encoderIndex) }}</span>
            <span class="zone-name" aria-hidden="true">{{ zone.name }}</span>
            <span class="va-visually-hidden">{{ zone.name }}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="output in speakers" :key="output.id">
          <th scope="row" class="speaker-cell">
            <span class="speaker-name">{{ output.name }}</span>
            <span class="speaker-type">{{ output.type }}</span>
          </th>
          <td v-for="zone in zones" :key="zone.encoderIndex" class="assign-cell">
            <button
              type="button"
              class="assign-button"
              :class="{ 'assign-button--on': isAssigned(zone.encoderIndex, output.id) }"
              :aria-pressed="isAssigned(zone.encoderIndex, output.id)"
              :aria-label="`${output.name} to ${zone.name}`"
              @click="$emit('toggle', zone.encoderIndex, output.id)"
            >
              <AssignCheck :on="isAssigned(zone.encoderIndex, output.id)" />
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.speaker-zones {
  flex: 1;
  min-width: 0;
  container-type: inline-size;
}

.zone-legend {
  display: flex;
  flex-wrap: wrap;
  gap: var(--va-space-1) var(--va-space-2);
  list-style: none;
  padding: var(--va-space-1-5) var(--va-page-pad-x);
  border-bottom: var(--va-border);
}

.legend-item {
  display: flex;
  align-items: baseline;
  gap: var(--va-space-half);
  min-width: 0;
}

.legend-key,
.zone-col,
.speaker-col,
.speaker-type {
  font-family: var(--font-mono);
  font-size: var(--va-data-size);
  letter-spacing: var(--va-label-compact-tracking);
  text-transform: uppercase;
  color: var(--ink-dim);
  white-space: nowrap;
}

.legend-name,
.zone-name,
.speaker-name {
  font-family: var(--font-main);
  font-size: var(--va-data-size);
  font-weight: var(--va-weight-bold);
  color: var(--ink);
  overflow-wrap: anywhere;
}

.zone-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
}

.zone-table th,
.zone-table td {
  border-bottom: var(--va-border);
  font-weight: var(--va-weight-regular);
  text-align: left;
}

.speaker-col,
.speaker-cell {
  padding: var(--va-space-1) var(--va-page-pad-x);
}

.zone-name {
  display: none;
}

.zone-col {
  width: calc(var(--va-target-touch) + var(--va-space-1));
  padding: var(--va-space-1) 0;
}

.zone-table .zone-col {
  text-align: center;
}

.speaker-name,
.speaker-type {
  display: block;
}

.speaker-type {
  margin-top: var(--va-space-quarter);
}

.assign-cell {
  border-left: var(--va-border);
}

.assign-button {
  width: 100%;
  min-height: var(--va-target-touch);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background-color var(--va-duration-fast) var(--va-ease);
}

.assign-button:focus-visible {
  outline-offset: calc(-1 * var(--va-stroke-thick));
}

@media (hover: hover) {
  .assign-button:hover {
    background: var(--tint-hover);
  }
}

.assign-cell:has(.assign-button--on) {
  background: var(--accent-bg);
}

/* zone names fit above their columns, the numbered legend is only for narrow screens */
@container (min-width: 480px) {
  .zone-legend,
  .zone-key {
    display: none;
  }

  .zone-name {
    display: block;
    letter-spacing: normal;
    text-transform: none;
    white-space: normal;
  }

  .zone-col {
    width: 20%;
    padding-inline: var(--va-space-half);
  }
}
</style>
