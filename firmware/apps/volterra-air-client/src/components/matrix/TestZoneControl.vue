<script setup lang="ts">
import { computed, ref } from 'vue';
import { useZonesStore } from '@/stores/zones.js';
import VAButton from '@/components/VAButton.vue';
import VASelect from '@/components/VASelect.vue';

defineEmits<{ test: [zoneIndex: number] }>();

const zonesStore = useZonesStore();

const options = computed(() =>
  zonesStore.zones.map((zone) => ({ value: zone.encoderIndex, label: zone.name })),
);

const chosenZone = ref<number | null>(null);

/** Chosen zone, or the first configured zone while none is chosen or it no longer exists */
const zoneIndex = computed<number | null>({
  get: () =>
    options.value.find((o) => o.value === chosenZone.value)?.value ??
    options.value[0]?.value ??
    null,
  set: (value) => {
    chosenZone.value = value;
  },
});
</script>

<template>
  <div class="test-zone">
    <span class="test-caption" aria-hidden="true">Test on</span>
    <VASelect
      v-if="zoneIndex !== null"
      v-model="zoneIndex"
      class="test-select"
      :options="options"
      label="Test on zone"
    />
    <VAButton
      :disabled="zoneIndex === null"
      @click="zoneIndex !== null && $emit('test', zoneIndex)"
    >
      <span aria-hidden="true">▶</span> Test
    </VAButton>
  </div>
</template>

<style scoped>
.test-zone {
  display: flex;
  align-items: center;
  gap: var(--va-control-gap);
  padding-left: var(--va-control-gap);
  border-left: var(--va-border);
}

.test-caption {
  font-family: var(--font-mono);
  font-size: var(--va-label-sm-size);
  letter-spacing: var(--va-label-tight-tracking);
  text-transform: uppercase;
  color: var(--ink-dim);
}

@media (max-width: 767px), (max-height: 540px) {
  .test-zone {
    flex: 1 1 100%;
    padding-left: 0;
    border-left: none;
  }

  .test-caption {
    font-size: var(--va-data-size);
  }

  .test-select {
    flex: 1;
    min-width: 0;
  }
}
</style>
