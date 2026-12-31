<script setup lang="ts">
import { computed, useId } from 'vue';
import { describeUpdate } from '@/lib/updateText.js';
import { useConnectionStore } from '@/stores/connection.js';
import { useSystemStore } from '@/stores/system.js';
import { useUpdateStore } from '@/stores/update.js';
import SectionHeader from '@/components/SectionHeader.vue';
import ActionButton from '@/components/settings/ActionButton.vue';
import ProgressBar from '@/components/settings/ProgressBar.vue';
import SettingsRow from '@/components/settings/SettingsRow.vue';
import VAToggle from '@/components/VAToggle.vue';

const RESTART_QUESTION =
  'Restart into the new version? The music stops for about a minute. If the new version does not ' +
  'work, the device returns to the current one.';

const connection = useConnectionStore();
const systemStore = useSystemStore();
const updateStore = useUpdateStore();
const headingId = useId();
const messageId = useId();

const status = computed(() => updateStore.status);
const phase = computed(() => status.value?.phase ?? 'idle');
const message = computed(() =>
  status.value === null ? null : describeUpdate(status.value, updateStore.installedVersion),
);
const canInstall = computed(
  () => phase.value === 'idle' && (status.value?.available ?? null) !== null,
);
const isWorking = computed(() => !['idle', 'checking', 'ready'].includes(phase.value));

/**
 * Starts a step and reports a refusal.
 *
 * @param {'check' | 'install' | 'restart'} step - Step to start
 * @returns {void}
 */
function start(step: 'check' | 'install' | 'restart'): void {
  updateStore.start(step).catch(connection.reportError);
}

/**
 * Asks for confirmation, then restarts into the installed version.
 *
 * @returns {void}
 */
function restart(): void {
  if (window.confirm(RESTART_QUESTION)) {
    start('restart');
  }
}

/**
 * Turns the daily check on or off.
 *
 * @param {boolean} enabled - New position of the switch
 * @returns {void}
 */
function setDailyCheck(enabled: boolean): void {
  systemStore.setDailyUpdateCheck(enabled).catch(connection.reportError);
}
</script>

<template>
  <section v-if="status?.supported" class="update-section" :aria-labelledby="headingId">
    <SectionHeader label="Software" :heading-id="headingId" />
    <SettingsRow :label="`Version ${status.currentVersion}`">
      <ActionButton v-if="phase === 'ready'" @click="restart()">Restart Now</ActionButton>
      <ActionButton v-else-if="canInstall" @click="start('install')">Install</ActionButton>
      <ActionButton
        v-else
        :busy="phase === 'checking'"
        busy-label="Checking…"
        :disabled="isWorking"
        @click="start('check')"
      >
        Check for Updates
      </ActionButton>
    </SettingsRow>
    <!-- always there, screen readers only announce changes inside an existing region -->
    <div class="message" :class="{ 'message--empty': message === null }">
      <p :id="messageId" role="status">{{ message }}</p>
      <ProgressBar
        v-if="status.progress !== null"
        :value="status.progress"
        :labelledby="messageId"
      />
      <p v-if="canInstall">
        <a :href="status.available?.notesUrl" target="_blank" rel="noopener">What is new</a>
      </p>
    </div>
    <SettingsRow label="Check Every Night">
      <VAToggle
        :model-value="systemStore.dailyUpdateCheck"
        label="Check for updates every night"
        @update:model-value="setDailyCheck"
      />
    </SettingsRow>
  </section>
</template>

<style scoped>
.update-section {
  flex-shrink: 0;
  border-bottom: var(--va-border);
}

.message {
  display: flex;
  flex-direction: column;
  gap: var(--va-space-1);
  padding: var(--va-space-2) var(--va-page-pad-x);
  border-bottom: var(--va-border);
  color: var(--ink-mid);
}

.message--empty {
  padding-block: 0;
  border-bottom: none;
}

.message a {
  color: var(--ink);
}

@media (max-width: 767px), (max-height: 500px) and (pointer: coarse) {
  .message:not(.message--empty) {
    padding-block: var(--va-space-1-5);
  }
}
</style>
