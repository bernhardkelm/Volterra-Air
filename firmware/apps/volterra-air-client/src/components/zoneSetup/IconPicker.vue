<script setup lang="ts">
import { computed } from 'vue';
import { isZoneIcon } from '@/lib/zonePresets.js';
import { useAnimationsStore } from '@/stores/animations.js';
import ZoneIcon from '@/components/zoneSetup/ZoneIcon.vue';

defineProps<{
  /** Accessible name of the group */
  label: string;
}>();

/** ID of the chosen animation */
const model = defineModel<string>({ required: true });
const animationsStore = useAnimationsStore();
const icons = computed(() => animationsStore.animations.filter(isZoneIcon));
</script>

<template>
  <div class="icons" role="group" :aria-label="label">
    <button
      v-for="icon in icons"
      :key="icon.id"
      type="button"
      class="icon"
      :class="{ 'icon--on': icon.id === model }"
      :aria-pressed="icon.id === model"
      :aria-label="icon.name"
      @click="model = icon.id"
    >
      <ZoneIcon :icon-id="icon.id" />
    </button>
  </div>
</template>

<style scoped>
.icons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--va-space-half);
  padding-top: var(--va-space-2);
}

.icon {
  padding: var(--va-space-quarter);
  border: var(--va-stroke-thick) solid transparent;
}

.icon--on {
  border-color: var(--accent);
}
</style>
