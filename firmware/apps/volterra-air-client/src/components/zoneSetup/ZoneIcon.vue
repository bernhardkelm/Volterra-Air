<script setup lang="ts">
import { computed } from 'vue';
import { blankFrame } from '@/lib/matrixFrame.js';
import { useAnimationsStore } from '@/stores/animations.js';
import LEDGrid from '@/components/matrix/LEDGrid.vue';

const props = defineProps<{
  /** ID of an animation, its first frame is shown */
  iconId: string;
}>();

const animationsStore = useAnimationsStore();
const frame = computed(
  () => animationsStore.animations.find(({ id }) => id === props.iconId)?.frames[0] ?? blankFrame(),
);
</script>

<template>
  <LEDGrid :frame="frame" size="xs" class="zone-icon" />
</template>

<style scoped>
.zone-icon {
  flex-shrink: 0;
}
</style>
