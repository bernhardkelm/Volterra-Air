<script setup lang="ts">
import { useId } from 'vue';
import SectionHeader from '@/components/SectionHeader.vue';
import BrightnessSlider from '@/components/settings/BrightnessSlider.vue';
import SettingsRow from '@/components/settings/SettingsRow.vue';
import ThemeChoice from '@/components/settings/ThemeChoice.vue';

const headingId = useId();
</script>

<template>
  <section class="display-section" :aria-labelledby="headingId">
    <SectionHeader label="Display" :heading-id="headingId" />
    <SettingsRow v-slot="{ labelId }" label="LED Brightness">
      <BrightnessSlider :labelledby="labelId" />
    </SettingsRow>
    <SettingsRow v-slot="{ labelId }" label="Theme">
      <ThemeChoice :labelledby="labelId" />
    </SettingsRow>
  </section>
</template>

<style scoped>
.display-section {
  flex-shrink: 0;
  border-bottom: var(--va-border);
}
</style>
