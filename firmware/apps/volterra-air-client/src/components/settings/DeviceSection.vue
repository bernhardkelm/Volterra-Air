<script setup lang="ts">
import { useId } from 'vue';
import { useTheme } from '@/composables/useTheme.js';
import { useConnectionStore } from '@/stores/connection.js';
import { useSystemStore } from '@/stores/system.js';
import SectionHeader from '@/components/SectionHeader.vue';
import ActionButton from '@/components/settings/ActionButton.vue';
import SettingsRow from '@/components/settings/SettingsRow.vue';

const RESET_QUESTION =
  'Reset all settings? Zones, icons, hidden speakers, volumes and brightness are deleted and the ' +
  'zone setup starts again. The Wi-Fi and your own animations stay.';

const connection = useConnectionStore();
const systemStore = useSystemStore();
const { setOverride } = useTheme();
const headingId = useId();

/**
 * Asks for confirmation, then restarts the device.
 *
 * @returns {void}
 */
function reboot(): void {
  if (window.confirm('Restart the device?')) {
    systemStore.rebootPi().catch(connection.reportError);
  }
}

/**
 * Asks for confirmation, then shuts down the device.
 *
 * @returns {void}
 */
function shutdown(): void {
  if (window.confirm('Shut down the device?')) {
    systemStore.shutdownPi().catch(connection.reportError);
  }
}

/**
 * Asks for confirmation, then puts all settings back to those of a new device.
 *
 * @returns {Promise<void>} - Resolves once the operation has finished, never rejects
 */
async function reset(): Promise<void> {
  if (!window.confirm(RESET_QUESTION)) {
    return;
  }
  try {
    await systemStore.resetSettings();
    setOverride(null);
  } catch (err) {
    connection.reportError(err);
  }
}
</script>

<template>
  <section class="device-section" :aria-labelledby="headingId">
    <SectionHeader label="Device" :heading-id="headingId" />
    <SettingsRow label="Restart">
      <ActionButton :disabled="systemStore.isReloadingSpeakers" @click="reboot()">
        Restart
      </ActionButton>
    </SettingsRow>
    <SettingsRow label="Shut Down">
      <ActionButton :disabled="systemStore.isReloadingSpeakers" @click="shutdown()">
        Shut Down
      </ActionButton>
    </SettingsRow>
    <SettingsRow label="Reset All Settings">
      <ActionButton @click="void reset()">Reset</ActionButton>
    </SettingsRow>
  </section>
</template>

<style scoped>
.device-section {
  flex-shrink: 0;
  border-bottom: var(--va-border);
}
</style>
