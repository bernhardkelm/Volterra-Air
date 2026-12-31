<script setup lang="ts">
import { computed, useId } from 'vue';
import { useWifiStatus } from '@/composables/useWifiStatus.js';
import SectionHeader from '@/components/SectionHeader.vue';
import SettingsRow from '@/components/settings/SettingsRow.vue';
import SignalBars from '@/components/SignalBars.vue';

const headingId = useId();
const status = useWifiStatus();
const connection = computed(() => status.value?.connection ?? null);
</script>

<template>
  <section v-if="status?.supported" class="network-section" :aria-labelledby="headingId">
    <SectionHeader label="Wi-Fi" :heading-id="headingId" />
    <SettingsRow label="Network">
      <span class="value">
        <SignalBars v-if="connection" :signal="connection.signal" />
        {{ connection?.name ?? (status.setupActive ? 'Setup mode' : 'Not connected') }}
      </span>
    </SettingsRow>
    <p class="hint">Hold the main knob for 5 seconds to change the Wi-Fi.</p>
  </section>
</template>

<style scoped>
.network-section {
  flex-shrink: 0;
  border-bottom: var(--va-border);
}

.value {
  display: flex;
  align-items: center;
  gap: var(--va-space-1);
  font-family: var(--font-mono);
  font-size: var(--va-data-size);
  text-align: right;
  overflow-wrap: anywhere;
}

.hint {
  padding: var(--va-space-2) var(--va-page-pad-x);
  color: var(--ink-mid);
}

@media (max-width: 767px), (max-height: 500px) and (pointer: coarse) {
  .hint {
    padding-block: var(--va-space-1-5);
  }
}
</style>
