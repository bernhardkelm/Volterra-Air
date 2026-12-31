<script setup lang="ts">
import ZoneIcon from '@/components/zoneSetup/ZoneIcon.vue';

defineProps<{
  name: string;
  iconId: string;
  /** Number of the knob the zone got, null when the zone is not chosen */
  knob: number | null;
  disabled: boolean;
}>();
</script>

<template>
  <button
    type="button"
    class="zone-tile"
    :class="{ 'zone-tile--on': knob !== null }"
    :aria-pressed="knob !== null"
    :disabled="disabled"
  >
    <ZoneIcon :icon-id="iconId" />
    <span class="tile-name">{{ name }}</span>
    <span v-if="knob !== null" class="tile-knob">
      <span class="va-visually-hidden">Knob </span>{{ knob }}
    </span>
  </button>
</template>

<style scoped>
.zone-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--va-space-1);
  min-width: 0;
  padding: var(--va-space-1-5) var(--va-space-half);
  border: var(--va-border);
  transition:
    var(--va-transition-colors),
    opacity var(--va-duration-fast) var(--va-ease);
}

.zone-tile--on {
  border: var(--va-border-accent);
  background: var(--accent-bg);
}

.zone-tile:disabled {
  opacity: var(--va-opacity-disabled);
  cursor: default;
}

.tile-name {
  max-width: 100%;
  font-size: var(--va-body-size);
  font-weight: var(--va-weight-semibold);
  text-align: center;
  overflow-wrap: anywhere;
}

.tile-knob {
  position: absolute;
  top: 0;
  right: 0;
  min-width: var(--va-target-min);
  line-height: var(--va-target-min);
  background: var(--accent);
  color: var(--on-accent);
  font-family: var(--font-mono);
  font-size: var(--va-data-size);
  text-align: center;
}
</style>
