<script setup lang="ts">
import { ref } from 'vue';
import { copyText } from '@/lib/copyText.js';
import type { CountryOption } from '@/lib/countries.js';
import VAButton from '@/components/VAButton.vue';
import CountryField from '@/components/setup/CountryField.vue';
import StepHeader from '@/components/setup/StepHeader.vue';
import TextField from '@/components/TextField.vue';

const props = defineProps<{
  title: string;
  /** Address of the web UI once the device is in the network */
  deviceUrl: string;
  /** Asks for the name too, the network does not announce it */
  hidden: boolean;
  needsPassword: boolean;
  countries: readonly CountryOption[];
  /** User name of the SSH login to set up, null when there is none */
  sshUserName: string | null;
  error: string | null;
  sending: boolean;
}>();

defineEmits<{ back: []; ssh: []; submit: [] }>();

const hiddenName = defineModel<string>('hiddenName', { required: true });
const password = defineModel<string>('password', { required: true });
const country = defineModel<string>('country', { required: true });
const copied = ref(false);

/**
 * Copies the address of the web UI, the page can close before the user has read it.
 *
 * @returns {void}
 */
function copyAddress(): void {
  copied.value = copyText(props.deviceUrl);
}
</script>

<template>
  <form novalidate @submit.prevent="$emit('submit')">
    <StepHeader :title="title" back-label="Networks" @back="$emit('back')" />
    <div class="fields">
      <TextField v-if="hidden" v-model="hiddenName" label="Network name" />
      <!-- iOS offers its saved passwords only for a field marked as a login -->
      <TextField
        v-if="needsPassword"
        v-model="password"
        label="Wi-Fi password"
        name="password"
        autocomplete="current-password"
        secret
        :hint="hidden ? 'Leave empty for an open network' : undefined"
      />
      <CountryField v-model="country" :options="countries" />
      <button type="button" class="ssh" @click="$emit('ssh')">
        <span class="ssh-label">SSH login</span>
        <span class="ssh-value">{{ sshUserName ?? 'Off' }}</span>
        <span class="ssh-value" aria-hidden="true">›</span>
      </button>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <VAButton type="submit" variant="accent" class="submit" :disabled="sending">Connect</VAButton>
      <div class="next">
        <p>
          This page closes when the device connects. Then open
          <strong class="address">{{ deviceUrl }}</strong> in your browser to set up your zones.
        </p>
        <VAButton class="copy" @click="copyAddress()">
          {{ copied ? 'Copied' : 'Copy address' }}
        </VAButton>
      </div>
    </div>
  </form>
</template>

<style scoped>
.fields {
  display: flex;
  flex-direction: column;
  gap: var(--va-space-3);
  padding: var(--va-space-3) var(--va-space-2);
}

.ssh {
  display: flex;
  align-items: center;
  gap: var(--va-space-1-5);
  min-height: var(--va-target-touch);
  padding: 0 var(--va-control-pad-x);
  border: var(--va-border-dim);
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}

.ssh-label {
  flex: 1;
}

.ssh-value {
  color: var(--ink-mid);
  overflow-wrap: anywhere;
}

.next {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--va-space-1-5);
  color: var(--ink-mid);
}

.address {
  color: var(--ink);
  overflow-wrap: anywhere;
}

.copy {
  height: var(--va-target-touch);
}

.error {
  padding: var(--va-space-1-5);
  border: var(--va-border-accent);
  color: var(--accent);
}

.submit {
  height: var(--va-target-touch);
  font-size: var(--va-data-size);
}
</style>
