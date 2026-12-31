<script setup lang="ts">
import { computed } from 'vue';
import { useWifiStatus } from '@/composables/useWifiStatus.js';
import { useConnectionStore } from '@/stores/connection.js';
import { useSystemStore } from '@/stores/system.js';
import { useUpdateStore } from '@/stores/update.js';
import ActionButton from '@/components/settings/ActionButton.vue';
import SettingsRow from '@/components/settings/SettingsRow.vue';
import VAToggle from '@/components/VAToggle.vue';

const connection = useConnectionStore();
const systemStore = useSystemStore();
const updateStore = useUpdateStore();
const wifi = useWifiStatus();

/** Read-only facts about the device, empty until it has answered */
const facts = computed(() => {
  const status = systemStore.status;
  if (status === null) {
    return [];
  }
  const wifiConnection = wifi.value?.connection ?? null;
  return [
    { label: 'Software', value: status.imageVersion ?? 'Development' },
    ...(wifiConnection === null
      ? []
      : [
          { label: 'IP Address', value: wifiConnection.address ?? 'None' },
          { label: 'Wi-Fi Signal', value: `${wifiConnection.signal} %` },
        ]),
    { label: 'Audio Server', value: status.owntone.connected ? 'Connected' : 'Not connected' },
    { label: 'Audio Input', value: status.audioPipe.running ? 'Recording' : 'Idle' },
    { label: 'Knobs', value: status.encoder.running ? 'Ready' : 'Not running' },
    { label: 'Displays', value: status.matrix.available ? 'Ready' : 'Not found' },
  ];
});

/**
 * Restarts the audio server and the discovery and waits for the speakers to reappear.
 *
 * @returns {void}
 */
function reloadSpeakers(): void {
  systemStore.reloadSpeakers().catch(connection.reportError);
}

/**
 * Offers test versions as updates or stops that.
 *
 * @param {boolean} enabled - New position of the switch
 * @returns {void}
 */
function setTestVersions(enabled: boolean): void {
  systemStore.setTestVersions(enabled).catch(connection.reportError);
}
</script>

<template>
  <div>
    <SettingsRow label="Audio Server and Discovery">
      <ActionButton
        :busy="systemStore.isReloadingSpeakers"
        busy-label="Restarting…"
        @click="reloadSpeakers()"
      >
        Restart
      </ActionButton>
    </SettingsRow>
    <SettingsRow v-if="updateStore.status?.supported" label="Offer Test Versions">
      <VAToggle
        :model-value="systemStore.testVersions"
        label="Offer test versions"
        @update:model-value="setTestVersions"
      />
    </SettingsRow>
    <SettingsRow v-for="fact in facts" :key="fact.label" :label="fact.label">
      <span class="value">{{ fact.value }}</span>
    </SettingsRow>
  </div>
</template>

<style scoped>
.value {
  font-family: var(--font-mono);
  font-size: var(--va-data-size);
  text-align: right;
  overflow-wrap: anywhere;
}
</style>
