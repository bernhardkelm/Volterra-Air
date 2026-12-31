<script setup lang="ts">
import { computed } from 'vue';
import type { ZoneDraft } from '@/composables/useZoneDrafts.js';
import { OTHER_ZONE_ICON, ZONE_PRESETS } from '@/lib/zonePresets.js';
import type { ZonePreset } from '@/lib/zonePresets.js';
import ZoneTile from '@/components/zoneSetup/ZoneTile.vue';

const props = defineProps<{
  zones: readonly ZoneDraft[];
  /** True when no further zone can be chosen */
  full: boolean;
}>();

defineEmits<{ toggle: [zone: ZonePreset]; other: [] }>();

/** Presets followed by the chosen zones that are none of them */
const tiles = computed<ZonePreset[]>(() => [
  ...ZONE_PRESETS,
  ...props.zones.filter((zone) => !ZONE_PRESETS.some(({ id }) => id === zone.id)),
]);

/**
 * Returns the chosen zone of a tile.
 *
 * @param {string} id - ID of the tile
 * @returns {ZoneDraft | undefined} - Zone, undefined when the tile is not chosen
 */
function chosen(id: string): ZoneDraft | undefined {
  return props.zones.find((zone) => zone.id === id);
}
</script>

<template>
  <div class="tiles">
    <ZoneTile
      v-for="tile in tiles"
      :key="tile.id"
      :name="chosen(tile.id)?.name ?? tile.name"
      :icon-id="chosen(tile.id)?.iconId ?? tile.iconId"
      :knob="chosen(tile.id)?.encoderIndex ?? null"
      :disabled="full && chosen(tile.id) === undefined"
      @click="$emit('toggle', tile)"
    />
    <ZoneTile
      name="Other…"
      :icon-id="OTHER_ZONE_ICON"
      :knob="null"
      :disabled="full"
      @click="$emit('other')"
    />
  </div>
</template>

<style scoped>
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(calc(var(--va-space-unit) * 12), 1fr));
  gap: var(--va-space-1);
  padding: 0 var(--va-space-2);
}
</style>
