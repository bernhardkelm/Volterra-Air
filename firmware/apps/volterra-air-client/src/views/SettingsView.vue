<script setup lang="ts">
import ViewHeader from '@/components/ViewHeader.vue';
import AdvancedSection from '@/components/settings/AdvancedSection.vue';
import DeviceSection from '@/components/settings/DeviceSection.vue';
import DisplaySection from '@/components/settings/DisplaySection.vue';
import NetworkSection from '@/components/settings/NetworkSection.vue';
import ZonesSection from '@/components/settings/ZonesSection.vue';
import SpeakersSection from '@/components/settings/SpeakersSection.vue';
import UpdateSection from '@/components/settings/UpdateSection.vue';
</script>

<template>
  <div class="settings-view">
    <ViewHeader caption="Device Config" title="Settings" />
    <ZonesSection />
    <SpeakersSection />
    <DisplaySection />
    <NetworkSection />
    <UpdateSection />
    <DeviceSection />
    <AdvancedSection />
  </div>
</template>

<style scoped>
.settings-view {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
}
</style>
